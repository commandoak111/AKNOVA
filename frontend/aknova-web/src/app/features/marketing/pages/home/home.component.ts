import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  LucideAngularModule,
  ArrowRight,
  Globe,
  Receipt,
  Check,
  ShieldCheck,
  Sparkles,
  ChevronDown,
  LayoutDashboard,
  Package,
  Boxes,
  Users,
  Printer,
  BarChart3,
  BellRing,
  DatabaseBackup,
  Quote,
  Star,
  Clock,
  MessageCircle,
  MessageSquare,
  Zap,
  MonitorSmartphone,
  Monitor,
  Smartphone,
  SlidersHorizontal,
  SearchCheck
} from 'lucide-angular';
import {
  BILLING_FEATURES,
  WHY_CHOOSE_ITEMS,
  DEVELOPMENT_PROCESS,
  SAMPLE_TESTIMONIALS,
  SAMPLE_PORTFOLIO,
  MARKETING_FAQS
} from '../../data/marketing.data';
import { InrCurrencyPipe } from '../../../../shared/pipes/inr-currency.pipe';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { EnquiryFormComponent } from '../../../../shared/components/enquiry-form/enquiry-form.component';
import { SiteConfigService } from '../../../../core/services/site-config.service';
import { AuthService } from '../../../../core/services/auth.service';

@Component({
  selector: 'app-home',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    LucideAngularModule,
    InrCurrencyPipe,
    ModalComponent,
    EnquiryFormComponent
  ],
  templateUrl: './home.component.html',
  styleUrl: './home.component.scss'
})
export class HomeComponent {
  readonly siteConfig = inject(SiteConfigService);
  private readonly auth = inject(AuthService);
  readonly brand = this.siteConfig.brand;
  readonly demoLoading = signal(false);
  readonly websitePackages = this.siteConfig.websitePackages;
  readonly billingHighlights = BILLING_FEATURES.slice(0, 6);
  readonly billingPlans = this.siteConfig.billingPlans;
  readonly whyChoose = WHY_CHOOSE_ITEMS;
  readonly processSteps = DEVELOPMENT_PROCESS;
  readonly testimonials = SAMPLE_TESTIMONIALS;
  readonly featuredWork = SAMPLE_PORTFOLIO.slice(0, 3);
  readonly faqs = MARKETING_FAQS;

  readonly previewTab = signal<'pos' | 'website' | 'reports'>('website');
  readonly deviceMode = signal<'desktop' | 'mobile'>('desktop');
  readonly selectedSiteCode = signal<string>('PROFESSIONAL');
  readonly billingAddonCode = signal<string>('NONE');
  readonly openFaqIndex = signal<number | null>(0);
  readonly enquiryModalOpen = signal(false);
  readonly demoModalOpen = signal(false);
  readonly selectedPackage = signal('');

  readonly configuredWebsite = computed(() => {
    const pkgs = this.websitePackages();
    return pkgs.find((p) => p.code === this.selectedSiteCode()) ?? pkgs[0];
  });

  readonly configuredBilling = computed(() => {
    const code = this.billingAddonCode();
    if (code === 'NONE') return null;
    return this.billingPlans().find((p) => p.code === code) ?? null;
  });

  readonly MessageSquare = MessageSquare;
  readonly Monitor = Monitor;
  readonly Smartphone = Smartphone;
  readonly SlidersHorizontal = SlidersHorizontal;
  readonly SearchCheck = SearchCheck;

  readonly ArrowRight = ArrowRight;
  readonly Globe = Globe;
  readonly Receipt = Receipt;
  readonly Check = Check;
  readonly ShieldCheck = ShieldCheck;
  readonly Sparkles = Sparkles;
  readonly ChevronDown = ChevronDown;
  readonly Quote = Quote;
  readonly Star = Star;
  readonly Clock = Clock;
  readonly MessageCircle = MessageCircle;
  readonly Zap = Zap;
  readonly MonitorSmartphone = MonitorSmartphone;
  readonly BarChart3 = BarChart3;

  readonly iconMap: Record<string, typeof LayoutDashboard> = {
    'layout-dashboard': LayoutDashboard,
    receipt: Receipt,
    package: Package,
    boxes: Boxes,
    users: Users,
    printer: Printer,
    'bar-chart-3': BarChart3,
    'shield-check': ShieldCheck,
    'bell-ring': BellRing,
    'database-backup': DatabaseBackup
  };

  readonly packageOptionLabels = computed(() =>
    this.websitePackages().map(
      (p) => `${p.name} (${p.pricePrefix ? p.pricePrefix + ' ' : ''}₹${p.price.toLocaleString('en-IN')})`
    )
  );

  readonly planOptionLabels = computed(() =>
    this.billingPlans().map(
      (p) => `${p.name} (₹${p.monthlyPrice}/month)`
    )
  );

  get whatsappUrl(): string {
    return `${this.siteConfig.whatsappBaseUrl()}?text=${encodeURIComponent(
      `Hi ${this.brand().brandName}, I saw your website and would like to discuss a project or billing demo.`
    )}`;
  }

  toggleFaq(index: number): void {
    this.openFaqIndex.update((current) => (current === index ? null : index));
  }

  openWebsiteEnquiry(pkgName = ''): void {
    this.selectedPackage.set(pkgName);
    this.enquiryModalOpen.set(true);
  }

  openDemoModal(): void {
    this.demoModalOpen.set(true);
  }

  launchLiveDemo(): void {
    this.auth.launchDemo(this.demoLoading);
  }

  requestConfiguredQuote(): void {
    const site = this.configuredWebsite();
    if (!site) return;
    const baseLabel = `${site.name} (${site.pricePrefix ? site.pricePrefix + ' ' : ''}₹${site.price.toLocaleString('en-IN')})`;
    this.openWebsiteEnquiry(baseLabel);
  }
}
