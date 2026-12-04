import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { AdminPlansComponent } from './admin-plans.component';
import { AdminApiService } from '../../../core/services/admin-api.service';
import { SiteConfigService } from '../../../core/services/site-config.service';
import { ToastService } from '../../../core/services/toast.service';
import { AdminBusinessDetail, AdminFeatureModule, AdminSubscription, SubscriptionPlan } from '../../../core/models/api.models';

describe('AdminPlansComponent', () => {
  let fixture: ComponentFixture<AdminPlansComponent>;
  let component: AdminPlansComponent;
  let apiSpy: jasmine.SpyObj<AdminApiService>;

  const sampleModules: AdminFeatureModule[] = [
    { key: 'pos', label: 'POS Billing', description: 'Billing screen', enabled: true },
    { key: 'expenses', label: 'Expenses', description: 'Expense tracking', enabled: true },
    { key: 'ai', label: 'AI Assistant', description: 'Smart insights', enabled: true }
  ];

  const samplePlans: SubscriptionPlan[] = [
    {
      id: 'plan-1',
      code: 'STARTER',
      name: 'Starter Plan',
      monthlyPrice: 299,
      maxUsers: 2,
      maxProducts: 500,
      features: ['Core POS'],
      disabledModules: ['ai'],
      isActive: true
    }
  ];

  const sampleSubs: AdminSubscription[] = [
    {
      id: 'sub-1',
      businessId: 'biz-1',
      businessName: 'Sunrise Mart',
      planName: 'Starter Plan',
      planCode: 'STARTER',
      monthlyPrice: 299,
      status: 'Active',
      startDate: '2026-01-01T00:00:00Z',
      endDate: '2026-02-01T00:00:00Z',
      autoRenew: true
    }
  ];

  beforeEach(async () => {
    apiSpy = jasmine.createSpyObj<AdminApiService>('AdminApiService', [
      'getPlans',
      'getSubscriptions',
      'getFeatureModules',
      'createPlan',
      'updatePlan',
      'updateBusinessSubscription'
    ]);
    apiSpy.getPlans.and.returnValue(of(samplePlans));
    apiSpy.getSubscriptions.and.returnValue(of(sampleSubs));
    apiSpy.getFeatureModules.and.returnValue(of(sampleModules));
    apiSpy.updatePlan.and.returnValue(of(samplePlans[0]));
    apiSpy.createPlan.and.returnValue(of(samplePlans[0]));
    apiSpy.updateBusinessSubscription.and.returnValue(of({} as AdminBusinessDetail));

    await TestBed.configureTestingModule({
      imports: [AdminPlansComponent],
      providers: [
        { provide: AdminApiService, useValue: apiSpy },
        { provide: SiteConfigService, useValue: { refresh: jasmine.createSpy('refresh') } },
        { provide: ToastService, useValue: { success: jasmine.createSpy('success'), error: jasmine.createSpy('error') } }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(AdminPlansComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('loads plans, subscriptions, and selectable feature modules on init', () => {
    expect(component.plans().length).toBe(1);
    expect(component.featureModules().length).toBe(3);
    expect(component.enabledModulesLabel(samplePlans[0])).toBe('2 / 3 Features');
  });

  it('toggles feature checkboxes and submits disabledModules when saving plan', () => {
    component.openEditPlan(samplePlans[0]);
    expect(component.isPlanModuleDisabled('ai')).toBeTrue();
    expect(component.isPlanModuleDisabled('expenses')).toBeFalse();

    component.togglePlanModule('expenses', false);
    component.togglePlanModule('ai', true);
    component.savePlan();

    expect(apiSpy.updatePlan).toHaveBeenCalledWith(
      'plan-1',
      jasmine.objectContaining({
        code: 'STARTER',
        disabledModules: ['expenses']
      })
    );
  });

  it('opens subscription editor and submits updated tenant subscription', () => {
    component.openEditSubscription(sampleSubs[0]);
    component.subStatus = 'Trial';
    component.subAutoRenew = false;
    component.saveSubscription();

    expect(apiSpy.updateBusinessSubscription).toHaveBeenCalledWith(
      'biz-1',
      jasmine.objectContaining({
        planCode: 'STARTER',
        status: 'Trial',
        autoRenew: false
      })
    );
  });
});
