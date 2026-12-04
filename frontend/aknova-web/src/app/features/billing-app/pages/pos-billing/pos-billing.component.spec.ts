import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { signal } from '@angular/core';
import { of } from 'rxjs';
import { AuthService } from '../../../../core/services/auth.service';
import { BillingApiService } from '../../../../core/services/billing-api.service';
import { BranchContextService } from '../../../../core/services/branch-context.service';
import { OfflinePosService } from '../../../../core/services/offline-pos.service';
import { ToastService } from '../../../../core/services/toast.service';
import { Product } from '../../../../core/models/api.models';
import { PosBillingComponent } from './pos-billing.component';

describe('PosBillingComponent', () => {
  const sampleProduct: Product = {
    id: 'prod-1',
    categoryId: 'cat-1',
    categoryName: 'Grocery',
    name: 'Premium Cashews 500g',
    sku: 'CAS-500',
    barcode: null,
    hsnSacCode: '0801',
    unit: 'PKT',
    costPrice: 200,
    sellingPrice: 300,
    taxRate: 0,
    currentStock: 20,
    reorderLevel: 2,
    isLowStock: false,
    isActive: true
  };

  let validateCouponSpy: jasmine.Spy;
  let infoToastSpy: jasmine.Spy;

  beforeEach(async () => {
    // 20% off with MinOrderAmount = ₹500
    validateCouponSpy = jasmine.createSpy('validateCoupon').and.callFake((code: string, orderAmount: number) => {
      if (orderAmount < 500) {
        return of({
          isValid: false,
          code,
          title: '20% Off',
          discountAmount: 0,
          message: 'Minimum order of ₹500.00 required.'
        });
      }
      return of({
        isValid: true,
        code,
        title: '20% Off',
        discountAmount: Number((orderAmount * 0.2).toFixed(2)),
        message: 'Applied'
      });
    });

    infoToastSpy = jasmine.createSpy('info');

    await TestBed.configureTestingModule({
      imports: [PosBillingComponent],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: { get: () => null } } }
        },
        {
          provide: BillingApiService,
          useValue: {
            getProducts: () => of([sampleProduct]),
            getCustomers: () => of([]),
            getBusinessSettings: () => of({
              businessId: 'biz-1',
              businessDisplayName: 'Test Mart',
              address: 'MG Road',
              phone: '9876543210',
              email: 'shop@test.in',
              isGstRegistered: false,
              isTaxInclusive: false,
              taxLabel: 'Tax',
              defaultTaxRate: 0,
              invoicePrefix: 'INV',
              nextInvoiceSequence: 1,
              invoiceFooterNote: 'Thanks',
              currencyCode: 'INR',
              timeZoneId: 'Asia/Kolkata',
              city: 'Bengaluru',
              state: 'Karnataka',
              enableAutoRoundOff: false
            }),
            validateCoupon: validateCouponSpy
          }
        },
        {
          provide: AuthService,
          useValue: {
            user: () => ({ id: 'u-1', businessId: 'biz-1' }),
            hasPermission: () => true,
            hasFeature: () => false,
            hasAnyRole: () => true
          }
        },
        {
          provide: BranchContextService,
          useValue: {
            branches: signal([]),
            selectedBranchId: signal(''),
            isBranchLocked: () => false
          }
        },
        {
          provide: OfflinePosService,
          useValue: {
            isOnline: signal(true),
            queuedInvoices: signal([]),
            syncing: signal(false),
            saveCatalogSnapshot: () => Promise.resolve(),
            loadCatalogSnapshot: () => Promise.resolve(null)
          }
        },
        {
          provide: ToastService,
          useValue: {
            success: jasmine.createSpy('success'),
            error: jasmine.createSpy('error'),
            info: infoToastSpy
          }
        }
      ]
    }).compileComponents();
  });

  it('revalidates applied coupon when cart quantity changes and removes it below minimum order', () => {
    const fixture = TestBed.createComponent(PosBillingComponent);
    const comp = fixture.componentInstance;
    fixture.detectChanges();

    // Add 2 units = ₹600 -> apply 20% coupon (₹120 off -> ₹480 total)
    comp.addToCart(sampleProduct);
    comp.addToCart(sampleProduct);
    comp.couponInput.set('FEST20');
    comp.applyCouponCode();

    expect(comp.appliedCoupon()?.code).toBe('FEST20');
    expect(comp.totals().couponDiscount).toBe(120);
    expect(comp.totals().grandTotal).toBe(480);

    // Increase quantity to 3 units (₹900) -> coupon recalculates to 20% = ₹180 off (₹720 total)
    comp.changeQty(sampleProduct.id, 1);
    expect(comp.totals().couponDiscount).toBe(180);
    expect(comp.totals().grandTotal).toBe(720);

    // Reduce quantity down to 1 unit (₹300 < ₹500 min order) -> coupon auto-clears!
    comp.setQty(sampleProduct.id, 1);
    expect(comp.appliedCoupon()).toBeNull();
    expect(comp.totals().couponDiscount).toBe(0);
    expect(comp.totals().grandTotal).toBe(300);
    expect(infoToastSpy).toHaveBeenCalledWith('Coupon Removed', 'Minimum order of ₹500.00 required.');
  });
});
