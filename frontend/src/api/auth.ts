import { get, patch, post } from "./client";
import type {
  AppUser,
  LoginRequest,
  LoginResponse,
  ProfileUpdateRequest,
  RegisterRequest,
} from "@/types";

export async function login(payload: LoginRequest): Promise<LoginResponse> {
  return (await post<LoginResponse>("/api/auth/login", payload)).data;
}

export async function register(payload: RegisterRequest): Promise<AppUser> {
  return (await post<AppUser>("/api/auth/register", payload)).data;
}

export async function getProfile(): Promise<AppUser> {
  return (await get<AppUser>("/api/auth/profile")).data;
}

export async function updateProfile(
  payload: ProfileUpdateRequest,
): Promise<AppUser> {
  return (await patch<AppUser>("/api/auth/profile", payload)).data;
}
