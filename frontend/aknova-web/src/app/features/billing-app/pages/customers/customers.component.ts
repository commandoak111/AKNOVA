import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { LucideAngularModule, Plus, Pencil, Search, ShoppingCart, X } from 'lucide-angular';
import { BillingApiService } from '../../../../core/services/billing-api.service';
import { AuthService } from '../../../../core/services/auth.service';
import { ToastService } from '../../../../core/services/toast.service';
import { Customer } from '../../../../core/models/api.models';
import { InrCurrencyPipe } from '../../../../shared/pipes/inr-currency.pipe';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';

@Component({
  selector: 'app-customers',
  standalone: true,
  imports: [RouterLink, FormsModule, ReactiveFormsModule, LucideAngularModule, InrCurrencyPipe, ModalComponent],
  template: `
    <div class="page-head">
      <div>
        <h1>Customers</h1>
        <p>Track repeat shoppers, contact details, optional GSTINs, and purchase totals.</p>
      </div>
      <button type="button" class="btn btn-primary" (click)="openCreate()">
        <lucide-icon [img]="Plus" [size]="16" />
        <span>Add Customer</span>
      </button>
    </div>

    <div class="card filter-bar">
      <div class="search-wrap">
        <lucide-icon [img]="Search" [size]="16" class="search-icon" />
        <input
          type="text"
          class="form-control"
          placeholder="Search customer name, phone, or GSTIN..."
          [ngModel]="search()"
          (ngModelChange)="search.set($event)"
          (keyup.enter)="load()" />
        @if (search()) {
          <button type="button" class="clear-btn" (click)="search.set('')" aria-label="Clear search">
            <lucide-icon [img]="X" [size]="14" />
          </button>
        }
      </div>
      <span class="count-hint">{{ visibleCustomers().length }} customer(s)</span>
    </div>

    <div class="table-wrapper">
      <table class="data-table">
        <thead>
          <tr>
            <th>Name</th>
            <th>Phone</th>
            <th>Email</th>
            <th>GSTIN</th>
            <th>Invoices</th>
            <th>Total Spent</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          @if (loading()) {
            @for (n of [1, 2, 3, 4]; track n) {
              <tr><td colspan="7"><div class="skeleton skeleton-line"></div></td></tr>
            }
          } @else if (loadError()) {
            <tr>
              <td colspan="7" class="empty-row">
                Could not load customers.
                <button type="button" class="btn btn-outline btn-sm" style="margin-left: 0.5rem" (click)="load()">Retry</button>
              </td>
            </tr>
          } @else {
            @for (c of visibleCustomers(); track c.id) {
              <tr>
                <td><strong>{{ c.name }}</strong></td>
                <td>{{ c.phone }}</td>
                <td>{{ c.email || '—' }}</td>
                <td>{{ c.gstin || '—' }}</td>
                <td>{{ c.invoiceCount }}</td>
                <td><strong>{{ c.totalSpent | inr:true }}</strong></td>
                <td>
                  <div class="row-actions">
                    <a [routerLink]="['/app/pos']" [queryParams]="{ customerId: c.id }" class="btn btn-primary btn-sm">
                      <lucide-icon [img]="ShoppingCart" [size]="14" />
                      <span>Bill</span>
                    </a>
                    @if (canEdit) {
                      <button type="button" class="btn btn-outline btn-sm" (click)="openEdit(c)">
                        <lucide-icon [img]="Pencil" [size]="14" />
                        <span>Edit</span>
                      </button>
                    }
                  </div>
                </td>
              </tr>
            } @empty {
              <tr><td colspan="7" class="empty-row">No customers found.</td></tr>
            }
          }
        </tbody>
      </table>
    </div>

    <app-modal [open]="modalOpen()" [title]="editingId() ? 'Edit Customer' : 'Add Customer'" (closed)="modalOpen.set(false)">
      <form [formGroup]="form" (ngSubmit)="save()">
        <div class="form-group"><label>Customer Name *</label><input type="text" class="form-control" formControlName="name" /></div>
        <div class="form-group"><label>Phone *</label><input type="tel" class="form-control" formControlName="phone" /></div>
        <div class="form-group"><label>Email</label><input type="email" class="form-control" formControlName="email" /></div>
        <div class="form-group"><label>Address</label><input type="text" class="form-control" formControlName="address" /></div>
        <div class="form-group"><label>Customer GSTIN (Optional)</label><input type="text" class="form-control" formControlName="gstin" /></div>
        <button type="submit" class="btn btn-primary" [disabled]="saving()">{{ saving() ? 'Saving...' : 'Save Customer' }}</button>
      </form>
    </app-modal>
  `,
  styles: [`
    .page-head { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 1rem; margin-bottom: 1.25rem; h1 { margin: 0 0 0.2rem; font-size: 1.5rem; } p { margin: 0; color: #64748b; } }
    .filter-bar { padding: 0.9rem 1.15rem; display: flex; flex-wrap: wrap; gap: 0.75rem; align-items: center; margin-bottom: 1.25rem; }
    .search-wrap { position: relative; flex: 1; min-width: 210px; .search-icon { position: absolute; left: 0.75rem; top: 50%; transform: translateY(-50%); color: #64748b; } input { padding-left: 2.3rem; padding-right: 2.1rem; } }
    .clear-btn { position: absolute; right: 0.5rem; top: 50%; transform: translateY(-50%); background: #f1f5f9; border: none; border-radius: 999px; width: 22px; height: 22px; display: inline-flex; align-items: center; justify-content: center; color: #475569; cursor: pointer; }
    .count-hint { font-size: 0.84rem; color: #64748b; font-weight: 600; }
    .row-actions { display: flex; gap: 0.45rem; flex-wrap: wrap; }
    .empty-row { text-align: center; padding: 2rem; color: #64748b; }
  `]
})
export class CustomersComponent implements OnInit {
  private readonly api = inject(BillingApiService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  readonly customers = signal<Customer[]>([]);
  readonly loading = signal(true);
  readonly loadError = signal(false);
  readonly search = signal('');
  readonly modalOpen = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly saving = signal(false);

  readonly visibleCustomers = computed(() => {
    const q = this.search().trim().toLowerCase();
    if (!q) return this.customers();
    return this.customers().filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        (c.gstin?.toLowerCase().includes(q) ?? false)
    );
  });

