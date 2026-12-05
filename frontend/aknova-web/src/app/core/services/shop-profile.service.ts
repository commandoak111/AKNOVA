import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { AuthService } from './auth.service';
import { BillingApiService } from './billing-api.service';

export type ShopType = 'general' | 'kirana' | 'textile' | 'pharmacy' | 'electronics' | 'bakery';

export interface ShopServicePreset {
  name: string;
  rate: number;
  taxRate: number;
}

export interface ShopTypeOption {
  value: ShopType;
  label: string;
  badge: string;
  hint: string;
  defaultUnit: string;
  defaultTaxRate: number;
  variantPlaceholder: string;
  bulkUnitPlaceholder: string;
  showVariantMatrix: boolean;
  showExpiryControls: boolean;
  preferHangTags: boolean;
  expandShowroomTools: boolean;
  showWeighingScale: boolean;
  servicePresets: ShopServicePreset[];
  featureTags: { label: string; enabled: boolean }[];
}

export const SHOP_TYPE_OPTIONS: readonly ShopTypeOption[] = [
  {
    value: 'general',
    label: 'General Retail / All-in-One',
    badge: 'Balanced',
    hint: 'Full POS, batch/expiry, weighing scale, and variant matrix tools.',
    defaultUnit: 'PCS',
    defaultTaxRate: 5,
    variantPlaceholder: 'e.g. Large / Blue or 500g',
    bulkUnitPlaceholder: 'e.g. BOX / CASE',
    showVariantMatrix: true,
    showExpiryControls: true,
    preferHangTags: false,
    expandShowroomTools: false,
    showWeighingScale: true,
    servicePresets: [
      { name: 'Home Delivery Fee', rate: 50, taxRate: 0 },
      { name: 'Gift Packing Charge', rate: 30, taxRate: 5 }
    ],
    featureTags: [
      { label: 'Variant Matrix', enabled: true },
      { label: 'Expiry Alerts', enabled: true },
      { label: 'Scale Input', enabled: true }
    ]
  },
  {
    value: 'kirana',
    label: 'Kirana & Grocery Mart',
    badge: 'Grocery',
    hint: 'Fast barcode scan, weighing scale, loose KG/PKT billing, and expiry tracking.',
    defaultUnit: 'PKT',
    defaultTaxRate: 5,
    variantPlaceholder: 'e.g. 1kg Pack / Loose',
    bulkUnitPlaceholder: 'e.g. BAG / CASE',
    showVariantMatrix: false,
    showExpiryControls: true,
    preferHangTags: false,
    expandShowroomTools: false,
    showWeighingScale: true,
    servicePresets: [
      { name: 'Home Delivery Charge', rate: 40, taxRate: 0 },
      { name: 'Carry Bag / Packing', rate: 10, taxRate: 0 }
    ],
    featureTags: [
      { label: 'Weighing Scale', enabled: true },
      { label: 'Expiry Alerts', enabled: true },
      { label: 'Variant Matrix', enabled: false }
    ]
  },
  {
    value: 'textile',
    label: 'Textile & Garment Showroom',
    badge: 'Apparel',
    hint: 'Size × Color matrix, garment hang-tags, cut-meter chips, and salesperson/alteration slip.',
    defaultUnit: 'PCS',
    defaultTaxRate: 5,
    variantPlaceholder: 'e.g. 40 / White or 6.3m / Maroon',
    bulkUnitPlaceholder: 'e.g. THAAN / BOX',
    showVariantMatrix: true,
    showExpiryControls: false,
    preferHangTags: true,
    expandShowroomTools: true,
    showWeighingScale: false,
    servicePresets: [
      { name: 'Garment Alteration / Hemming', rate: 80, taxRate: 5 },
      { name: 'Saree Fall & Pico', rate: 120, taxRate: 5 },
      { name: 'Blouse Stitching', rate: 450, taxRate: 5 }
    ],
    featureTags: [
      { label: 'Size×Color Matrix', enabled: true },
      { label: 'Hang-Tags', enabled: true },
      { label: 'Expiry Alerts', enabled: false }
    ]
  },
  {
    value: 'pharmacy',
    label: 'Pharmacy & Medical Store',
    badge: 'Medical',
    hint: 'Highlights FEFO batch lots and expiry monitoring with strip/bottle defaults.',
    defaultUnit: 'STRIP',
    defaultTaxRate: 12,
    variantPlaceholder: 'e.g. 15 Tabs / 100ml',
    bulkUnitPlaceholder: 'e.g. BOX',
    showVariantMatrix: false,
    showExpiryControls: true,
    preferHangTags: false,
    expandShowroomTools: false,
    showWeighingScale: false,
    servicePresets: [
      { name: 'Home Medicine Delivery', rate: 30, taxRate: 0 },
      { name: 'Cold-Chain Ice Pack', rate: 25, taxRate: 0 }
    ],
    featureTags: [
      { label: 'FEFO Batches', enabled: true },
      { label: 'Expiry Alerts', enabled: true },
      { label: 'Weighing Scale', enabled: false }
    ]
  },
  {
    value: 'electronics',
    label: 'Mobile & Electronics Shop',
    badge: 'Tech',
    hint: 'Clean SKU/barcode catalog with 18% GST default and repair/installation presets.',
    defaultUnit: 'PCS',
    defaultTaxRate: 18,
    variantPlaceholder: 'e.g. 128GB / Black',
    bulkUnitPlaceholder: 'e.g. CARTON',
    showVariantMatrix: true,
    showExpiryControls: false,
    preferHangTags: false,
    expandShowroomTools: false,
    showWeighingScale: false,
    servicePresets: [
      { name: 'Screen Guard Fitting', rate: 100, taxRate: 18 },
      { name: 'Device Repair / Service', rate: 350, taxRate: 18 },
      { name: 'Installation Charge', rate: 250, taxRate: 18 }
    ],
    featureTags: [
      { label: 'Variant Matrix', enabled: true },
      { label: 'Repair Presets', enabled: true },
      { label: 'Expiry Alerts', enabled: false }
    ]
  },
  {
    value: 'bakery',
    label: 'Bakery & Cafe Counter',
    badge: 'Food',
    hint: 'Fast counter billing with freshness expiry alerts and weighing scale support.',
    defaultUnit: 'PCS',
    defaultTaxRate: 5,
    variantPlaceholder: 'e.g. 500g / Eggless',
    bulkUnitPlaceholder: 'e.g. TRAY / BOX',
    showVariantMatrix: false,
    showExpiryControls: true,
    preferHangTags: false,
    expandShowroomTools: false,
    showWeighingScale: true,
    servicePresets: [
      { name: 'Custom Cake Box & Ribbon', rate: 40, taxRate: 5 },
      { name: 'Local Delivery Fee', rate: 50, taxRate: 0 }
    ],
    featureTags: [
      { label: 'Freshness Expiry', enabled: true },
      { label: 'Weighing Scale', enabled: true },
      { label: 'Variant Matrix', enabled: false }
    ]
  }
];

