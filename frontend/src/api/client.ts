import axios, { AxiosError, type AxiosRequestConfig } from "axios";
import type {
  ApiEnvelope,
  ApiErrorDetail,
  ApiErrorEnvelope,
  ApiResult,
  EnvelopeMeta,
  Paginated,
} from "@/types";

/**
 * JWT storage.
 *
 * The backend returns `{ access_token, token_type: "bearer", expires_in, user }`
 * from POST /api/auth/login. The token is kept in localStorage under this key
 * and attached as `Authorization: Bearer <token>` by the request interceptor.
 * A 401 clears it and redirects to the login page.
 */
const TOKEN_KEY = "portsync.access_token";

export const tokenStorage = {
  get(): string | null {
    try {
      return window.localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  set(token: string): void {
    window.localStorage.setItem(TOKEN_KEY, token);
  },
  clear(): void {
    window.localStorage.removeItem(TOKEN_KEY);
  },
};

/**
 * Backend location.
 *
 * Production (Vercel) sets `VITE_API_BASE_URL` to the deployed Render API
 * origin, e.g. https://portsync-api.onrender.com - browsers cannot reach the
 * localhost fallback. Trailing slashes are trimmed so request paths stay
 * clean.
 */
function resolveApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_BASE_URL?.trim();
  const base = configured || "http://127.0.0.1:8000";
  return base.replace(/\/+$/, "");
}

/**
 * WebSocket location. `VITE_WS_URL` overrides it; otherwise it is derived
 * from the API origin (https -> wss), so deployments only need the API URL.
 */
function resolveWsUrl(apiBaseUrl: string): string {
  const configured = import.meta.env.VITE_WS_URL?.trim();
  if (configured) return configured;
  const wsBase = apiBaseUrl
    .replace(/^https:/i, "wss:")
    .replace(/^http:/i, "ws:")
    .replace(/\/+$/, "");
  return `${wsBase}/ws/portsync`;
}

export const API_BASE_URL = resolveApiBaseUrl();

export const WS_URL = resolveWsUrl(API_BASE_URL);

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const client = axios.create({
  baseURL: API_BASE_URL,
  // Render's free plan sleeps idle services and takes a while to wake (the
  // backend also initialises the schema before it answers), so allow more than
  // the default for the first request after a cold start.
  timeout: 60_000,
  headers: { Accept: "application/json" },
});

client.interceptors.request.use((config) => {
  const token = tokenStorage.get();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

function extractError(
  error: AxiosError<ApiErrorEnvelope | { detail?: unknown }>,
): ApiError {
  const status = error.response?.status ?? 0;
  const payload = error.response?.data;

  if (payload && typeof payload === "object" && "error" in payload) {
    const detail = (payload as ApiErrorEnvelope).error as ApiErrorDetail;
    return new ApiError(
      status,
      detail.code ?? "API_ERROR",
      detail.message ?? "The request failed.",
      detail.details,
    );
  }

  if (payload && typeof payload === "object" && "detail" in payload) {
    return new ApiError(
      status,
      "VALIDATION_ERROR",
      "The request could not be validated. Check the highlighted fields.",
      (payload as { detail?: unknown }).detail,
    );
  }

  if (status === 0) {
    return new ApiError(
      0,
      "NETWORK_ERROR",
      "The PortSync backend is unreachable.",
    );
  }

  return new ApiError(
    status,
    `HTTP_${status}`,
    error.message || "The request failed.",
  );
}

client.interceptors.response.use(
  (response) => response,
  (error: AxiosError<ApiErrorEnvelope | { detail?: unknown }>) => {
    const apiError = extractError(error);
    if (apiError.status === 401) {
      tokenStorage.clear();
      if (!window.location.pathname.startsWith("/login")) {
        const redirect = encodeURIComponent(
          window.location.pathname + window.location.search,
        );
        window.location.assign(`/login?expired=1&next=${redirect}`);
      }
    }
    return Promise.reject(apiError);
  },
);

function normaliseMeta(meta: EnvelopeMeta | undefined): EnvelopeMeta {
  return meta ?? {};
}

async function request<T>(config: AxiosRequestConfig): Promise<ApiResult<T>> {
  const response = await client.request<ApiEnvelope<T>>(config);
  if (response.status === 204) {
    return { data: undefined as unknown as T, meta: {}, message: "" };
  }
  const body = response.data;
  if (!body || body.success !== true) {
    throw new ApiError(
      response.status,
      "INVALID_ENVELOPE",
      "The backend returned an unexpected response envelope.",
    );
  }
  return {
    data: body.data,
    meta: normaliseMeta(body.meta),
    message: body.message,
  };
}

/** Strip empty filters so the backend receives only real query parameters. */
export function cleanParams(
  params: Record<string, unknown> | undefined,
): Record<string, unknown> {
  if (!params) return {};
  return Object.fromEntries(
    Object.entries(params).filter(
      ([, value]) =>
        value !== undefined && value !== null && value !== "" && value !== "ALL",
    ),
  );
}

export async function get<T>(
  url: string,
  params?: Record<string, unknown>,
): Promise<ApiResult<T>> {
  return request<T>({ method: "GET", url, params: cleanParams(params) });
}

export async function getList<T>(
  url: string,
  params?: Record<string, unknown>,
): Promise<Paginated<T>> {
  const result = await get<T[]>(url, params);
  return { items: result.data ?? [], meta: result.meta };
}

export async function post<T>(
  url: string,
  body?: unknown,
): Promise<ApiResult<T>> {
  return request<T>({ method: "POST", url, data: body });
}

export async function patch<T>(
  url: string,
  body?: unknown,
): Promise<ApiResult<T>> {
  return request<T>({ method: "PATCH", url, data: body });
}

export async function put<T>(
  url: string,
  body?: unknown,
): Promise<ApiResult<T>> {
  return request<T>({ method: "PUT", url, data: body });
}

export async function del<T = void>(url: string): Promise<ApiResult<T>> {
  return request<T>({ method: "DELETE", url });
}

export default client;
