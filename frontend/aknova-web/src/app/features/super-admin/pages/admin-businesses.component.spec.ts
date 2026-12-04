import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { AdminApiService } from '../../../core/services/admin-api.service';
import { ToastService } from '../../../core/services/toast.service';
import { AdminBusinessesComponent } from './admin-businesses.component';

describe('AdminBusinessesComponent', () => {
  const sampleBusinesses = [
    {
      id: 'biz-1',
      name: 'Lakshmi Mart',
      ownerName: 'Lakshmi',
      email: 'lakshmi@test.in',
      phone: '9876543210',
      city: 'Chennai',
      state: 'Tamil Nadu',
      isActive: true,
      planName: 'Growth',
      planCode: 'GROWTH',
      subscriptionStatus: 'Active',
      userCount: 3,
      productCount: 40,
      branchCount: 2,
      invoiceCount: 15,
      billedVolume: 12500,
      disabledModules: ['purchases']
    }
  ];

  const sampleDetail = {
    id: 'biz-1',
    name: 'Lakshmi Mart',
    ownerName: 'Lakshmi',
    email: 'lakshmi@test.in',
    phone: '9876543210',
    city: 'Chennai',
    state: 'Tamil Nadu',
    isActive: true,
    createdAt: new Date().toISOString(),
    maxUsersOverride: null,
    maxProductsOverride: null,
    adminNotes: 'VIP client',
    disabledModules: ['purchases'],
    modules: [
      { key: 'pos', label: 'POS Billing & Quotations', description: 'POS', enabled: true },
      { key: 'purchases', label: 'Suppliers & Purchases', description: 'Purchases', enabled: false }
    ],
    usage: {
      activeUsers: 3,
      totalUsers: 3,
      effectiveMaxUsers: 10,
      activeProducts: 40,
      effectiveMaxProducts: 5000,
      activeBranches: 2,
      totalInvoices: 15,
      billedVolume: 12500
    },
    subscription: {
      subscriptionId: 'sub-1',
      planCode: 'GROWTH',
      planName: 'Growth',
      monthlyPrice: 999,
      status: 'Active',
      startDate: new Date().toISOString(),
      endDate: new Date(Date.now() + 30 * 86400_000).toISOString(),
      autoRenew: true,
      planMaxUsers: 10,
      planMaxProducts: 5000
    },
    settings: null,
    users: [],
    branches: []
  };

  let controlsSpy: jasmine.Spy;

  beforeEach(async () => {
    controlsSpy = jasmine.createSpy('updateBusinessControls').and.returnValue(of(sampleDetail));

    await TestBed.configureTestingModule({
      imports: [AdminBusinessesComponent],
      providers: [
        {
          provide: AdminApiService,
          useValue: {
            getBusinesses: () => of(sampleBusinesses),
            getPlans: () => of([{ id: 'pl-1', code: 'GROWTH', name: 'Growth', monthlyPrice: 999, maxUsers: 10, maxProducts: 5000, features: [], isActive: true }]),
            getBusinessDetail: () => of(sampleDetail),
            updateBusinessStatus: () => of(sampleBusinesses[0]),
            updateBusinessControls: controlsSpy,
            updateBusinessSubscription: () => of(sampleDetail),
            updateBusinessSettings: () => of(sampleDetail),
            updateClientUserStatus: () => of({}),
            resetClientUserPassword: () => of({}),
            updateClientUserAccess: () => of({})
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

  it('filters businesses and opens the client control center modal', () => {
    const fixture = TestBed.createComponent(AdminBusinessesComponent);
    const comp = fixture.componentInstance;
    fixture.detectChanges();

    expect(comp.visibleBusinesses().length).toBe(1);
    comp.filterMode.set('inactive');
    expect(comp.visibleBusinesses().length).toBe(0);
    comp.filterMode.set('restricted');
    expect(comp.visibleBusinesses().length).toBe(1);

    comp.openControlCenter('biz-1');
    fixture.detectChanges();
    expect(comp.controlOpen()).toBeTrue();
    expect(comp.selectedBusinessId()).toBe('biz-1');
  });
});
