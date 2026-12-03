import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { AuthService } from '../../../../core/services/auth.service';
import { BillingApiService } from '../../../../core/services/billing-api.service';
import { ConfirmDialogService } from '../../../../core/services/confirm-dialog.service';
import { ToastService } from '../../../../core/services/toast.service';
import { PurchasesComponent } from './purchases.component';

describe('PurchasesComponent', () => {
  const sampleSupplier = {
    id: 'sup-1',
    name: 'Metro Distributors',
    phone: '9800001111',
    gstin: null,
    address: 'City Market',
    isActive: true,
    billCount: 1,
    totalPurchased: 1050,
    pendingPayable: 550
  };
  const sampleOrder = {
    id: 'po-1',
    supplierId: 'sup-1',
    supplierName: 'Metro Distributors',
    orderNumber: 'PO-20261204-101',
    orderDate: new Date().toISOString(),
    expectedDate: null,
    status: 'Draft',
    subtotal: 500,
    taxAmount: 25,
    grandTotal: 525,
    notes: null,
    items: []
  };

  let cancelPoSpy: jasmine.Spy;
  let updateSupplierSpy: jasmine.Spy;

  beforeEach(async () => {
    cancelPoSpy = jasmine.createSpy('cancelPurchaseOrder').and.returnValue(of({ ...sampleOrder, status: 'Cancelled' }));
    updateSupplierSpy = jasmine.createSpy('updateSupplier').and.returnValue(of(sampleSupplier));

    await TestBed.configureTestingModule({
      imports: [PurchasesComponent],
      providers: [
        {
          provide: BillingApiService,
          useValue: {
            getBranches: () => of([{ id: 'br-1', name: 'Main Store', code: 'MAIN', isDefault: true, isActive: true }]),
            getSuppliers: () => of([sampleSupplier]),
            getPurchaseBills: () => of([]),
            getPurchaseOrders: () => of([sampleOrder]),
            getPurchaseReturns: () => of([]),
            getProducts: () => of([]),
            createSupplier: () => of(sampleSupplier),
            updateSupplier: updateSupplierSpy,
            cancelPurchaseOrder: cancelPoSpy
          }
        },
        {
          provide: AuthService,
          useValue: {
            hasPermission: () => true,
            user: () => ({ businessId: 'biz-1' })
          }
        },
        {
          provide: ConfirmDialogService,
          useValue: {
            confirm: jasmine.createSpy('confirm').and.resolveTo(true)
          }
        },
        {
          provide: ToastService,
          useValue: {
            success: jasmine.createSpy('success'),
            error: jasmine.createSpy('error'),
            info: jasmine.createSpy('info')
          }
        }
      ]
    }).compileComponents();
  });

  it('loads purchase workspace, edits supplier, and cancels draft PO via confirmation service', async () => {
    const fixture = TestBed.createComponent(PurchasesComponent);
    const comp = fixture.componentInstance;
    fixture.detectChanges();

    expect(comp.loading()).toBeFalse();
    expect(comp.orders().length).toBe(1);

    comp.openSupplierModal(sampleSupplier);
    comp.supName.set('Metro Updated');
    comp.saveSupplier();
    expect(updateSupplierSpy).toHaveBeenCalledWith('sup-1', {
      name: 'Metro Updated',
      phone: '9800001111',
      gstin: undefined,
      address: 'City Market'
    });

    await comp.cancelPo(sampleOrder);
    expect(cancelPoSpy).toHaveBeenCalledWith('po-1');
  });
});
