import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import {
  PlatformSettings,
  PublicSiteConfig,
  SubscriptionPlan,
  WebsitePackageConfig
} from '../models/api.models';
import { DEFAULT_BILLING_PLANS, DEFAULT_WEBSITE_PACKAGES } from '../constants/marketing-defaults';
import { ServerStatusService } from './server-status.service';

@Injectable({ providedIn: 'root' })
export class SiteConfigService {
  private readonly http = inject(HttpClient);
  private readonly serverStatus = inject(ServerStatusService);
  private readonly url = `${environment.apiUrl}/public/site-config`;
  private loadedFromApi = false;

  private readonly _brand = signal<PlatformSettings>({
    brandName: environment.brand.name,
    tagline: environment.brand.tagline,
    email: environment.brand.email,
    phone: environment.brand.phone,
    whatsAppNumber: environment.brand.whatsappNumber,
    location: environment.brand.location,
    businessHours: 'Mon–Sat, 9:30 AM – 7:00 PM IST',
    announcementText: 'Business Websites from ₹5,999 • Cloud Retail Billing from ₹299/mo'
  });

  private readonly _websitePackages = signal<WebsitePackageConfig[]>(
    DEFAULT_WEBSITE_PACKAGES.map((p, idx) => ({
      id: p.id,
      code: p.id.toUpperCase(),
      name: p.name,
      price: p.price,
      pricePrefix: p.pricePrefix ?? null,
      tagline: p.tagline,
      audienceLabel:
        p.id === 'basic-website'
          ? 'Local Shops, Clinics & Consultants'
          : p.id === 'professional-website'
            ? 'Growing SMEs, Agencies & Service Brands'
            : 'Retail Stores & Online Brands',
      deliveryEstimate: p.deliveryEstimate,
      features: p.features,
      isPopular: Boolean(p.popular),
      displayOrder: idx + 1,
      isActive: true
    }))
  );

  private readonly _billingPlans = signal<SubscriptionPlan[]>(
    DEFAULT_BILLING_PLANS.map((p) => ({
      id: p.id,
      code: p.code,
      name: p.name,
      monthlyPrice: p.monthlyPrice,
      maxUsers: 1,
      maxProducts: 250,
      features: p.features,
      isActive: true
    }))
  );

  readonly brand = this._brand.asReadonly();
  readonly websitePackages = this._websitePackages.asReadonly();
  readonly billingPlans = this._billingPlans.asReadonly();

  readonly whatsappBaseUrl = computed(() => `https://wa.me/${this._brand().whatsAppNumber}`);

  constructor() {
    this.refresh();
    effect(() => {
      const tick = this.serverStatus.recoveryTick();
      if (tick > 0 && !this.loadedFromApi) {
        this.refresh();
      }
    });
  }

  refresh(): void {
    this.http.get<PublicSiteConfig>(this.url).subscribe({
      next: (cfg) => {
        this.loadedFromApi = true;
        if (cfg.brand) this._brand.set(cfg.brand);
        if (cfg.websitePackages?.length) this._websitePackages.set(cfg.websitePackages);
        if (cfg.billingPlans?.length) this._billingPlans.set(cfg.billingPlans);
      },
      error: () => {
        // Retain fallback defaults silently when API is offline
      }
    });
  }
}

