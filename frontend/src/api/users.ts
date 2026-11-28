import { del, get, getList, patch, post } from "./client";
import type {
  AppUser,
  Paginated,
  UserCreateRequest,
  UserUpdateRequest,
} from "@/types";

export interface UserListParams {
  page?: number;
  page_size?: number;
  search?: string;
  role?: string;
}

export async function listUsers(
  params: UserListParams,
): Promise<Paginated<AppUser>> {
  return getList<AppUser>("/api/users", { ...params });
}

export async function getUser(userId: number): Promise<AppUser> {
  return (await get<AppUser>(`/api/users/${userId}`)).data;
}

export async function createUser(
  payload: UserCreateRequest,
): Promise<AppUser> {
  return (await post<AppUser>("/api/users", payload)).data;
}

export async function updateUser(
  userId: number,
  payload: UserUpdateRequest,
): Promise<AppUser> {
  return (await patch<AppUser>(`/api/users/${userId}`, payload)).data;
}

export async function deleteUser(userId: number): Promise<void> {
  await del(`/api/users/${userId}`);
}
