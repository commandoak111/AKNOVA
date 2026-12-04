import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { LucideAngularModule, ShoppingBag, Plus, Minus, CheckCircle2, Phone, MapPin, Search } from 'lucide-angular';
import { BillingApiService } from '../../../core/services/billing-api.service';
import { PublicStoreCatalog, Product, StorefrontOrder } from '../../../core/models/api.models';
import { InrCurrencyPipe } from '../../../shared/pipes/inr-currency.pipe';
import { extractApiError } from '../../../core/utils/api-error';

interface ShopCartLine {
  product: Product;
  quantity: number;
}

@Component({
  selector: 'app-public-shop',
  standalone: true,
  imports: [FormsModule, RouterLink, LucideAngularModule, InrCurrencyPipe],
  template: `
    <div class="shop-shell">
      <header class="shop-header">
        <div class="shop-head-inner">
          <div class="shop-brand">
            <span class="shop-icon"><lucide-icon [img]="ShoppingBag" [size]="20" /></span>
            <div>
              <h1>{{ catalog()?.businessName || 'AKNOVA Online Store' }}</h1>
              @if (catalog()) {
                <small>
                  <lucide-icon [img]="MapPin" [size]="12" /> {{ catalog()!.city }}, {{ catalog()!.state }}
                  • <lucide-icon [img]="Phone" [size]="12" /> {{ catalog()!.phone }}
                </small>
              }
            </div>
          </div>
          @if (catalog() && catalog()!.branches.length > 1) {
            <label class="branch-pick">
              <span>Outlet:</span>
              <select class="form-control" [ngModel]="selectedBranchId()" (ngModelChange)="onBranchChange($event)">
                @for (b of catalog()!.branches; track b.id) {
                  <option [value]="b.id">{{ b.name }}</option>
                }
              </select>
            </label>
          }
        </div>
      </header>

      <main class="shop-main">
        @if (loading()) {
          <div class="shop-card">Loading online catalog...</div>
        } @else if (errorMsg()) {
          <div class="shop-card err">
            <h2>Storefront Unavailable</h2>
            <p>{{ errorMsg() }}</p>
            <a routerLink="/" class="btn btn-outline">Go to Home</a>
          </div>
        } @else if (placedOrder()) {
          <div class="shop-card success-card">
            <lucide-icon [img]="CheckCircle2" [size]="42" />
            <h2>Order Confirmed!</h2>
            <p>Your order <strong>{{ placedOrder()!.orderNumber }}</strong> ({{ placedOrder()!.totalAmount | inr:true }}) has been sent to <strong>{{ catalog()!.businessName }}</strong>.</p>
            <div class="order-items-mini">
              @for (it of placedOrder()!.items; track it.id) {
                <div><span>{{ it.quantity }} × {{ it.productName }}</span><strong>{{ it.lineTotal | inr:true }}</strong></div>
              }
            </div>
            @if (catalog()?.upiId) {
              <p class="upi-hint">Pay online anytime to UPI ID: <strong>{{ catalog()!.upiId }}</strong> or pay on pickup/delivery.</p>
            }
            <button type="button" class="btn btn-primary" (click)="startNewOrder()">Place Another Order</button>
          </div>
        } @else if (catalog()) {
          <div class="shop-grid">
            <section class="catalog-sec">
              <div class="filters-bar">
                <div class="search-wrap">
                  <lucide-icon [img]="Search" [size]="16" />
                  <input type="text" class="form-control" placeholder="Search items..." [ngModel]="searchTerm()" (ngModelChange)="searchTerm.set($event)" />
                </div>
                <select class="form-control cat-sel" aria-label="Filter category" [ngModel]="selectedCategoryId()" (ngModelChange)="selectedCategoryId.set($event)">
                  <option value="">All Categories</option>
                  @for (c of catalog()!.categories; track c.id) {
                    <option [value]="c.id">{{ c.name }}</option>
                  }
                </select>
              </div>

              <div class="prod-grid">
                @for (p of visibleProducts(); track p.id) {
                  @let qty = cartQty(p.id);
                  <div class="prod-card" [class.oos]="p.currentStock <= 0">
                    <div class="prod-top">
                      <span class="cat-badge">{{ p.categoryName }}</span>
                      @if (p.currentStock <= 0) {
                        <span class="stock-pill out">Out of stock</span>
                      } @else {
                        <span class="stock-pill">{{ p.currentStock }} {{ p.unit }}</span>
                      }
                    </div>
                    <strong>{{ p.name }}</strong>
                    @if (p.variantLabel) {
                      <span class="var-pill">{{ p.variantLabel }}</span>
                    }
                    <div class="prod-foot">
                      <span class="price">{{ p.sellingPrice | inr:true }}</span>
                      @if (qty === 0) {
                        <button type="button" class="btn btn-primary btn-sm" [disabled]="p.currentStock <= 0" (click)="addItem(p)">Add</button>
                      } @else {
                        <div class="qty-pill">
                          <button type="button" aria-label="Decrease" (click)="deltaItem(p.id, -1)"><lucide-icon [img]="Minus" [size]="13" /></button>
                          <span>{{ qty }}</span>
                          <button type="button" aria-label="Increase" (click)="deltaItem(p.id, 1)"><lucide-icon [img]="Plus" [size]="13" /></button>
                        </div>
                      }
                    </div>
                  </div>
                } @empty {
                  <div class="shop-card">No matching items found.</div>
                }
              </div>
            </section>

            <aside class="checkout-sec shop-card">
              <h2>Your Order ({{ cart().length }})</h2>
              @if (cart().length === 0) {
                <p class="muted">Select items from the store catalog to build your order.</p>
              } @else {
                <div class="cart-list">
                  @for (line of cart(); track line.product.id) {
                    <div class="cart-row">
                      <span>{{ line.quantity }} × {{ line.product.name }}</span>
                      <strong>{{ (line.quantity * line.product.sellingPrice) | inr:true }}</strong>
                    </div>
                  }
                  <div class="cart-total">
                    <span>Estimated Subtotal</span>
                    <strong>{{ cartEstimate() | inr:true }}</strong>
                  </div>
                </div>
              }

              <div class="cust-fields">
                <div class="form-group">
                  <label>Your Name *</label>
                  <input type="text" class="form-control" [ngModel]="custName()" (ngModelChange)="custName.set($event)" placeholder="Full Name" />
                </div>
                <div class="form-group">
                  <label>Mobile Number *</label>
                  <input type="tel" class="form-control" [ngModel]="custPhone()" (ngModelChange)="custPhone.set($event)" placeholder="10-digit phone" />
                </div>
                <div class="form-group">
                  <label>Delivery Address (Optional)</label>
                  <input type="text" class="form-control" [ngModel]="custAddress()" (ngModelChange)="custAddress.set($event)" placeholder="Pickup or delivery address" />
                </div>
                <div class="form-group">
                  <label>Order Notes (Optional)</label>
                  <input type="text" class="form-control" [ngModel]="custNotes()" (ngModelChange)="custNotes.set($event)" placeholder="Packing instructions" />
                </div>
                @if (submitError()) {
                  <div class="err-inline">{{ submitError() }}</div>
                }
                <button type="button" class="btn btn-primary" style="width:100%" [disabled]="submitting() || cart().length === 0" (click)="placeOrder()">
                  {{ submitting() ? 'Placing Order...' : 'Place Online Order' }}
                </button>
              </div>
            </aside>
          </div>
        }
      </main>
    </div>
  `,
  styles: [`
    .shop-shell { min-height: 100vh; background: #f8fafc; }
    .shop-header { background: #0f172a; color: #fff; padding: 0.9rem 1.25rem; }
    .shop-head-inner { max-width: 1240px; margin: 0 auto; display: flex; justify-content: space-between; align-items: center; gap: 1rem; flex-wrap: wrap; }
    .shop-brand { display: flex; align-items: center; gap: 0.75rem; h1 { margin: 0; font-size: 1.2rem; } small { color: #cbd5e1; display: flex; align-items: center; gap: 0.3rem; flex-wrap: wrap; } }
    .shop-icon { width: 38px; height: 38px; border-radius: 10px; background: #7c3aed; display: inline-flex; align-items: center; justify-content: center; }
    .branch-pick { display: inline-flex; align-items: center; gap: 0.45rem; font-size: 0.84rem; select { width: auto; min-width: 150px; } }
    .shop-main { max-width: 1240px; margin: 0 auto; padding: 1.25rem; }
    .shop-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 1.25rem; }
    .shop-grid { display: grid; grid-template-columns: 1fr 340px; gap: 1.25rem; align-items: start; @media (max-width: 900px) { grid-template-columns: 1fr; } }
    .filters-bar { display: flex; gap: 0.65rem; flex-wrap: wrap; margin-bottom: 1rem; }
    .search-wrap { position: relative; flex: 1; min-width: 200px; lucide-icon { position: absolute; left: 0.75rem; top: 50%; transform: translateY(-50%); color: #64748b; } input { padding-left: 2.2rem; } }
    .cat-sel { width: auto; min-width: 165px; }
    .prod-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 0.85rem; }
    .prod-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 0.9rem; display: flex; flex-direction: column; gap: 0.45rem; &.oos { opacity: 0.65; } }
    .prod-top { display: flex; justify-content: space-between; font-size: 0.72rem; }
    .cat-badge { color: #64748b; font-weight: 700; }
    .stock-pill { color: #059669; font-weight: 700; &.out { color: #dc2626; } }
    .var-pill { align-self: flex-start; font-size: 0.7rem; background: #f1f5f9; padding: 0.12rem 0.45rem; border-radius: 6px; color: #475569; font-weight: 600; }
    .prod-foot { margin-top: auto; padding-top: 0.45rem; display: flex; justify-content: space-between; align-items: center; }
    .price { font-weight: 800; color: #1e3a8a; font-size: 1.02rem; }
    .qty-pill { display: inline-flex; align-items: center; gap: 0.4rem; border: 1px solid #cbd5e1; border-radius: 8px; padding: 0.15rem 0.35rem; button { border: none; background: transparent; cursor: pointer; display: inline-flex; } span { font-weight: 700; min-width: 18px; text-align: center; } }
    .cart-list { display: flex; flex-direction: column; gap: 0.45rem; padding-bottom: 0.75rem; border-bottom: 1px solid #e2e8f0; margin-bottom: 0.85rem; }
    .cart-row, .cart-total { display: flex; justify-content: space-between; font-size: 0.86rem; }
    .cart-total { padding-top: 0.45rem; border-top: 1px dashed #cbd5e1; font-size: 0.96rem; strong { color: #1e3a8a; } }
    .cust-fields { display: flex; flex-direction: column; gap: 0.6rem; }
    .muted { color: #64748b; font-size: 0.86rem; }
    .err-inline { color: #b91c1c; background: #fef2f2; border: 1px solid #fecaca; border-radius: 8px; padding: 0.5rem 0.65rem; font-size: 0.8rem; font-weight: 600; }
    .success-card { max-width: 520px; margin: 2rem auto; text-align: center; display: flex; flex-direction: column; align-items: center; gap: 0.75rem; lucide-icon { color: #059669; } }
    .order-items-mini { width: 100%; border-top: 1px solid #e2e8f0; border-bottom: 1px solid #e2e8f0; padding: 0.65rem 0; display: flex; flex-direction: column; gap: 0.35rem; div { display: flex; justify-content: space-between; font-size: 0.86rem; } }
    .upi-hint { font-size: 0.84rem; color: #1e3a8a; background: #eff6ff; padding: 0.5rem 0.75rem; border-radius: 8px; }
  `]
})
export class ShopComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(BillingApiService);

  private slug = '';
  readonly loading = signal(true);
  readonly errorMsg = signal<string | null>(null);
  readonly catalog = signal<PublicStoreCatalog | null>(null);
  readonly selectedBranchId = signal('');
  readonly searchTerm = signal('');
  readonly selectedCategoryId = signal('');
  readonly cart = signal<ShopCartLine[]>([]);
  readonly custName = signal('');
  readonly custPhone = signal('');
  readonly custAddress = signal('');
  readonly custNotes = signal('');
  readonly submitting = signal(false);
  readonly submitError = signal<string | null>(null);
  readonly placedOrder = signal<StorefrontOrder | null>(null);

  readonly ShoppingBag = ShoppingBag;
  readonly Plus = Plus;
  readonly Minus = Minus;
  readonly CheckCircle2 = CheckCircle2;
  readonly Phone = Phone;
  readonly MapPin = MapPin;
  readonly Search = Search;

  readonly visibleProducts = computed(() => {
    const items = this.catalog()?.products ?? [];
    const q = this.searchTerm().trim().toLowerCase();
    const cat = this.selectedCategoryId();
    return items.filter((p) => {
      if (cat && p.categoryId !== cat) return false;
      if (!q) return true;
      return p.name.toLowerCase().includes(q) || (p.variantLabel?.toLowerCase().includes(q) ?? false);
    });
  });

  readonly cartEstimate = computed(() =>
    Number(this.cart().reduce((sum, l) => sum + l.quantity * l.product.sellingPrice, 0).toFixed(2))
  );

  ngOnInit(): void {
    this.slug = this.route.snapshot.paramMap.get('slug') ?? '';
    this.loadCatalog();
  }

  onBranchChange(branchId: string): void {
    this.selectedBranchId.set(branchId);
    this.loadCatalog(branchId);
  }

  loadCatalog(branchId = ''): void {
    this.loading.set(true);
    this.errorMsg.set(null);
    this.api.getPublicShopCatalog(this.slug, branchId).subscribe({
      next: (cat) => {
        this.catalog.set(cat);
        if (!this.selectedBranchId() && cat.branches.length > 0) {
          this.selectedBranchId.set(cat.branches[0].id);
        }
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.errorMsg.set(extractApiError(err, 'Storefront not found or disabled.'));
      }
    });
  }

  cartQty(productId: string): number {
    return this.cart().find((l) => l.product.id === productId)?.quantity ?? 0;
  }

  addItem(product: Product): void {
    if (product.currentStock <= 0) return;
    this.cart.update((list) => [...list, { product, quantity: 1 }]);
  }

  deltaItem(productId: string, delta: number): void {
    this.cart.update((list) =>
      list
        .map((l) =>
          l.product.id === productId
            ? { ...l, quantity: Math.min(l.product.currentStock, l.quantity + delta) }
            : l
        )
        .filter((l) => l.quantity > 0)
    );
  }

  placeOrder(): void {
    if (!this.custName().trim() || !this.custPhone().trim()) {
      this.submitError.set('Please enter your name and mobile number.');
      return;
    }
    this.submitError.set(null);
    this.submitting.set(true);
    this.api
      .placePublicShopOrder(this.slug, {
        customerName: this.custName().trim(),
        customerPhone: this.custPhone().trim(),
        deliveryAddress: this.custAddress().trim() || undefined,
        notes: this.custNotes().trim() || undefined,
        branchId: this.selectedBranchId() || null,
        items: this.cart().map((l) => ({ productId: l.product.id, quantity: l.quantity }))
      })
      .subscribe({
        next: (ord) => {
          this.submitting.set(false);
          this.placedOrder.set(ord);
          this.cart.set([]);
        },
        error: (err) => {
          this.submitting.set(false);
          this.submitError.set(extractApiError(err, 'Could not place order.'));
        }
      });
  }

  startNewOrder(): void {
    this.placedOrder.set(null);
    this.loadCatalog(this.selectedBranchId());
  }
}
