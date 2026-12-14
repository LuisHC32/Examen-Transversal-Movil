import { apiFetch, resetUnauthorizedGuard } from './api';
import { saveSession, updateStoredUser } from './session';
import type { AuthUser, ProfileData, UserPlan } from '../types/Preferences';

export interface AuthResponse {
  token: string;
  user: AuthUser;
}

export async function registerUser(
  nombre: string,
  email: string,
  password: string
): Promise<AuthResponse> {
  const data = await apiFetch<AuthResponse>('/auth/register', {
    method: 'POST',
    body: { nombre, email, password },
    skipAuth: true,
  });
  resetUnauthorizedGuard();
  await saveSession(data.token, data.user);
  return data;
}

export async function loginUser(email: string, password: string): Promise<AuthResponse> {
  const data = await apiFetch<AuthResponse>('/auth/login', {
    method: 'POST',
    body: { email, password },
    skipAuth: true,
  });
  resetUnauthorizedGuard();
  await saveSession(data.token, data.user);
  return data;
}

export async function fetchCurrentUser(): Promise<AuthUser> {
  const data = await apiFetch<{ user: AuthUser }>('/auth/me');
  await updateStoredUser(data.user);
  return data.user;
}

export async function requestPasswordReset(email: string): Promise<{ message: string }> {
  return apiFetch<{ message: string }>('/auth/forgot', {
    method: 'POST',
    body: { email },
    skipAuth: true,
  });
}

export async function confirmPasswordReset(
  email: string,
  code: string,
  newPassword: string
): Promise<{ message: string }> {
  return apiFetch<{ message: string }>('/auth/reset', {
    method: 'POST',
    body: { email, code, newPassword },
    skipAuth: true,
  });
}

export async function fetchProfile(): Promise<ProfileData> {
  return apiFetch<ProfileData>('/users/me/profile');
}

export async function updateUserName(nombre: string): Promise<AuthUser> {
  const data = await apiFetch<{ user: AuthUser }>('/users/me', {
    method: 'PATCH',
    body: { nombre },
  });
  await updateStoredUser(data.user);
  return data.user;
}

export async function updateUserPlanDemo(plan: UserPlan): Promise<AuthUser> {
  const data = await apiFetch<{ user: AuthUser; plan: UserPlan }>('/users/me/plan', {
    method: 'PUT',
    body: { plan },
  });
  await updateStoredUser(data.user);
  return data.user;
}
