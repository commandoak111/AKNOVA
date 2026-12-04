import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { AuthService } from '../../../../core/services/auth.service';
import { BillingApiService } from '../../../../core/services/billing-api.service';
import { ToastService } from '../../../../core/services/toast.service';
import { BranchesComponent } from './branches.component';

describe('BranchesComponent', () => {
  const sampleBranches = [
    { id: 'br-1', name: 'Main Store', code: 'MAIN', address: 'MG Road', phone: '9876543210', isDefault: true, isActive: true },
    { id: 'br-2', name: 'Airport Hub', code: 'AIR', address: 'Terminal 2', phone: '9876543211', isDefault: false, isActive: true }
  ];

  const sampleStock = [
    { productId: 'p-1', productName: 'Milk 500ml', sku: 'MLK-500', unit: 'PKT', quantity: 24 }
  ];

  let transferSpy: jasmine.Spy;
  let stockSpy: jasmine.Spy;

  beforeEach(async () => {
    transferSpy = jasmine.createSpy('transferBranchStock').and.returnValue(of({
      id: 'tr-1',
      transferNumber: 'TRF-20261204-001',
      fromBranchName: 'Main Store',
      toBranchName: 'Airport Hub',
      createdByName: 'Owner',
      transferDate: new Date().toISOString(),
      itemCount: 1,
      totalQuantity: 5
    }));
    stockSpy = jasmine.createSpy('getBranchStock').and.returnValue(of(sampleStock));

    await TestBed.configureTestingModule({
      imports: [BranchesComponent],
      providers: [
        {
          provide: BillingApiService,
          useValue: {
            getBranches: () => of(sampleBranches),
            getBranchStock: stockSpy,
            getStockTransfers: () => of([]),
            getProducts: () => of([
              {
                id: 'p-1',
                categoryId: 'c-1',
                categoryName: 'Dairy',
                name: 'Milk 500ml',
                sku: 'MLK-500',
                unit: 'PKT',
                costPrice: 22,
                sellingPrice: 28,
                taxRate: 0,
                currentStock: 24,
                reorderLevel: 5,
                isActive: true,
                isLowStock: false
              }
            ]),
            createBranch: () => of(sampleBranches[1]),
            updateBranch: () => of(sampleBranches[1]),
            transferBranchStock: transferSpy,
            receiveBranchTransfer: () => of({}),
            cancelBranchTransfer: () => of({}),
            downloadTransferChallanPdf: () => of(new Blob(['%PDF']))
          }
        },
        {
          provide: AuthService,
          useValue: {
            hasPermission: (key: string) => key === 'settings.edit' || key === 'inventory.edit',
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

  it('loads branches and stock, then submits an inter-branch stock transfer', () => {
    const fixture = TestBed.createComponent(BranchesComponent);
    const comp = fixture.componentInstance;
    fixture.detectChanges();

    expect(comp.branches().length).toBe(2);
    expect(comp.selectedBranch()?.code).toBe('MAIN');
    expect(stockSpy).toHaveBeenCalledWith('br-1');
    expect(comp.branchStock().length).toBe(1);

    comp.openTransferModal();
    comp.fromBranchId.set('br-1');
    comp.toBranchId.set('br-2');
    comp.transferProductId.set('p-1');
    comp.transferQty.set(5);
    comp.submitTransfer();

    expect(transferSpy).toHaveBeenCalledWith({
      fromBranchId: 'br-1',
      toBranchId: 'br-2',
      notes: undefined,
      twoStep: true,
      items: [{ productId: 'p-1', quantity: 5 }]
    });

    comp.switchStore(sampleBranches[1]);
    expect(comp.branchCtx.selectedBranchId()).toBe('br-2');
    expect(comp.selectedBranch()?.id).toBe('br-2');

    // Receive only enabled when active branch is destination; Cancel only when active branch is source
    const inTransit = {
      id: 'tr-99',
      transferNumber: 'TRF-20261204-099',
      fromBranchName: 'Main Store',
      toBranchName: 'Airport Hub',
      fromBranchId: 'br-1',
      toBranchId: 'br-2',
      createdByName: 'Owner',
      transferDate: new Date().toISOString(),
      itemCount: 1,
      totalQuantity: 4,
      status: 'InTransit'
    };
    comp.switchStore(sampleBranches[0]);
    expect(comp.canReceiveTransfer(inTransit)).toBeFalse();
    expect(comp.canCancelTransfer(inTransit)).toBeTrue();

    comp.switchStore(sampleBranches[1]);
    expect(comp.canReceiveTransfer(inTransit)).toBeTrue();
    expect(comp.canCancelTransfer(inTransit)).toBeFalse();
  });
});
