import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { LucideAngularModule, FolderPlus, Pencil, RefreshCw, Trash2 } from 'lucide-angular';
import { AuthService } from '../../../../core/services/auth.service';
import { BillingApiService } from '../../../../core/services/billing-api.service';
import { ConfirmDialogService } from '../../../../core/services/confirm-dialog.service';
import { ToastService } from '../../../../core/services/toast.service';
import { Category } from '../../../../core/models/api.models';
import { extractApiError } from '../../../../core/utils/api-error';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { TooltipDirective } from '../../../../shared/directives/tooltip.directive';

@Component({
  selector: 'app-categories',
  standalone: true,
  imports: [ReactiveFormsModule, LucideAngularModule, ModalComponent, TooltipDirective],
  template: `
    <div class="page-head">
      <div>
        <h1>Product Categories</h1>
        <p>Group products cleanly for fast counter lookup and reporting.</p>
      </div>
      @if (canEdit) {
        <button type="button" class="btn btn-primary btn-icon" appTooltip="Add Product Category" (click)="openCreate()">
          <lucide-icon [img]="FolderPlus" [size]="18" />
        </button>
      }
    </div>

    <div class="table-wrapper">
      <table class="data-table">
        <thead>
          <tr>
            <th>Category Name</th>
            <th>Description</th>
            <th>Products</th>
            <th>Status</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          @if (loading()) {
            @for (n of [1, 2, 3]; track n) {
              <tr><td colspan="5"><div class="skeleton skeleton-line"></div></td></tr>
            }
          } @else if (loadError()) {
            <tr>
              <td colspan="5" class="empty-row">
                Could not load categories.
                <button type="button" class="btn btn-outline btn-icon-sm" style="margin-left: 0.5rem" appTooltip="Retry Loading Categories" (click)="load()">
                  <lucide-icon [img]="RefreshCw" [size]="14" />
                </button>
              </td>
            </tr>
          } @else {
            @for (cat of categories(); track cat.id) {
              <tr>
                <td><strong>{{ cat.name }}</strong></td>
                <td>{{ cat.description || '—' }}</td>
                <td>{{ cat.productCount }}</td>
                <td>
                  <span class="badge" [class.badge-success]="cat.isActive" [class.badge-neutral]="!cat.isActive">
                    {{ cat.isActive ? 'Active' : 'Inactive' }}
                  </span>
                </td>
                <td>
                  @if (canEdit) {
                    <div style="display:flex;gap:0.35rem">
                      <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="Edit Category" (click)="openEdit(cat)">
                        <lucide-icon [img]="Pencil" [size]="15" />
                      </button>
                      <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="Delete Category" (click)="deleteCategory(cat)">
                        <lucide-icon [img]="Trash2" [size]="15" />
                      </button>
                    </div>
                  }
                </td>
              </tr>
            } @empty {
              <tr><td colspan="5" class="empty-row">No categories yet. Add your first category.</td></tr>
            }
          }
        </tbody>
      </table>
    </div>

    <app-modal [open]="modalOpen()" [title]="editingId() ? 'Edit Category' : 'Add Category'" (closed)="modalOpen.set(false)">
      <form id="categoryForm" [formGroup]="form" (ngSubmit)="save()">
        <div class="form-group">
          <label>Name *</label>
          <input type="text" class="form-control" formControlName="name" placeholder="e.g. Beverages" />
        </div>
        <div class="form-group">
          <label>Description</label>
          <textarea rows="3" class="form-control" formControlName="description" placeholder="Optional category notes"></textarea>
        </div>
        <div class="form-group">
          <label class="check-row"><input type="checkbox" formControlName="isActive" /> Active</label>
        </div>
      </form>
      <ng-container modal-footer>
        <button type="button" class="btn btn-outline" (click)="modalOpen.set(false)">Cancel</button>
        <button type="submit" form="categoryForm" class="btn btn-primary" [disabled]="saving()">
          {{ saving() ? 'Saving...' : 'Save Category' }}
        </button>
      </ng-container>
    </app-modal>
  `,
  styles: [`
    .page-head { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 1rem; margin-bottom: 1.25rem; h1 { margin: 0 0 0.2rem; font-size: 1.5rem; } p { margin: 0; color: #64748b; } }
    .empty-row { text-align: center; padding: 2rem; color: #64748b; }
    .check-row { display: flex; align-items: center; gap: 0.5rem; cursor: pointer; }
  `]
})
export class CategoriesComponent implements OnInit {
  private readonly api = inject(BillingApiService);
  private readonly auth = inject(AuthService);
  private readonly confirmDlg = inject(ConfirmDialogService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  get canEdit(): boolean {
    return this.auth.hasPermission('products.edit');
  }

  readonly categories = signal<Category[]>([]);
  readonly loading = signal(true);
  readonly loadError = signal(false);
  readonly modalOpen = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly saving = signal(false);

  readonly FolderPlus = FolderPlus;
  readonly Pencil = Pencil;
  readonly RefreshCw = RefreshCw;
  readonly Trash2 = Trash2;

  readonly form = this.fb.nonNullable.group({
    name: ['', [Validators.required]],
    description: [''],
    isActive: [true]
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set(false);
    this.api.getCategories().subscribe({
      next: (res) => {
        this.categories.set(res);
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
    this.form.reset({ name: '', description: '', isActive: true });
    this.modalOpen.set(true);
  }

  openEdit(cat: Category): void {
    this.editingId.set(cat.id);
    this.form.reset({ name: cat.name, description: cat.description || '', isActive: cat.isActive });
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
    const req$ = id ? this.api.updateCategory(id, val) : this.api.createCategory(val);

    req$.subscribe({
      next: () => {
        this.saving.set(false);
        this.modalOpen.set(false);
        this.toast.success('Category saved');
        this.load();
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.error('Save failed', extractApiError(err, 'Could not save category.'));
      }
    });
  }

  async deleteCategory(cat: Category): Promise<void> {
    const ok = await this.confirmDlg.confirm({
      title: 'Delete Category',
      message: `Delete category "${cat.name}"? Categories with existing products cannot be deleted.`,
      confirmLabel: 'Delete'
    });
    if (!ok) return;
    this.api.deleteCategory(cat.id).subscribe({
      next: () => {
        this.toast.success('Category deleted');
        this.load();
      },
      error: (err) => this.toast.error('Delete failed', extractApiError(err, 'Could not delete category.'))
    });
  }
}

