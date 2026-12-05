import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Building2, CreditCard, LucideAngularModule, Package, PackagePlus, Pencil, Save, Trash2 } from 'lucide-angular';
import { AdminApiService } from '../../../core/services/admin-api.service';
import { ConfirmDialogService } from '../../../core/services/confirm-dialog.service';
import { SiteConfigService } from '../../../core/services/site-config.service';
import { ToastService } from '../../../core/services/toast.service';
import { WebsitePackageConfig } from '../../../core/models/api.models';
import { extractApiError } from '../../../core/utils/api-error';
import { InrCurrencyPipe } from '../../../shared/pipes/inr-currency.pipe';
import { ModalComponent } from '../../../shared/components/modal/modal.component';
import { TooltipDirective } from '../../../shared/directives/tooltip.directive';

type AdminConfigTab = 'brand' | 'packages';

@Component({
  selector: 'app-admin-config',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ReactiveFormsModule, LucideAngularModule, InrCurrencyPipe, ModalComponent, TooltipDirective],
  template: `
    <div class="page-head">
      <div>
        <h1>Site Settings &amp; Website Packages</h1>
        <p>Manage public company contact info, announcement banner, and website packages.</p>
      </div>
      <a routerLink="/admin/plans" class="btn btn-outline btn-icon" appTooltip="Configure Billing SaaS Plans">
        <lucide-icon [img]="CreditCard" [size]="17" />
      </a>
    </div>

    @if (loadError()) {
      <div class="card load-error-card" style="margin-bottom: 1rem;">
        <div>
          <strong>Could not load site configuration</strong>
          <small>The server took too long or returned an error. Please retry.</small>
        </div>
        <button type="button" class="btn btn-outline btn-sm" (click)="loadAll()">Retry</button>
      </div>
    }

    <div class="app-tabs" role="tablist" aria-label="Site settings sections">
      <button
        type="button"
        role="tab"
        [attr.aria-selected]="activeTab() === 'brand'"
        [class.active]="activeTab() === 'brand'"
        (click)="activeTab.set('brand')">
        <lucide-icon [img]="Building2" [size]="15" />
        <span>Brand &amp; Contact Settings</span>
      </button>
      <button
        type="button"
        role="tab"
        [attr.aria-selected]="activeTab() === 'packages'"
        [class.active]="activeTab() === 'packages'"
        (click)="activeTab.set('packages')">
        <lucide-icon [img]="PackageIcon" [size]="15" />
        <span>Website Packages</span>
        <span class="tab-pill">{{ packages().length }}</span>
      </button>
    </div>

    @if (activeTab() === 'brand') {
      <div class="card config-card">
        <h2>Company Brand &amp; Contact Details</h2>
        <form [formGroup]="brandForm" (ngSubmit)="saveBrand()">
          <div class="grid-2">
            <div class="form-group"><label>Brand Name *</label><input type="text" class="form-control" formControlName="brandName" /></div>
            <div class="form-group"><label>Tagline *</label><input type="text" class="form-control" formControlName="tagline" /></div>
          </div>

          <div class="grid-3">
            <div class="form-group"><label>Contact Email *</label><input type="email" class="form-control" formControlName="email" /></div>
            <div class="form-group"><label>Phone Display *</label><input type="text" class="form-control" formControlName="phone" /></div>
            <div class="form-group"><label>WhatsApp Digits (with country code) *</label><input type="text" class="form-control" formControlName="whatsAppNumber" /></div>
          </div>

          <div class="grid-2">
            <div class="form-group"><label>Office Location *</label><input type="text" class="form-control" formControlName="location" /></div>
            <div class="form-group"><label>Business Hours *</label><input type="text" class="form-control" formControlName="businessHours" /></div>
          </div>

          <div class="form-group">
            <label>Top Announcement Banner Text</label>
            <input type="text" class="form-control" formControlName="announcementText" />
          </div>

          <button type="submit" class="btn btn-primary" [disabled]="savingBrand()">
            <lucide-icon [img]="Save" [size]="17" />
            <span>{{ savingBrand() ? 'Saving...' : 'Save Brand Settings' }}</span>
          </button>
        </form>
      </div>
    } @else {
      <div class="section-bar">
        <div>
          <h2>Website Development Packages</h2>
          <p>Displayed on Home, Website Services, Pricing, and the Interactive Quote Estimator.</p>
        </div>
        <button type="button" class="btn btn-primary btn-icon" appTooltip="Add Website Package" (click)="openCreatePkg()">
          <lucide-icon [img]="PackagePlus" [size]="17" />
        </button>
      </div>

      <div class="pkg-grid">
        @for (pkg of packages(); track pkg.id) {
          <div class="card pkg-card" [class.inactive]="!pkg.isActive">
            <div class="pkg-top">
              <div>
                <span class="badge badge-navy">#{{ pkg.displayOrder }} &bull; {{ pkg.code }}</span>
                @if (pkg.isPopular) { <span class="badge badge-purple">Popular</span> }
                <h3>{{ pkg.name }}</h3>
              </div>
              <span class="badge" [class.badge-success]="pkg.isActive" [class.badge-neutral]="!pkg.isActive">
                {{ pkg.isActive ? 'Active' : 'Hidden' }}
              </span>
            </div>

            <div class="pkg-price">
              @if (pkg.pricePrefix) { <small>{{ pkg.pricePrefix }} </small> }
              <strong>{{ pkg.price | inr }}</strong>
            </div>
            <p class="pkg-meta">{{ pkg.audienceLabel }} &bull; {{ pkg.deliveryEstimate }}</p>
            <p class="pkg-tag">{{ pkg.tagline }}</p>

            <div class="pkg-actions">
              <button type="button" class="btn btn-outline btn-icon-sm" appTooltip="Edit Website Package" (click)="openEditPkg(pkg)">
                <lucide-icon [img]="Pencil" [size]="15" />
              </button>
              <button type="button" class="btn btn-danger btn-icon-sm" appTooltip="Delete Website Package" (click)="deletePkg(pkg)">
                <lucide-icon [img]="Trash2" [size]="15" />
              </button>
            </div>
          </div>
        }
      </div>
    }

    <app-modal [open]="pkgModalOpen()" [title]="editingPkgId() ? 'Edit Website Package' : 'Add Website Package'" maxWidth="620px" (closed)="pkgModalOpen.set(false)">
      <form id="adminPkgForm" [formGroup]="pkgForm" (ngSubmit)="savePkg()">
        <div class="grid-3">
          <div class="form-group"><label>Code *</label><input type="text" class="form-control" formControlName="code" placeholder="BASIC" /></div>
          <div class="form-group"><label>Name *</label><input type="text" class="form-control" formControlName="name" /></div>
          <div class="form-group"><label>Display Order *</label><input type="number" class="form-control" formControlName="displayOrder" /></div>
        </div>

        <div class="grid-3">
          <div class="form-group"><label>Price (₹) *</label><input type="number" class="form-control" formControlName="price" /></div>
          <div class="form-group"><label>Price Prefix</label><input type="text" class="form-control" formControlName="pricePrefix" placeholder="e.g. Starting" /></div>
          <div class="form-group"><label>Delivery Estimate *</label><input type="text" class="form-control" formControlName="deliveryEstimate" placeholder="5–7 business days" /></div>
        </div>

        <div class="form-group"><label>Audience Label *</label><input type="text" class="form-control" formControlName="audienceLabel" placeholder="Local Shops & Clinics" /></div>
        <div class="form-group"><label>Tagline *</label><input type="text" class="form-control" formControlName="tagline" /></div>
        <div class="form-group">
          <label>Features (one per line) *</label>
          <textarea rows="5" class="form-control" formControlName="featuresText"></textarea>
        </div>

        <div class="checks-row">
          <label><input type="checkbox" formControlName="isPopular" /> Mark as Most Popular</label>
          <label><input type="checkbox" formControlName="isActive" /> Active on Website</label>
        </div>
      </form>
      <ng-container modal-footer>
        <button type="button" class="btn btn-outline" (click)="pkgModalOpen.set(false)">Cancel</button>
        <button type="submit" form="adminPkgForm" class="btn btn-primary" [disabled]="savingPkg()">
          {{ savingPkg() ? 'Saving...' : 'Save Package' }}
        </button>
      </ng-container>
    </app-modal>
  `,
  styles: [`
    .page-head { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 1rem; margin-bottom: 1.25rem; h1 { margin: 0 0 0.2rem; font-size: 1.5rem; } p { margin: 0; color: #64748b; } }
    .config-card { margin-bottom: 2rem; h2 { margin: 0 0 1.15rem; font-size: 1.15rem; color: #0f172a; } }
    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 0.9rem; @media (max-width: 640px) { grid-template-columns: 1fr; } }
    .grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0.9rem; @media (max-width: 768px) { grid-template-columns: 1fr; } }
    .section-bar { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 1rem; margin-bottom: 1rem; h2 { margin: 0 0 0.15rem; font-size: 1.2rem; } p { margin: 0; color: #64748b; font-size: 0.88rem; } }
    .pkg-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1rem; @media (max-width: 1024px) { grid-template-columns: 1fr; } }
    .pkg-card {
      display: flex; flex-direction: column;
      &.inactive { opacity: 0.65; }
      .pkg-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 0.5rem; h3 { margin: 0.5rem 0 0; font-size: 1.1rem; } .badge + .badge { margin-left: 0.35rem; } }
      .pkg-price { margin: 0.75rem 0 0.35rem; strong { font-size: 1.65rem; color: #1e3a8a; } small { color: #64748b; font-weight: 600; } }
      .pkg-meta { margin: 0 0 0.4rem; font-size: 0.8rem; font-weight: 600; color: #6d28d9; }
      .pkg-tag { margin: 0 0 1.15rem; font-size: 0.86rem; color: #475569; flex: 1; }
      .pkg-actions { display: flex; gap: 0.5rem; }
    }
    .checks-row { display: flex; gap: 1.25rem; flex-wrap: wrap; margin-bottom: 1rem; label { display: flex; align-items: center; gap: 0.4rem; font-size: 0.88rem; font-weight: 600; cursor: pointer; } }
  `]
})
export class AdminConfigComponent implements OnInit {
  private readonly adminApi = inject(AdminApiService);
  private readonly confirmDlg = inject(ConfirmDialogService);
  private readonly siteConfig = inject(SiteConfigService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  readonly activeTab = signal<AdminConfigTab>('brand');
  readonly packages = signal<WebsitePackageConfig[]>([]);
  readonly loading = signal(true);
  readonly loadError = signal(false);
  readonly savingBrand = signal(false);
  readonly pkgModalOpen = signal(false);
  readonly editingPkgId = signal<string | null>(null);
  readonly savingPkg = signal(false);

  readonly Save = Save;
  readonly PackagePlus = PackagePlus;
  readonly Pencil = Pencil;
  readonly Trash2 = Trash2;
  readonly CreditCard = CreditCard;
  readonly Building2 = Building2;
  readonly PackageIcon = Package;

  readonly brandForm = this.fb.nonNullable.group({
    brandName: ['', [Validators.required]],
    tagline: ['', [Validators.required]],
    email: ['', [Validators.required, Validators.email]],
    phone: ['', [Validators.required]],
    whatsAppNumber: ['', [Validators.required]],
    location: ['', [Validators.required]],
    businessHours: ['', [Validators.required]],
    announcementText: ['']
  });

  readonly pkgForm = this.fb.nonNullable.group({
    code: ['', [Validators.required]],
    name: ['', [Validators.required]],
    displayOrder: [1, [Validators.min(1)]],
    price: [5999, [Validators.min(0)]],
    pricePrefix: [''],
    deliveryEstimate: ['', [Validators.required]],
    audienceLabel: ['', [Validators.required]],
    tagline: ['', [Validators.required]],
    featuresText: ['', [Validators.required]],
    isPopular: [false],
    isActive: [true]
  });

  ngOnInit(): void {
    this.loadAll();
  }

  loadAll(): void {
    this.loading.set(true);
    this.loadError.set(false);
    this.adminApi.getPlatformConfig().subscribe({
      next: (cfg) => {
        this.brandForm.reset(cfg);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.loadError.set(true);
      }
    });
    this.adminApi.getWebsitePackages().subscribe({
      next: (list) => this.packages.set(list),
      error: () => this.loadError.set(true)
    });
  }

  saveBrand(): void {
    if (this.brandForm.invalid) {
      this.brandForm.markAllAsTouched();
      return;
    }
    this.savingBrand.set(true);
    this.adminApi.updatePlatformConfig(this.brandForm.getRawValue()).subscribe({
      next: () => {
        this.savingBrand.set(false);
        this.siteConfig.refresh();
        this.toast.success('Site configuration saved', 'Public contact details updated.');
      },
      error: (err) => {
        this.savingBrand.set(false);
        this.toast.error('Failed', extractApiError(err, 'Could not save settings.'));
      }
    });
  }

  openCreatePkg(): void {
    this.editingPkgId.set(null);
    this.pkgForm.reset({
      code: '',
      name: '',
      displayOrder: this.packages().length + 1,
      price: 5999,
      pricePrefix: '',
      deliveryEstimate: '5–7 business days',
      audienceLabel: 'Small & Medium Businesses',
      tagline: '',
      featuresText: '',
      isPopular: false,
      isActive: true
    });
    this.pkgModalOpen.set(true);
  }

  openEditPkg(pkg: WebsitePackageConfig): void {
    this.editingPkgId.set(pkg.id);
    this.pkgForm.reset({
      code: pkg.code,
      name: pkg.name,
      displayOrder: pkg.displayOrder,
      price: pkg.price,
      pricePrefix: pkg.pricePrefix || '',
      deliveryEstimate: pkg.deliveryEstimate,
      audienceLabel: pkg.audienceLabel,
      tagline: pkg.tagline,
      featuresText: pkg.features.join('\n'),
      isPopular: pkg.isPopular,
      isActive: pkg.isActive
    });
    this.pkgModalOpen.set(true);
  }

  savePkg(): void {
    if (this.pkgForm.invalid) {
      this.pkgForm.markAllAsTouched();
      return;
    }
    this.savingPkg.set(true);
    const val = this.pkgForm.getRawValue();
    const payload = {
      code: val.code,
      name: val.name,
      price: val.price,
      pricePrefix: val.pricePrefix || null,
      tagline: val.tagline,
      audienceLabel: val.audienceLabel,
      deliveryEstimate: val.deliveryEstimate,
      features: val.featuresText.split('\n').map((s) => s.trim()).filter(Boolean),
      isPopular: val.isPopular,
      displayOrder: val.displayOrder,
      isActive: val.isActive
    };

    const id = this.editingPkgId();
    const req$ = id
      ? this.adminApi.updateWebsitePackage(id, payload)
      : this.adminApi.createWebsitePackage(payload);

    req$.subscribe({
      next: () => {
        this.savingPkg.set(false);
        this.pkgModalOpen.set(false);
        this.siteConfig.refresh();
        this.toast.success('Website package saved');
        this.loadAll();
      },
      error: (err) => {
        this.savingPkg.set(false);
        this.toast.error('Failed', extractApiError(err, 'Could not save website package.'));
      }
    });
  }

  async deletePkg(pkg: WebsitePackageConfig): Promise<void> {
    const ok = await this.confirmDlg.confirm({
      title: 'Delete Website Package',
      message: `Delete website package "${pkg.name}"?`,
      confirmLabel: 'Delete'
    });
    if (!ok) return;
    this.adminApi.deleteWebsitePackage(pkg.id).subscribe({
      next: () => {
        this.siteConfig.refresh();
        this.toast.success('Package deleted', pkg.name);
        this.loadAll();
      },
      error: (err) => this.toast.error('Failed', extractApiError(err, 'Could not delete package.'))
    });
  }
}

