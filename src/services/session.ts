import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import type { AuthUser } from '../types/Preferences';

const TOKEN_KEY = 'auth-token';
const USER_KEY = 'auth-user';

let activeToken: string | null = null;
let activeUser: AuthUser | null = null;

function isValidUser(value: unknown): value is AuthUser {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.id === 'number' &&
    Number.isInteger(candidate.id) &&
    candidate.id > 0 &&
    typeof candidate.nombre === 'string' &&
    typeof candidate.email === 'string' &&
    (candidate.plan === 'free' || candidate.plan === 'premium')
  );
}

async function safeSetSecure(key: string, value: string): Promise<void> {
  try {
    await SecureStore.setItemAsync(key, value);
  } catch (err) {
    if (Platform.OS !== 'web') {
      throw err;
    }
  }
}

async function safeGetSecure(key: string): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(key);
  } catch (err) {
    if (Platform.OS !== 'web') {
      throw err;
    }
    return null;
  }
}

async function safeDeleteSecure(key: string): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(key);
  } catch (err) {
    if (Platform.OS !== 'web') {
      throw err;
    }
  }
}

export async function saveSession(token: string, user: AuthUser): Promise<void> {
  activeToken = token;
  activeUser = user;
  await safeSetSecure(TOKEN_KEY, token);
  await safeSetSecure(USER_KEY, JSON.stringify(user));
}

export async function updateStoredUser(user: AuthUser): Promise<void> {
  activeUser = user;
  await safeSetSecure(USER_KEY, JSON.stringify(user));
}

export async function loadSession(): Promise<{ token: string | null; user: AuthUser | null }> {
  const token = await safeGetSecure(TOKEN_KEY);
  const rawUser = await safeGetSecure(USER_KEY);

  let parsedUser: AuthUser | null = null;
  if (rawUser) {
    try {
      const parsed: unknown = JSON.parse(rawUser);
      if (isValidUser(parsed)) {
        parsedUser = parsed;
      }
    } catch {
      parsedUser = null;
    }
  }

  if (!token || !parsedUser) {
    activeToken = null;
    activeUser = null;
    return { token: null, user: null };
  }

  activeToken = token;
  activeUser = parsedUser;
  return { token, user: parsedUser };
}

export async function clearSession(): Promise<void> {
  activeToken = null;
  activeUser = null;
  await safeDeleteSecure(TOKEN_KEY);
  await safeDeleteSecure(USER_KEY);
}

export function getToken(): string | null {
  return activeToken;
}

export function getActiveUser(): AuthUser | null {
  return activeUser;
}

export function setSessionInMemoryForTest(token: string | null, user: AuthUser | null): void {
  activeToken = token;
  activeUser = user;
}

export function storageKey(prefix: string): string {
  if (!activeUser) {
    throw new Error('No hay una sesión activa para acceder al almacenamiento local.');
  }
  return `${prefix}:${activeUser.id}`;
}