  readonly Plus = Plus;
  readonly Pencil = Pencil;
  readonly Search = Search;
  readonly ShoppingCart = ShoppingCart;
  readonly X = X;

  get canEdit(): boolean {
    return this.auth.hasAnyRole(['BusinessOwner', 'Manager']);
  }

  readonly form = this.fb.nonNullable.group({
    name: ['', [Validators.required]],
    phone: ['', [Validators.required]],
    email: [''],
    address: [''],
    gstin: [''],
    isActive: [true]
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set(false);
    this.api.getCustomers().subscribe({
      next: (res) => {
        this.customers.set(res);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.loadError.set(true);
      }
    });
  }

  openCreate(): void {
    this.editingId.set(null);
    this.form.reset({ name: '', phone: '', email: '', address: '', gstin: '', isActive: true });
    this.modalOpen.set(true);
  }

  openEdit(c: Customer): void {
    this.editingId.set(c.id);
    this.form.reset({
      name: c.name,
      phone: c.phone,
      email: c.email || '',
      address: c.address || '',
      gstin: c.gstin || '',
      isActive: c.isActive
    });
    this.modalOpen.set(true);
  }

  save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    const val = this.form.getRawValue();
    const id = this.editingId();
    const req$ = id ? this.api.updateCustomer(id, val) : this.api.createCustomer(val);

    req$.subscribe({
      next: () => {
        this.saving.set(false);
        this.modalOpen.set(false);
        this.toast.success('Customer saved');
        this.load();
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.error('Save failed', err?.error?.detail || 'Could not save customer.');
      }
    });
  }
}

