import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { LucideAngularModule, Plus, Pencil, Search } from 'lucide-angular';
import { BillingApiService } from '../../../../core/services/billing-api.service';
import { AuthService } from '../../../../core/services/auth.service';
import { ToastService } from '../../../../core/services/toast.service';
import { Customer } from '../../../../core/models/api.models';
import { InrCurrencyPipe } from '../../../../shared/pipes/inr-currency.pipe';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';

@Component({
  selector: 'app-customers',
  standalone: true,
  imports: [FormsModule, ReactiveFormsModule, LucideAngularModule, InrCurrencyPipe, ModalComponent],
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
        <lucide-icon [img]="Search" [size]="16" />
        <input
          type="text"
          class="form-control"
          placeholder="Search customer name or phone..."
          [ngModel]="search()"
          (ngModelChange)="search.set($event)"
          (keyup.enter)="load()" />
      </div>
      <button type="button" class="btn btn-outline btn-sm" (click)="load()">Search</button>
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
            @if (canEdit) { <th>Actions</th> }
          </tr>
        </thead>
        <tbody>
          @for (c of customers(); track c.id) {
            <tr>
              <td><strong>{{ c.name }}</strong></td>
              <td>{{ c.phone }}</td>
              <td>{{ c.email || '—' }}</td>
              <td>{{ c.gstin || '—' }}</td>
              <td>{{ c.invoiceCount }}</td>
              <td><strong>{{ c.totalSpent | inr:true }}</strong></td>
              @if (canEdit) {
                <td>
                  <button type="button" class="btn btn-outline btn-sm" (click)="openEdit(c)">
                    <lucide-icon [img]="Pencil" [size]="14" />
                    <span>Edit</span>
                  </button>
                </td>
              }
            </tr>
          } @empty {
            <tr><td colspan="7" class="empty-row">No customers found.</td></tr>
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
    .search-wrap { position: relative; flex: 1; lucide-icon { position: absolute; left: 0.75rem; top: 50%; transform: translateY(-50%); color: #64748b; } input { padding-left: 2.3rem; } }
    .empty-row { text-align: center; padding: 2rem; color: #64748b; }
  `]
})
export class CustomersComponent implements OnInit {
  private readonly api = inject(BillingApiService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  readonly customers = signal<Customer[]>([]);
  readonly search = signal('');
  readonly modalOpen = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly saving = signal(false);

  readonly Plus = Plus;
  readonly Pencil = Pencil;
  readonly Search = Search;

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
    this.api.getCustomers(this.search()).subscribe((res) => this.customers.set(res));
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