@Injectable({ providedIn: 'root' })
export class ShopProfileService {
  private readonly auth = inject(AuthService);
  private readonly api = inject(BillingApiService);
  private readonly selectedType = signal<ShopType>('general');
  private syncedBusinessId: string | null = null;

  readonly shopType = this.selectedType.asReadonly();
  readonly options = SHOP_TYPE_OPTIONS;

  readonly activeOption = computed<ShopTypeOption>(() =>
    SHOP_TYPE_OPTIONS.find((o) => o.value === this.selectedType()) ?? SHOP_TYPE_OPTIONS[0]
  );

  readonly showVariantMatrix = computed(() => this.activeOption().showVariantMatrix);
  readonly showExpiryControls = computed(() => this.activeOption().showExpiryControls);
  readonly preferHangTags = computed(() => this.activeOption().preferHangTags);
  readonly expandShowroomTools = computed(() => this.activeOption().expandShowroomTools);
  readonly showWeighingScale = computed(() => this.activeOption().showWeighingScale);
  readonly servicePresets = computed(() => this.activeOption().servicePresets);

  constructor() {
    effect(() => {
      const user = this.auth.user();
      const bizId = user?.businessId ?? null;
      this.selectedType.set(this.readSaved(bizId));
      if (bizId && bizId !== this.syncedBusinessId && this.auth.hasPermission('settings.view')) {
        this.syncedBusinessId = bizId;
        this.api.getBusinessSettings().subscribe({
          next: (s) => this.applyFromServer(s.shopType),
          error: () => { /* keep cached fallback */ }
        });
      }
      if (!bizId) {
        this.syncedBusinessId = null;
      }
    }, { allowSignalWrites: true });
  }

  applyFromServer(raw?: string | null): void {
    const normalized = this.normalize(raw);
    this.selectedType.set(normalized);
    this.writeSaved(this.auth.user()?.businessId, normalized);
  }

  setShopType(type: ShopType): void {
    const normalized = this.normalize(type);
    this.selectedType.set(normalized);
    this.writeSaved(this.auth.user()?.businessId, normalized);
  }

  private normalize(raw?: string | null): ShopType {
    const key = (raw ?? '').trim().toLowerCase() as ShopType;
    return SHOP_TYPE_OPTIONS.some((o) => o.value === key) ? key : 'general';
  }

  private readSaved(bizId?: string | null): ShopType {
    if (!bizId) return 'general';
    try {
      return this.normalize(localStorage.getItem(`aknova_shop_type:${bizId}`));
    } catch {
      return 'general';
    }
  }

  private writeSaved(bizId: string | null | undefined, type: ShopType): void {
    if (!bizId) return;
    try {
      localStorage.setItem(`aknova_shop_type:${bizId}`, type);
    } catch { /* ignore */ }
  }
}
