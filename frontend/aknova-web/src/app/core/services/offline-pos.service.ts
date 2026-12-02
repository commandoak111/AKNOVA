import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { BusinessSettings, Customer, InvoiceDetail, PaymentMethod, Product } from '../models/api.models';
import { BillingApiService } from './billing-api.service';
import { ToastService } from './toast.service';

export interface OfflineQueuedInvoice {
  localId: string;
  createdAt: string;
  payload: {
    customerId?: string | null;
    invoiceDiscountAmount: number;
    notes?: string;
    items: { productId: string; quantity: number; discountAmount: number }[];
    payments: { paymentMethod: PaymentMethod; amount: number; referenceNumber?: string }[];
  };
  previewSummary: {
    customerName: string;
    grandTotal: number;
    itemCount: number;
  };
}

interface PosCatalogSnapshot {
  key: 'catalog';
  products: Product[];
  customers: Customer[];
  settings: BusinessSettings | null;
  updatedAt: string;
}

const DB_NAME = 'aknova_offline_pos_v1';
const DB_VERSION = 1;
const STORE_CACHE = 'cache';
const STORE_QUEUE = 'invoice_queue';

/**
 * Provides IndexedDB catalog persistence and an offline invoice queue so POS billing
 * stays uninterrupted during network outages and auto-syncs once connectivity resumes.
 */
@Injectable({ providedIn: 'root' })
export class OfflinePosService {
  private readonly api = inject(BillingApiService);
  private readonly toast = inject(ToastService);

  readonly isOnline = signal(typeof navigator !== 'undefined' ? navigator.onLine : true);
  readonly queuedInvoices = signal<OfflineQueuedInvoice[]>([]);
  readonly syncing = signal(false);

  private dbPromise: Promise<IDBDatabase> | null = null;

  constructor() {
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
    try {
      const db = await this.openDb();
      const tx = db.transaction(STORE_CACHE, 'readwrite');
      const snapshot: PosCatalogSnapshot = {
        key: 'catalog',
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
    try {
      const db = await this.openDb();
      return await new Promise((resolve) => {
        const tx = db.transaction(STORE_CACHE, 'readonly');
        const req = tx.objectStore(STORE_CACHE).get('catalog');
        req.onsuccess = () => resolve((req.result as PosCatalogSnapshot | undefined) ?? null);
        req.onerror = () => resolve(null);
      });
    } catch {
      return null;
    }
  }

  async enqueueInvoice(
    entry: Omit<OfflineQueuedInvoice, 'localId' | 'createdAt'>,
    receiptPreview: InvoiceDetail
  ): Promise<InvoiceDetail> {
    const record: OfflineQueuedInvoice = {
      ...entry,
      localId: `OFF-${Date.now().toString().slice(-6)}`,
      createdAt: new Date().toISOString()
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
    try {
      const db = await this.openDb();
      const all = await new Promise<OfflineQueuedInvoice[]>((resolve) => {
        const tx = db.transaction(STORE_QUEUE, 'readonly');
        const req = tx.objectStore(STORE_QUEUE).getAll();
        req.onsuccess = () => resolve((req.result as OfflineQueuedInvoice[]) ?? []);
        req.onerror = () => resolve([]);
      });
      this.queuedInvoices.set(all.sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
    } catch {
      // Ignore IndexedDB unavailability
    }
  }

  async syncQueuedInvoices(): Promise<number> {
    if (!this.isOnline() || this.syncing()) return 0;
    const queue = this.queuedInvoices();
    if (queue.length === 0) return 0;

    this.syncing.set(true);
    let syncedCount = 0;

    for (const item of queue) {
      try {
        await firstValueFrom(this.api.createInvoice(item.payload));
        await this.removeQueuedInvoice(item.localId);
        syncedCount++;
      } catch {
        // Stop on network/auth failure so order is preserved
        break;
      }
    }

    this.syncing.set(false);
    await this.refreshQueueSignal();

    if (syncedCount > 0) {
      this.toast.success('Offline Bills Synced', `Uploaded ${syncedCount} offline POS bill(s) to cloud.`);
    }
    return syncedCount;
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
