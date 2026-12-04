import { Injectable, OnDestroy, effect, inject, signal } from '@angular/core';
import { environment } from '../../../environments/environment';
import { AuthService } from './auth.service';
import { ToastService } from './toast.service';

export interface RealtimeStoreEvent {
  eventType: string;
  payload?: Record<string, unknown> | null;
  occurredAtUtc: string;
}

@Injectable({ providedIn: 'root' })
export class RealtimeSyncService implements OnDestroy {
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  private controller: AbortController | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private activeBizId: string | null = null;

  readonly connected = signal(false);
  readonly lastEvent = signal<RealtimeStoreEvent | null>(null);

  constructor() {
    effect(() => {
      const token = this.auth.token();
      const bizId = this.auth.user()?.businessId ?? null;
      if (token && bizId) {
        if (this.activeBizId !== bizId || !this.controller) {
          this.activeBizId = bizId;
          this.connect(token);
        }
      } else {
        this.activeBizId = null;
        this.disconnect();
      }
    });
  }

  private connect(token: string): void {
    this.disconnect();
    const ctrl = new AbortController();
    this.controller = ctrl;

    void this.pumpStream(token, ctrl).catch(() => {
      if (!ctrl.signal.aborted && this.auth.token()) {
        this.connected.set(false);
        this.reconnectTimer = setTimeout(() => {
          const fresh = this.auth.token();
          if (fresh && this.activeBizId) this.connect(fresh);
        }, 5000);
      }
    });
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

      if (evt.eventType === 'storefront.order' && evt.payload?.['status'] === 'Pending') {
        const num = String(evt.payload['orderNumber'] ?? evt.payload['OrderNumber'] ?? '');
        const cust = String(evt.payload['customerName'] ?? evt.payload['CustomerName'] ?? 'Customer');
        this.toast.info('New Online Storefront Order', `${num} from ${cust}`);
      }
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
    this.disconnect();
  }
}
