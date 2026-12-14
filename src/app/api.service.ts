



  // src/app/services/api.service.ts
  import { Injectable, OnDestroy } from '@angular/core';
  import { HttpClient } from '@angular/common/http';
  import { BehaviorSubject, Observable, Subscription, firstValueFrom, timer } from 'rxjs';
  import { timeout } from 'rxjs/operators';

  export type ApiMode = 'remote' | 'local';

  export interface ApiStatus {
    mode: ApiMode;
    online: boolean;
    baseUrl: string;
    lastChecked: Date | null;
    lastError: string | null;
  }

  @Injectable({
  providedIn: 'root'
})
export class ApiService implements OnDestroy {

  // ============================================================
  // CONFIG — change these to match your deployment
  // ============================================================
  readonly REMOTE_URL = 'https://renderdemo-pnzm.onrender.com';
  readonly LOCAL_URL  = 'http://localhost:5000';

  readonly HEALTH_PATH     = '/api/health';
  readonly PING_TIMEOUT_MS = 3000;    // how long we wait for remote before giving up
  readonly RECHECK_MS      = 20000;   // how often to recheck while online

  // ============================================================
  // STATE
  // ============================================================
  private statusSubject = new BehaviorSubject<ApiStatus>({
    mode: 'local',
    online: false,
    baseUrl: this.LOCAL_URL,
    lastChecked: null,
    lastError: null,
  });

  /** Subscribe in components to react to mode changes (badge, banners, etc.) */
  public status$: Observable<ApiStatus> = this.statusSubject.asObservable();

  /** Convenience stream: just the current mode */
  public mode$: Observable<ApiMode> = new Observable(sub => {
    return this.statusSubject.subscribe(s => sub.next(s.mode));
  });

  private checkInFlight = false;
  private timerSub: Subscription | null = null;
  private onlineHandler?: () => void;
  private offlineHandler?: () => void;

  // ============================================================
  // CONSTRUCTOR
  // ============================================================
  constructor(private http: HttpClient) {
    // 1. React to OS-level network events
    this.onlineHandler  = () => this.recheck();
    this.offlineHandler = () => this.applyStatus('local', 'Browser offline event');
    window.addEventListener('online',  this.onlineHandler);
    window.addEventListener('offline', this.offlineHandler);

    // 2. Initial check + start the periodic timer
    this.recheck();
    this.timerSub = timer(this.RECHECK_MS, this.RECHECK_MS)
      .subscribe(() => this.recheck());
  }

  ngOnDestroy(): void {
    if (this.onlineHandler)  window.removeEventListener('online',  this.onlineHandler);
    if (this.offlineHandler) window.removeEventListener('offline', this.offlineHandler);
    this.timerSub?.unsubscribe();
  }

  // ============================================================
  // PUBLIC API
  // ============================================================

  /** Get the URL to use RIGHT NOW. Call this on every request. */
  // getBaseUrl(): string {
  //   return this.statusSubject.value.baseUrl;
  // }
  getBaseUrl(): string {
  return this.LOCAL_URL;   // ← always local
}

  /** True when remote is reachable. */
  isOnline(): boolean {
    return this.statusSubject.value.online;
  }

  /** Current snapshot (no subscription needed). */
  getStatus(): ApiStatus {
    return this.statusSubject.value;
  }

  /** Force a fresh connectivity check. Returns the resulting mode. */
  async recheck(): Promise<ApiMode> {
    if (this.checkInFlight) {
      return this.statusSubject.value.mode;
    }
    this.checkInFlight = true;

    // 1. Browser says offline → skip the ping entirely.
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this.applyStatus('local', 'navigator.onLine = false');
      this.checkInFlight = false;
      return 'local';
    }

    // 2. Ping the remote with a short timeout.
    try {
      await firstValueFrom(
        this.http
          .get(`${this.REMOTE_URL}${this.HEALTH_PATH}`)
          .pipe(timeout(this.PING_TIMEOUT_MS))
      );
      this.applyStatus('remote', null);
    } catch (err: any) {
      this.applyStatus('local', this.describeError(err));
    }

    this.checkInFlight = false;
    return this.statusSubject.value.mode;
  }

  /** Manually force a mode (e.g. from a "Use local" toggle). */
  forceMode(mode: ApiMode): void {
    this.applyStatus(mode, `Manually forced to ${mode}`);
  }

  /** Convenience: build a full URL for a given path. */
  url(path: string): string {
    const base = this.getBaseUrl().replace(/\/+$/, '');
    const clean = path.startsWith('/') ? path : `/${path}`;
    return `${base}${clean}`;
  }

  // ============================================================
  // INTERNALS
  // ============================================================
  private applyStatus(mode: ApiMode, error: string | null): void {
    const current = this.statusSubject.value;
    const baseUrl = mode === 'remote' ? this.REMOTE_URL : this.LOCAL_URL;

    const next: ApiStatus = {
      mode,
      online: mode === 'remote',
      baseUrl,
      lastChecked: new Date(),
      lastError: error,
    };

    // Only emit when something meaningful changed
    if (
      current.mode !== next.mode ||
      current.baseUrl !== next.baseUrl ||
      current.lastError !== next.lastError
    ) {
      this.statusSubject.next(next);
      // eslint-disable-next-line no-console
      console.log(`[ApiService] mode=${mode}  base=${baseUrl}  err=${error ?? 'none'}`);
    } else {
      // Still update the "lastChecked" silently
      this.statusSubject.next({ ...current, lastChecked: next.lastChecked });
    }
  }

  private describeError(err: any): string {
    if (!err) return 'Unknown error';
    if (err.name === 'TimeoutError') return `Timeout after ${this.PING_TIMEOUT_MS}ms`;
    if (err.status === 0)           return 'Network error (CORS / DNS / offline)';
    if (err.status)                 return `HTTP ${err.status} ${err.statusText ?? ''}`.trim();
    return String(err.message ?? err);
  }
}