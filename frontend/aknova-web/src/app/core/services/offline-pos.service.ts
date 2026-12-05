import { Injectable, effect, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { BusinessSettings, Customer, InvoiceDetail, PaymentMethod, Product } from '../models/api.models';
import { AuthService } from './auth.service';
import { BillingApiService } from './billing-api.service';
import { ToastService } from './toast.service';

export interface OfflineQueuedInvoice {
  localId: string;
  businessId?: string | null;
  createdAt: string;
  syncError?: string | null;
  payload: {
    customerId?: string | null;
    branchId?: string | null;
    invoiceDiscountAmount: number;
    notes?: string;
    redeemLoyaltyPoints?: number;
    couponCode?: string | null;
    items: {
      productId?: string | null;
      quantity: number;
      discountAmount: number;
      customName?: string | null;
      unitPrice?: number | null;
      taxRate?: number | null;
    }[];
    payments: { paymentMethod: PaymentMethod; amount: number; referenceNumber?: string }[];
  };
  previewSummary: {
    customerName: string;
    grandTotal: number;
    itemCount: number;
  };
}

interface PosCatalogSnapshot {
  key: string;
  products: Product[];
  customers: Customer[];
  settings: BusinessSettings | null;
  updatedAt: string;
}

const DB_NAME = 'aknova_offline_pos_v1';
const DB_VERSION = 1;
const STORE_CACHE = 'cache';
const STORE_QUEUE = 'invoice_queue';

function generateLocalBillId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `OFF-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  }
  return `OFF-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

function isPermanentClientError(err: unknown): boolean {
  return (
    err instanceof HttpErrorResponse &&
    err.status >= 400 &&
    err.status < 500 &&
    err.status !== 408 &&
    err.status !== 429
  );
}

/**
 * Provides IndexedDB catalog persistence and an offline invoice queue scoped per business
 * so POS billing stays uninterrupted during network outages and auto-syncs safely.
 */
@Injectable({ providedIn: 'root' })
export class OfflinePosService {
  private readonly auth = inject(AuthService);
  private readonly api = inject(BillingApiService);
  private readonly toast = inject(ToastService);

  readonly isOnline = signal(typeof navigator !== 'undefined' ? navigator.onLine : true);
  readonly queuedInvoices = signal<OfflineQueuedInvoice[]>([]);
  readonly syncing = signal(false);

  private dbPromise: Promise<IDBDatabase> | null = null;
  private lastKnownBizId: string | null = null;

  constructor() {
    effect(() => {
      const bizId = this.auth.user()?.businessId ?? null;
      if (this.lastKnownBizId && !bizId) {
        // Clear cached customer/product PII on logout
        void this.clearCatalogSnapshots();
      }
      this.lastKnownBizId = bizId;
      void this.refreshQueueSignal();
    });

    if (typeof window === 'undefined') return;

    window.addEventListener('online', () => {
      this.isOnline.set(true);
      void this.syncQueuedInvoices();
    });

    window.addEventListener('offline', () => {
      this.isOnline.set(false);
    });

    void this.refreshQueueSignal();
  }

  private cacheKey(): string {
    const bizId = this.auth.user()?.businessId ?? 'anon';
    return `catalog_${bizId}`;
  }

  private openDb(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise;
    this.dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_CACHE)) {
          db.createObjectStore(STORE_CACHE, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(STORE_QUEUE)) {
          db.createObjectStore(STORE_QUEUE, { keyPath: 'localId' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return this.dbPromise;
  }

  async saveCatalogSnapshot(products: Product[], customers: Customer[], settings: BusinessSettings | null): Promise<void> {
    if (!this.auth.user()?.businessId) return;
    try {
      const db = await this.openDb();
      const tx = db.transaction(STORE_CACHE, 'readwrite');
      const snapshot: PosCatalogSnapshot = {
        key: this.cacheKey(),
        products,
        customers,
        settings,
        updatedAt: new Date().toISOString()
      };
      tx.objectStore(STORE_CACHE).put(snapshot);
    } catch {
      // Ignore IndexedDB quota/availability errors on unsupported browsers
    }
  }

  async loadCatalogSnapshot(): Promise<Omit<PosCatalogSnapshot, 'key'> | null> {
    if (!this.auth.user()?.businessId) return null;
    try {
      const db = await this.openDb();
      const key = this.cacheKey();
      return await new Promise((resolve) => {
        const tx = db.transaction(STORE_CACHE, 'readonly');
        const req = tx.objectStore(STORE_CACHE).get(key);
        req.onsuccess = () => resolve((req.result as PosCatalogSnapshot | undefined) ?? null);
        req.onerror = () => resolve(null);
      });
    } catch {
      return null;
    }
  }

  async clearCatalogSnapshots(): Promise<void> {
    try {
      const db = await this.openDb();
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_CACHE, 'readwrite');
        tx.objectStore(STORE_CACHE).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch {
      // Ignore IndexedDB unavailability
    }
  }

  async enqueueInvoice(
    entry: Omit<OfflineQueuedInvoice, 'localId' | 'createdAt' | 'businessId'>,
    receiptPreview: InvoiceDetail
  ): Promise<InvoiceDetail> {
    const businessId = this.auth.user()?.businessId ?? null;
    const record: OfflineQueuedInvoice = {
      ...entry,
      businessId,
      localId: generateLocalBillId(),
      createdAt: new Date().toISOString(),
      syncError: null
    };

    try {
      const db = await this.openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_QUEUE, 'readwrite');
        tx.objectStore(STORE_QUEUE).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      await this.refreshQueueSignal();
    } catch {
      // Fall back to in-memory signal if IndexedDB write fails
      this.queuedInvoices.update((list) => [...list, record]);
    }

    return {
      ...receiptPreview,
      invoiceNumber: record.localId,
      notes: `${receiptPreview.notes ? receiptPreview.notes + ' • ' : ''}Saved offline (pending sync)`
    };
  }

  async refreshQueueSignal(): Promise<void> {
    const activeBizId = this.auth.user()?.businessId ?? null;
    if (!activeBizId) {
      this.queuedInvoices.set([]);
      return;
    }
    try {
      const db = await this.openDb();
      const all = await new Promise<OfflineQueuedInvoice[]>((resolve) => {
        const tx = db.transaction(STORE_QUEUE, 'readonly');
        const req = tx.objectStore(STORE_QUEUE).getAll();
        req.onsuccess = () => resolve((req.result as OfflineQueuedInvoice[]) ?? []);
        req.onerror = () => resolve([]);
      });
      this.queuedInvoices.set(
        all
          .filter((x) => x.businessId === activeBizId)
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      );
    } catch {
      // Ignore IndexedDB unavailability
    }
  }

  async syncQueuedInvoices(): Promise<number> {
    const activeBizId = this.auth.user()?.businessId ?? null;
    if (!activeBizId || !this.isOnline() || this.syncing()) return 0;
    const queue = this.queuedInvoices().filter((x) => x.businessId === activeBizId && !x.syncError);
    if (queue.length === 0) return 0;

    this.syncing.set(true);
    let syncedCount = 0;
    let failedCount = 0;

    for (const item of queue) {
      try {
        await firstValueFrom(this.api.createInvoice(item.payload, item.localId));
        await this.removeQueuedInvoice(item.localId);
        syncedCount++;
      } catch (err) {
        if (isPermanentClientError(err)) {
          failedCount++;
          const detail = (err as HttpErrorResponse).error?.detail || 'Rejected by server validation.';
          await this.markQueuedInvoiceFailed(item.localId, detail);
          // Continue syncing remaining valid bills instead of blocking the entire queue
          continue;
        }
        // Stop on transient network/auth/5xx failure so ordering is preserved for retry
        break;
      }
    }

    this.syncing.set(false);
    await this.refreshQueueSignal();

    if (syncedCount > 0) {
      this.toast.success('Offline Bills Synced', `Uploaded ${syncedCount} offline POS bill(s) to cloud.`);
    }
    if (failedCount > 0) {
      this.toast.error('Offline Sync Attention', `${failedCount} queued bill(s) could not be synced automatically.`);
    }
    return syncedCount;
  }

  async dismissQueuedInvoice(localId: string): Promise<void> {
    await this.removeQueuedInvoice(localId);
    await this.refreshQueueSignal();
  }

  private async markQueuedInvoiceFailed(localId: string, reason: string): Promise<void> {
    try {
      const db = await this.openDb();
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_QUEUE, 'readwrite');
        const store = tx.objectStore(STORE_QUEUE);
        const req = store.get(localId);
        req.onsuccess = () => {
          const rec = req.result as OfflineQueuedInvoice | undefined;
          if (rec) {
            rec.syncError = reason;
            store.put(rec);
          }
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch {
      this.queuedInvoices.update((list) =>
        list.map((x) => (x.localId === localId ? { ...x, syncError: reason } : x))
      );
    }
  }

  private async removeQueuedInvoice(localId: string): Promise<void> {
    try {
      const db = await this.openDb();
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_QUEUE, 'readwrite');
        tx.objectStore(STORE_QUEUE).delete(localId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch {
      this.queuedInvoices.update((list) => list.filter((x) => x.localId !== localId));
    }
  }
}
