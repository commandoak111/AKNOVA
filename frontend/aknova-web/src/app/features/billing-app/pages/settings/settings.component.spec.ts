import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { AuthService } from '../../../../core/services/auth.service';
import { BillingApiService } from '../../../../core/services/billing-api.service';
import { ToastService } from '../../../../core/services/toast.service';
import { BusinessSettingsComponent } from './settings.component';

describe('BusinessSettingsComponent', () => {
  const sampleSettings = {
    businessId: 'biz-1',
    businessDisplayName: 'Kaveri Fresh Mart',
    address: '42 Main Road',
    phone: '9876543210',
    email: 'shop@aknova.in',
    logoUrl: null,
    isGstRegistered: false,
    isTaxInclusive: true,
    gstin: null,
    taxLabel: 'GST',
    defaultTaxRate: 5,
    invoicePrefix: 'KFM',
    nextInvoiceSequence: 12,
    invoiceFooterNote: 'Thanks',
    currencyCode: 'INR',
    timeZoneId: 'Asia/Kolkata',
    city: 'Bengaluru',
    state: 'Karnataka',
    upiId: 'shop@okaxis',
    enableLoyaltyPoints: false,
    loyaltyEarnPer100: 0,
    loyaltyPointValue: 0,
    maxCashierDiscountPercent: 10,
    managerOverridePin: null,
    hasManagerOverridePin: true
  };

  let updateSpy: jasmine.Spy;

  beforeEach(async () => {
    updateSpy = jasmine.createSpy('updateBusinessSettings').and.returnValue(of(sampleSettings));

    await TestBed.configureTestingModule({
      imports: [BusinessSettingsComponent],
      providers: [
        {
          provide: BillingApiService,
          useValue: {
            getBusinessSettings: () => of(sampleSettings),
            updateBusinessSettings: updateSpy
          }
        },
        {
          provide: AuthService,
          useValue: {
            hasPermission: (key: string) => key === 'settings.edit',
            user: () => ({ email: 'shop@aknova.in', emailVerified: true })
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

  it('loads settings, switches tabs, tracks unsaved changes, and saves valid payload', () => {
    const fixture = TestBed.createComponent(BusinessSettingsComponent);
    const comp = fixture.componentInstance;
    fixture.detectChanges();

    expect(comp.activeTab()).toBe('profile');
    expect(comp.hasUnsavedChanges()).toBeFalse();

    comp.activeTab.set('pos');
    comp.form.controls.businessDisplayName.setValue('Kaveri Updated');
    comp.form.markAsDirty();
    expect(comp.hasUnsavedChanges()).toBeTrue();

    comp.save();
    expect(updateSpy).toHaveBeenCalled();
    expect(comp.hasUnsavedChanges()).toBeFalse();
  });
});
