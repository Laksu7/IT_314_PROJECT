import { Injectable, inject } from '@angular/core';
import { SupabaseApi } from './supabase-api';

export { ApiError } from './api-error';

type Params = Record<string, string | number | boolean | null | undefined>;

/**
 * Application data API.
 *
 * The public methods keep the same contract the pages have always used, but
 * the implementation now talks to Supabase (PostgreSQL + RLS + secure RPCs)
 * instead of the local Express server.
 */
@Injectable({ providedIn: 'root' })
export class Api {
  private data = inject(SupabaseApi);

  /** Kept for compatibility; Supabase Auth handles expired sessions itself. */
  onUnauthorized: (() => void) | null = null;

  get<T>(path: string, params?: Params): Promise<T> {
    return this.data.handle<T>('GET', path, undefined, params);
  }

  post<T>(path: string, body?: unknown): Promise<T> {
    return this.data.handle<T>('POST', path, body ?? {});
  }

  put<T>(path: string, body?: unknown): Promise<T> {
    return this.data.handle<T>('PUT', path, body ?? {});
  }

  delete<T>(path: string): Promise<T> {
    return this.data.handle<T>('DELETE', path);
  }
}
