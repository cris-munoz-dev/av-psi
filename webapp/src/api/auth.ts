import { apiRequest } from './client';

export type AppRole = 'ADMIN' | 'PATIENT';

export interface CurrentUser {
  id: string | null;
  authId: string;
  email: string | null;
  role: AppRole;
}

export function getCurrentUser(
  signal?: AbortSignal,
): Promise<CurrentUser> {
  return apiRequest<CurrentUser>('/auth/me', undefined, signal);
}
