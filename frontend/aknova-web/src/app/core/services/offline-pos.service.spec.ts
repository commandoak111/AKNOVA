import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { InvoiceDetail } from '../models/api.models';
import { AuthService } from './auth.service';
import { BillingApiService } from './billing-api.service';
import { OfflinePosService } from './offline-pos.service';
import { ToastService } from './toast.service';

describe('OfflinePosService', () => {
  let service: OfflinePosService;
  let apiSpy: jasmine.SpyObj<BillingApiService>;
  let toastSpy: jasmine.SpyObj<ToastService>;

  const samplePreview: InvoiceDetail = {
    id: 'off-1',
    invoiceNumber: 'OFFLINE-PENDING',
    invoiceDate: '2026-12-01T00:00:00Z',
    status: 'Paid',
    isGstInvoice: false,
    businessName: 'Test Store',
    businessAddress: 'Main St',
    businessPhone: '9876543210',
    businessEmail: 'test@example.com',
    taxLabel: 'Tax',
    invoiceFooterNote: 'Thanks',
    customerName: 'Walk-in Customer',
    subtotal: 100,
    discountAmount: 0,
    taxAmount: 0,
    grandTotal: 100,
    paidAmount: 100,
    dueAmount: 0,
    items: [],
    payments: []
  };

  beforeEach(() => {
    apiSpy = jasmine.createSpyObj<BillingApiService>('BillingApiService', ['createInvoice']);
    toastSpy = jasmine.createSpyObj<ToastService>('ToastService', ['success', 'info', 'error']);

    TestBed.configureTestingModule({
      providers: [
        OfflinePosService,
        { provide: AuthService, useValue: { user: () => ({ businessId: 'biz-test-1' }) } },
        { provide: BillingApiService, useValue: apiSpy },
        { provide: ToastService, useValue: toastSpy }
      ]
    });

    service = TestBed.inject(OfflinePosService);
    service.queuedInvoices.set([]);
  });

  it('queues an offline invoice and syncs it when online', async () => {
    apiSpy.createInvoice.and.returnValue(of(samplePreview));
    service.isOnline.set(true);

    const receipt = await service.enqueueInvoice(
      {
        payload: {
          customerId: null,
          invoiceDiscountAmount: 0,
          items: [{ productId: 'p1', quantity: 1, discountAmount: 0 }],
          payments: [{ paymentMethod: 'Cash', amount: 100 }]
        },
        previewSummary: { customerName: 'Walk-in', grandTotal: 100, itemCount: 1 }
      },
      samplePreview
    );

    expect(receipt.invoiceNumber).toMatch(/^OFF-/);
    expect(receipt.notes).toContain('Saved offline');
    expect(service.queuedInvoices().length).toBeGreaterThanOrEqual(1);

    const synced = await service.syncQueuedInvoices();
    expect(synced).toBeGreaterThanOrEqual(1);
    expect(apiSpy.createInvoice).toHaveBeenCalled();
    expect(toastSpy.success).toHaveBeenCalled();
  });

  it('stops syncing cleanly when API fails so queue order is preserved', async () => {
    apiSpy.createInvoice.and.returnValue(throwError(() => new Error('offline')));
    service.isOnline.set(true);

    await service.enqueueInvoice(
      {
        payload: {
          customerId: null,
          invoiceDiscountAmount: 0,
          items: [{ productId: 'p2', quantity: 2, discountAmount: 0 }],
          payments: [{ paymentMethod: 'Cash', amount: 200 }]
        },
        previewSummary: { customerName: 'Walk-in', grandTotal: 200, itemCount: 1 }
      },
      samplePreview
    );

    const countBefore = service.queuedInvoices().length;
    const synced = await service.syncQueuedInvoices();
    expect(synced).toBe(0);
    expect(service.queuedInvoices().length).toBe(countBefore);
  });

  it('isolates queued bills per businessId, sends Idempotency-Key, and skips permanent 4xx errors', async () => {
    const samplePayload = {
      invoiceDiscountAmount: 0,
      items: [{ productId: 'p1', quantity: 1, discountAmount: 0 }],
      payments: [{ paymentMethod: 'Cash' as const, amount: 100 }]
    };

    service.isOnline.set(true);
    service.queuedInvoices.set([
      {
        localId: 'OFF-BAD-400',
        businessId: 'biz-test-1',
        createdAt: '2026-12-05T10:00:00Z',
        payload: samplePayload,
        previewSummary: { customerName: 'Bad Bill', grandTotal: 100, itemCount: 1 }
      },
      {
        localId: 'OFF-GOOD-200',
        businessId: 'biz-test-1',
        createdAt: '2026-12-05T10:01:00Z',
        payload: samplePayload,
        previewSummary: { customerName: 'Good Bill', grandTotal: 100, itemCount: 1 }
      },
      {
        localId: 'OFF-OTHER-BIZ',
        businessId: 'biz-other-2',
        createdAt: '2026-12-05T10:02:00Z',
        payload: samplePayload,
        previewSummary: { customerName: 'Other Tenant', grandTotal: 100, itemCount: 1 }
      }
    ]);

    apiSpy.createInvoice.and.callFake((_payload, idempotencyKey) => {
      if (idempotencyKey === 'OFF-BAD-400') {
        return throwError(() => new HttpErrorResponse({ status: 400, error: { detail: 'Insufficient stock' } }));
      }
      return of(samplePreview);
    });

    const synced = await service.syncQueuedInvoices();
    expect(synced).toBe(1);
    expect(apiSpy.createInvoice).toHaveBeenCalledTimes(2);
    expect(apiSpy.createInvoice).toHaveBeenCalledWith(samplePayload, 'OFF-GOOD-200');
    expect(toastSpy.error).toHaveBeenCalled();
  });
});
