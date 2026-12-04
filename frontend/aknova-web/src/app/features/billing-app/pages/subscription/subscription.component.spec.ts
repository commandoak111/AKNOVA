import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { AuthService } from '../../../../core/services/auth.service';
import { BillingApiService } from '../../../../core/services/billing-api.service';
import { ToastService } from '../../../../core/services/toast.service';
import { SubscriptionComponent } from './subscription.component';

describe('SubscriptionComponent', () => {
  const sampleSub = {
    subscriptionId: 'sub-1',
    planCode: 'BASIC',
    planName: 'Basic',
    monthlyPrice: 499,
    maxUsers: 2,
    maxProducts: 200,
    status: 'Active',
    startDate: new Date().toISOString(),
    endDate: new Date(Date.now() + 86_400_000).toISOString(),
    autoRenew: true,
    activeUsers: 1,
    activeProducts: 10
  };

  let checkoutSpy: jasmine.Spy;
  let verifySpy: jasmine.Spy;

  beforeEach(async () => {
    checkoutSpy = jasmine.createSpy('createSubscriptionCheckout').and.returnValue(of({
      orderId: 'ord_test_123',
      planCode: 'PRO',
      planName: 'Pro',
      amount: 999,
      currency: 'INR',
      provider: 'SandboxCheckout',
      gatewayKeyId: null,
      requiresGatewayPayment: false
    }));
    verifySpy = jasmine.createSpy('verifySubscriptionPayment').and.returnValue(of({
      ...sampleSub,
      planCode: 'PRO',
      planName: 'Pro',
      monthlyPrice: 999
    }));

    await TestBed.configureTestingModule({
      imports: [SubscriptionComponent],
      providers: [
        {
          provide: BillingApiService,
          useValue: {
            getCurrentSubscription: () => of(sampleSub),
            getAvailablePlans: () => of([
              { id: 'pl-1', code: 'PRO', name: 'Pro', monthlyPrice: 999, maxUsers: 10, maxProducts: 1000, features: ['Multi-branch'], isActive: true }
            ]),
            getSubscriptionPayments: () => of([]),
            createSubscriptionCheckout: checkoutSpy,
            verifySubscriptionPayment: verifySpy
          }
        },
        {
          provide: AuthService,
          useValue: {
            hasPermission: (key: string) => key === 'settings.edit',
            refreshProfile: () => of({})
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

  it('starts checkout and activates plan cleanly in sandbox mode', () => {
    const fixture = TestBed.createComponent(SubscriptionComponent);
    const comp = fixture.componentInstance;
    fixture.detectChanges();

    expect(comp.current()?.planCode).toBe('BASIC');

    comp.startCheckout('PRO');
    expect(checkoutSpy).toHaveBeenCalledWith('PRO');
    expect(comp.checkoutOrder()?.orderId).toBe('ord_test_123');

    comp.confirmPayment();
    expect(verifySpy).toHaveBeenCalledWith({
      orderId: 'ord_test_123',
      paymentId: undefined,
      signature: undefined
    });
    expect(comp.current()?.planCode).toBe('PRO');
    expect(comp.checkoutOrder()).toBeNull();
  });
});
