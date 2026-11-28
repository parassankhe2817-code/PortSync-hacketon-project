import { ApiError } from "@/api/client";

interface ValidationIssue {
  loc?: Array<string | number>;
  msg?: string;
  type?: string;
}

/**
 * Maps FastAPI 422 `detail` entries onto form field names.
 * Unknown fields are returned under the `_form` key.
 */
export function getFieldErrors(error: unknown): Record<string, string> {
  const result: Record<string, string> = {};
  if (!(error instanceof ApiError)) return result;
  const details = error.details;
  if (!Array.isArray(details)) return result;
  for (const raw of details as ValidationIssue[]) {
    if (!raw || typeof raw !== "object") continue;
    const loc = Array.isArray(raw.loc) ? raw.loc : [];
    const field = [...loc]
      .reverse()
      .find((part) => typeof part === "string" && part !== "body" && part !== "query");
    const key = typeof field === "string" ? field : "_form";
    if (!result[key] && raw.msg) result[key] = raw.msg;
  }
  return result;
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 403) {
      return "You do not have permission to perform this action.";
    }
    if (error.status === 404) {
      return "The requested record could not be found.";
    }
    if (error.status === 0) {
      return "The PortSync backend is unreachable. Check that it is running and retry.";
    }
    return error.message;
  }
  if (error instanceof Error) return error.message;
  return "Something went wrong. Please retry.";
}
