import { ChangeDetectionStrategy, Component, NgZone, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { LucideAngularModule, Menu, X, Layers, ArrowRight, Mail, Phone, MapPin, MessageCircle, Sparkles } from 'lucide-angular';
import { ChatWidgetComponent } from '../../../shared/components/chat-widget/chat-widget.component';
import { SiteConfigService } from '../../../core/services/site-config.service';
import { AuthService } from '../../../core/services/auth.service';

@Component({
  selector: 'app-marketing-layout',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, LucideAngularModule, ChatWidgetComponent],
  templateUrl: './marketing-layout.component.html',
  styleUrl: './marketing-layout.component.scss'
})
export class MarketingLayoutComponent implements OnInit, OnDestroy {
  readonly siteConfig = inject(SiteConfigService);
  private readonly auth = inject(AuthService);
  private readonly ngZone = inject(NgZone);
  readonly brand = this.siteConfig.brand;
  readonly mobileMenuOpen = signal(false);
  readonly scrollProgress = signal(0);
  readonly demoLoading = signal(false);

  private scrollRafId: number | null = null;
  private readonly scrollHandler = (): void => {
    if (this.scrollRafId !== null) return;
    this.scrollRafId = requestAnimationFrame(() => {
      this.scrollRafId = null;
      const doc = document.documentElement;
      const total = doc.scrollHeight - doc.clientHeight;
      const next = total > 0 ? Math.min(100, Math.round((window.scrollY / total) * 100)) : 0;
      if (next !== this.scrollProgress()) {
        this.ngZone.run(() => this.scrollProgress.set(next));
      }
    });
  };

  readonly Menu = Menu;
  readonly X = X;
  readonly Layers = Layers;
  readonly ArrowRight = ArrowRight;
  readonly Mail = Mail;
  readonly Phone = Phone;
  readonly MapPin = MapPin;
  readonly MessageCircle = MessageCircle;
  readonly Sparkles = Sparkles;

  readonly currentYear = new Date().getFullYear();

  readonly navLinks = [
    { label: 'Home', path: '/', exact: true },
    { label: 'About', path: '/about', exact: false },
    { label: 'Website Services', path: '/website-services', exact: false },
    { label: 'Billing Software', path: '/billing-software', exact: false },
    { label: 'Pricing', path: '/pricing', exact: false },
    { label: 'Portfolio', path: '/portfolio', exact: false },
    { label: 'Contact', path: '/contact', exact: false }
  ];

  ngOnInit(): void {
    if (typeof window !== 'undefined') {
      this.ngZone.runOutsideAngular(() => {
        window.addEventListener('scroll', this.scrollHandler, { passive: true });
      });
    }
  }

  ngOnDestroy(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('scroll', this.scrollHandler);
    }
    if (this.scrollRafId !== null) {
      cancelAnimationFrame(this.scrollRafId);
      this.scrollRafId = null;
    }
  }

  get whatsappUrl(): string {
    return `${this.siteConfig.whatsappBaseUrl()}?text=${encodeURIComponent(
      `Hi ${this.brand().brandName}, I would like to discuss a website or billing software for my business.`
    )}`;
  }

  toggleMobileMenu(): void {
    this.mobileMenuOpen.update((v) => !v);
  }

  closeMobileMenu(): void {
    this.mobileMenuOpen.set(false);
  }

  launchLiveDemo(): void {
    this.closeMobileMenu();
    this.auth.launchDemo(this.demoLoading);
  }
}
