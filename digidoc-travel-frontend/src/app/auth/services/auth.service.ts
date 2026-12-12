import { Injectable, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, tap, catchError, throwError, map } from 'rxjs';
import {
  LoginRequest,
  LoginResponse,
  RefreshTokenResponse,
  User,
} from '../../shared/interfaces/auth.interface';

function unwrap<T>(res: any): T {
  return res?.data ?? res;
}

// El login devuelve roles como string[] (['admin']); el perfil como objetos.
// Se normaliza a objetos para que hasRole y la UI funcionen en ambos casos.
function normalizeUser(user: any): User {
  if (!user) return user;
  const roles = Array.isArray(user.roles)
    ? user.roles.map((r: any) => (typeof r === 'string' ? { id: r, name: r, permissions: [] } : r))
    : [];
  return { ...user, roles };
}

function roleName(r: any): string {
  return typeof r === 'string' ? r : (r?.name ?? '');
}

import { environment } from '../../../environments/environment';

export interface RegisterRequest {
  fullName: string;
  email: string;
  password: string;
  institution: string;
  role?: string;
}

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private readonly API_URL = `${environment.apiUrl}/api/auth`;

  private _user = signal<User | null>(null);
  private _token = signal<string | null>(null);
  private _refreshToken = signal<string | null>(null);
  private _loading = signal<boolean>(false);
  private _error = signal<string | null>(null);

  user = this._user.asReadonly();
  token = this._token.asReadonly();
  loading = this._loading.asReadonly();
  error = this._error.asReadonly();
  isAuthenticated = computed(() => !!this._token() && !!this._user());

  constructor(
    private http: HttpClient,
    private router: Router,
  ) {
    this.loadFromStorage();
  }

  login(credentials: LoginRequest): Observable<LoginResponse> {
    this._loading.set(true);
    this._error.set(null);

    return this.http
      .post<LoginResponse>(`${this.API_URL}/login`, credentials)
      .pipe(
        map((res: any) => unwrap<LoginResponse>(res)),
        tap((response) => {
          this.setSession(response);
          this._loading.set(false);
        }),
        catchError((error) => {
          this._loading.set(false);
          this._error.set(
            error.error?.message || 'Login failed. Please try again.',
          );
          return throwError(() => error);
        }),
      );
  }

  register(data: RegisterRequest): Observable<any> {
    this._loading.set(true);
    this._error.set(null);

    return this.http
      .post(`${this.API_URL}/register`, data)
      .pipe(
        tap(() => {
          this._loading.set(false);
        }),
        catchError((error) => {
          this._loading.set(false);
          this._error.set(
            error.error?.message || 'Registration failed. Please try again.',
          );
          return throwError(() => error);
        }),
      );
  }

  logout(): void {
    const refreshToken = this._refreshToken();
    if (refreshToken) {
      this.http.post(`${this.API_URL}/logout`, {}).subscribe();
    }

    this.clearSession();
    this.router.navigate(['/auth/login']);
  }

  refreshToken(): Observable<RefreshTokenResponse> {
    const refreshToken = this._refreshToken();
    if (!refreshToken) {
      this.logout();
      return throwError(() => new Error('No refresh token'));
    }

    return this.http
      .post<RefreshTokenResponse>(`${this.API_URL}/refresh`, { refreshToken })
      .pipe(
        map((res: any) => unwrap<RefreshTokenResponse>(res)),
        tap((response) => {
          this._token.set(response.accessToken);
          this.getStorage()?.setItem('access_token', response.accessToken);
        }),
        catchError((error) => {
          this.logout();
          return throwError(() => error);
        }),
      );
  }

  getProfile(): Observable<User> {
    return this.http.get<User>(`${this.API_URL}/profile`).pipe(
      map((res: any) => normalizeUser(unwrap<User>(res))),
      tap((user) => {
        this._user.set(user);
        this.getStorage()?.setItem('user', JSON.stringify(user));
      }),
    );
  }

  // Recuperación de contraseña (backend throttled 3/min)
  forgotPassword(email: string): Observable<{ message: string }> {
    this._loading.set(true);
    this._error.set(null);
    return this.http
      .post<{ message: string }>(`${this.API_URL}/forgot-password`, { email })
      .pipe(
        map((res: any) => unwrap<{ message: string }>(res)),
        tap(() => this._loading.set(false)),
        catchError((error) => {
          this._loading.set(false);
          this._error.set(error.error?.message || 'No se pudo enviar el correo de recuperación.');
          return throwError(() => error);
        }),
      );
  }

  resetPassword(token: string, password: string): Observable<{ message: string }> {
    this._loading.set(true);
    this._error.set(null);
    return this.http
      .post<{ message: string }>(`${this.API_URL}/reset-password`, { token, password })
      .pipe(
        map((res: any) => unwrap<{ message: string }>(res)),
        tap(() => this._loading.set(false)),
        catchError((error) => {
          this._loading.set(false);
          this._error.set(error.error?.message || 'No se pudo restablecer la contraseña.');
          return throwError(() => error);
        }),
      );
  }

  hasRole(role: string): boolean {
    const user = this._user();
    return user?.roles?.some((r) => roleName(r) === role) ?? false;
  }

  hasPermission(module: string, action: string): boolean {
    const user = this._user();
    return (
      user?.roles?.some((r) =>
        (typeof r === 'string' ? [] : (r.permissions ?? []))?.some((p) => p.module === module && p.action === action),
      ) ?? false
    );
  }

  private getStorage(): Storage | null {
    try {
      // Priority: globalThis (vitest jsdom) -> window -> bare localStorage
      if (typeof globalThis !== 'undefined' && (globalThis as any).localStorage && typeof (globalThis as any).localStorage.getItem === 'function') return (globalThis as any).localStorage;
      if (typeof window !== 'undefined' && (window as any).localStorage && typeof (window as any).localStorage.getItem === 'function') return (window as any).localStorage;
      if (typeof localStorage !== 'undefined' && (localStorage as any) && typeof (localStorage as any).getItem === 'function') return localStorage as unknown as Storage;
    } catch {}
    return null;
  }

  private setSession(response: LoginResponse): void {
    this._token.set(response.accessToken);
    this._refreshToken.set(response.refreshToken);
    const user = normalizeUser(response.user);
    this._user.set(user);

    const storage = this.getStorage();
    if (storage) {
      storage.setItem('access_token', response.accessToken);
      storage.setItem('refresh_token', response.refreshToken);
      storage.setItem('user', JSON.stringify(user));
    }
  }

  private clearSession(): void {
    this._token.set(null);
    this._refreshToken.set(null);
    this._user.set(null);
    this._error.set(null);

    const storage = this.getStorage();
    if (storage) {
      storage.removeItem('access_token');
      storage.removeItem('refresh_token');
      storage.removeItem('user');
    }
  }

  private loadFromStorage(): void {
    const storage = this.getStorage();
    if (!storage) return;
    const token = storage.getItem('access_token');
    const refreshToken = storage.getItem('refresh_token');
    const user = storage.getItem('user');

    if (token && refreshToken && user) {
      this._token.set(token);
      this._refreshToken.set(refreshToken);
      try {
        // Normaliza sesiones guardadas con roles string[] (formato del login)
        this._user.set(normalizeUser(JSON.parse(user)));
      } catch {
        this.clearSession();
      }
    }
  }
}
