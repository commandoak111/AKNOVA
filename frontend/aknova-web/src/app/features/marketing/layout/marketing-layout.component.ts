import { Component, HostListener, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { LucideAngularModule, Menu, X, Layers, ArrowRight, Mail, Phone, MapPin, MessageCircle, Sparkles } from 'lucide-angular';
import { ChatWidgetComponent } from '../../../shared/components/chat-widget/chat-widget.component';
import { SiteConfigService } from '../../../core/services/site-config.service';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';

@Component({
  selector: 'app-marketing-layout',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, LucideAngularModule, ChatWidgetComponent],
  templateUrl: './marketing-layout.component.html',
  styleUrl: './marketing-layout.component.scss'
})
export class MarketingLayoutComponent {
  readonly siteConfig = inject(SiteConfigService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  readonly brand = this.siteConfig.brand;
  readonly mobileMenuOpen = signal(false);
  readonly scrollProgress = signal(0);
  readonly demoLoading = signal(false);

  @HostListener('window:scroll')
  onScroll(): void {
    const doc = document.documentElement;
    const total = doc.scrollHeight - doc.clientHeight;
    this.scrollProgress.set(total > 0 ? Math.min(100, Math.round((window.scrollY / total) * 100)) : 0);
  }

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
