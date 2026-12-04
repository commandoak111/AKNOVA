import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { AuthService } from '../../../../core/services/auth.service';
import { BillingApiService } from '../../../../core/services/billing-api.service';
import { ToastService } from '../../../../core/services/toast.service';
import { ShiftsComponent } from './shifts.component';

describe('ShiftsComponent', () => {
  const sampleSummary = {
    periodStartUtc: new Date().toISOString(),
    cashSales: 1200,
    upiSales: 800,
    cardSales: 400,
    creditCollectedCash: 300,
    cashRefunds: 100,
    cashExpenses: 50,
    netExpectedCashBeforeFloat: 1550,
    lastCountedCash: 500,
    cashIns: 200,
    cashDrops: 0,
    activeOpeningFloat: 500,
    hasOpenSession: true,
    movements: []
  };

  let openShiftSpy: jasmine.Spy;
  let cashMoveSpy: jasmine.Spy;

  beforeEach(async () => {
    openShiftSpy = jasmine.createSpy('openShift').and.returnValue(of(sampleSummary));
    cashMoveSpy = jasmine.createSpy('recordCashMovement').and.returnValue(of({
      id: 'm-1',
      movementType: 'CashIn',
      amount: 200,
      notes: 'Change',
      recordedByName: 'Cashier',
      occurredAt: new Date().toISOString()
    }));

    await TestBed.configureTestingModule({
      imports: [ShiftsComponent],
      providers: [
        {
          provide: BillingApiService,
          useValue: {
            getCurrentShiftSummary: () => of(sampleSummary),
            getShiftHistory: () => of([]),
            openShift: openShiftSpy,
            recordCashMovement: cashMoveSpy,
            closeShift: () => of({}),
            getBranches: () => of([{ id: 'br-1', name: 'Main Store', code: 'MAIN', isDefault: true, isActive: true }])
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

  it('calculates expected cash & variance, opens register float, and records CashIn movement', () => {
    const fixture = TestBed.createComponent(ShiftsComponent);
    const comp = fixture.componentInstance;
    fixture.detectChanges();

    expect(comp.loading()).toBeFalse();
    expect(comp.expectedDrawerCash()).toBe(2050);

    comp.openRegisterModal();
    comp.modalFloat.set(600);
    comp.submitOpenShift();
    expect(openShiftSpy).toHaveBeenCalledWith(600, undefined, comp.branchCtx.selectedBranchId());

    comp.openMovementModal('CashIn');
    comp.modalFloat.set(200);
    comp.submitMovement();
    expect(cashMoveSpy).toHaveBeenCalledWith('CashIn', 200, undefined, comp.branchCtx.selectedBranchId());
  });
});
