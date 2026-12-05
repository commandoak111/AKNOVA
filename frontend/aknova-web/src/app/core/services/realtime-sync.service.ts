import { Injectable, OnDestroy, effect, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from './auth.service';

export interface RealtimeStoreEvent {
  eventType: string;
  payload?: Record<string, unknown> | null;
  occurredAtUtc: string;
}

@Injectable({ providedIn: 'root' })
export class RealtimeSyncService implements OnDestroy {
  private readonly auth = inject(AuthService);

  private controller: AbortController | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private activeBizId: string | null = null;
  private activeToken: string | null = null;
  private retryAttempt = 0;

  readonly connected = signal(false);
  readonly lastEvent = signal<RealtimeStoreEvent | null>(null);

  private readonly onOnline = (): void => {
    const token = this.auth.token();
    if (token && this.activeBizId && !this.connected()) {
      this.retryAttempt = 0;
      this.connect(token);
    }
  };

  private readonly onOffline = (): void => {
    this.disconnect();
  };

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.onOnline);
      window.addEventListener('offline', this.onOffline);
    }

    effect(() => {
      const token = this.auth.token();
      const bizId = this.auth.user()?.businessId ?? null;
      if (token && bizId) {
        if (this.activeBizId !== bizId || this.activeToken !== token || !this.controller) {
          this.activeBizId = bizId;
          this.activeToken = token;
          this.retryAttempt = 0;
          this.connect(token);
        }
      } else {
        this.activeBizId = null;
        this.activeToken = null;
        this.disconnect();
      }
    });
  }

  private connect(token: string): void {
    this.disconnect();
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return;
    }

    const ctrl = new AbortController();
    this.controller = ctrl;

    void this.pumpStream(token, ctrl)
      .then(() => {
        // Reconnect if server/proxy closed an idle SSE stream cleanly
        if (!ctrl.signal.aborted && this.auth.token() && this.activeBizId) {
          this.scheduleReconnect();
        }
      })
      .catch(async (err) => {
        if (!ctrl.signal.aborted && this.auth.token() && this.activeBizId) {
          this.connected.set(false);
          const isAuthErr = err instanceof Error && err.message.includes('status 401');
          if (isAuthErr) {
            try {
              await firstValueFrom(this.auth.refreshSession());
              return;
            } catch {
              return;
            }
          }
          this.scheduleReconnect();
        }
      });
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      return;
    }
    const baseMs = Math.min(60_000, 2000 * Math.pow(2, this.retryAttempt));
    const jitterMs = Math.floor(Math.random() * 1000);
    this.retryAttempt = Math.min(this.retryAttempt + 1, 5);

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      const fresh = this.auth.token();
      if (fresh && this.activeBizId) {
        this.connect(fresh);
      }
    }, baseMs + jitterMs);
  }

  private async pumpStream(token: string, ctrl: AbortController): Promise<void> {
    const res = await fetch(`${environment.apiUrl}/events/stream`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: ctrl.signal
    });
    if (!res.ok || !res.body) {
      throw new Error(`SSE stream status ${res.status}`);
    }

    this.connected.set(true);
    this.retryAttempt = 0;
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (!ctrl.signal.aborted) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let sepIndex = buffer.indexOf('\n\n');
      while (sepIndex !== -1) {
        const block = buffer.slice(0, sepIndex);
        buffer = buffer.slice(sepIndex + 2);
        this.handleBlock(block);
        sepIndex = buffer.indexOf('\n\n');
      }
    }

    this.connected.set(false);
  }

  private handleBlock(block: string): void {
    const lines = block.split('\n');
    let eventName = '';
    const dataLines: string[] = [];
    for (const line of lines) {
      if (line.startsWith(':')) continue;
      if (line.startsWith('event:')) eventName = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
    }
    if (!dataLines.length || eventName === 'connected') return;

    try {
      const parsed = JSON.parse(dataLines.join('\n')) as {
        EventType?: string;
        eventType?: string;
        Payload?: Record<string, unknown>;
        payload?: Record<string, unknown>;
        OccurredAtUtc?: string;
        occurredAtUtc?: string;
      };
      const evt: RealtimeStoreEvent = {
        eventType: parsed.eventType ?? parsed.EventType ?? eventName,
        payload: parsed.payload ?? parsed.Payload ?? null,
        occurredAtUtc: parsed.occurredAtUtc ?? parsed.OccurredAtUtc ?? new Date().toISOString()
      };
      this.lastEvent.set(evt);
    } catch {
      // Ignore malformed chunk
    }
  }

  private disconnect(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.controller) {
      this.controller.abort();
      this.controller = null;
    }
    this.connected.set(false);
  }

  ngOnDestroy(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.onOnline);
      window.removeEventListener('offline', this.onOffline);
    }
    this.disconnect();
  }
}
