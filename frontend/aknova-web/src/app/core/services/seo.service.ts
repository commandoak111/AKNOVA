import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

interface RouteSeoMeta {
  description: string;
  robots?: string;
}

const DEFAULT_SEO: RouteSeoMeta = {
  description: 'AKNOVA builds high-converting business websites and multi-tenant cloud billing & inventory software for retail shops and SMEs.',
  robots: 'index,follow'
};

const ROUTE_SEO_MAP: Record<string, RouteSeoMeta> = {
  '/': DEFAULT_SEO,
  '/about': {
    description: 'Learn how AKNOVA engineers business websites and cloud POS & inventory systems tailored for Indian retail shops and SMEs.',
    robots: 'index,follow'
  },
  '/website-services': {
    description: 'Custom responsive business websites, lead capture funnels, and e-commerce portals built fast by AKNOVA.',
    robots: 'index,follow'
  },
  '/billing-software': {
    description: 'Multi-tenant GST/non-GST cloud POS billing, barcode scanning, stock ledgers, branches, and CA-ready reports by AKNOVA.',
    robots: 'index,follow'
  },
  '/pricing': {
    description: 'Transparent website development packages and cloud billing SaaS plans starting at ₹299/month.',
    robots: 'index,follow'
  },
  '/portfolio': {
    description: 'Explore sample websites, e-commerce storefronts, and retail POS deployments engineered by AKNOVA.',
    robots: 'index,follow'
  },
  '/contact': {
    description: 'Request a website quote, schedule a live cloud billing demo, or reach AKNOVA support.',
    robots: 'index,follow'
  }
};

@Injectable({ providedIn: 'root' })
export class SeoService {
  private readonly router = inject(Router);
  private readonly meta = inject(Meta);
  private readonly title = inject(Title);
  private readonly doc = inject(DOCUMENT);

  init(): void {
    this.updateForUrl(this.router.url);
    this.router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        takeUntilDestroyed()
      )
      .subscribe((e) => this.updateForUrl(e.urlAfterRedirects));
  }

  private updateForUrl(rawUrl: string): void {
    const path = rawUrl.split('?')[0].split('#')[0] || '/';
    const isPrivate = path.startsWith('/app') || path.startsWith('/admin') || path.startsWith('/auth');
    const cfg = isPrivate
      ? { description: DEFAULT_SEO.description, robots: 'noindex,nofollow' }
      : (ROUTE_SEO_MAP[path] ?? DEFAULT_SEO);

    this.meta.updateTag({ name: 'description', content: cfg.description });
    this.meta.updateTag({ name: 'robots', content: cfg.robots ?? 'index,follow' });
    this.meta.updateTag({ property: 'og:title', content: this.title.getTitle() });
    this.meta.updateTag({ property: 'og:description', content: cfg.description });

    if (typeof window !== 'undefined') {
      const canonicalHref = `${window.location.origin}${path}`;
      let link = this.doc.querySelector<HTMLLinkElement>('link[rel="canonical"]');
      if (!link) {
        link = this.doc.createElement('link');
        link.rel = 'canonical';
        this.doc.head.appendChild(link);
      }
      link.href = canonicalHref;
    }
  }
}
