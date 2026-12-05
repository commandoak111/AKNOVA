import { Routes } from '@angular/router';
import { MarketingLayoutComponent } from './layout/marketing-layout.component';

export const MARKETING_ROUTES: Routes = [
  {
    path: '',
    component: MarketingLayoutComponent,
    children: [
      {
        path: '',
        loadComponent: () => import('./pages/home/home.component').then((m) => m.HomeComponent),
        title: 'AKNOVA — Web Engineering & Cloud Billing Software'
      },
      {
        path: 'about',
        loadComponent: () => import('./pages/about/about.component').then((m) => m.AboutComponent),
        title: 'About Us — AKNOVA'
      },
      {
        path: 'website-services',
        loadComponent: () =>
          import('./pages/website-services/website-services.component').then((m) => m.WebsiteServicesComponent),
        title: 'Website Development Services — AKNOVA'
      },
      {
        path: 'billing-software',
        loadComponent: () =>
          import('./pages/billing-software/billing-software.component').then((m) => m.BillingSoftwareComponent),
        title: 'Cloud Billing & Inventory Software — AKNOVA'
      },
      {
        path: 'pricing',
        loadComponent: () => import('./pages/pricing/pricing.component').then((m) => m.PricingComponent),
        title: 'Pricing — AKNOVA'
      },
      {
        path: 'portfolio',
        loadComponent: () => import('./pages/portfolio/portfolio.component').then((m) => m.PortfolioComponent),
        title: 'Portfolio — AKNOVA'
      },
      {
        path: 'contact',
        loadComponent: () => import('./pages/contact/contact.component').then((m) => m.ContactComponent),
        title: 'Contact Us — AKNOVA'
      },
      {
        path: 'privacy',
        loadComponent: () => import('./pages/legal/legal-page.component').then((m) => m.LegalPageComponent),
        data: { docKind: 'privacy' },
        title: 'Privacy Policy — AKNOVA'
      },
      {
        path: 'terms',
        loadComponent: () => import('./pages/legal/legal-page.component').then((m) => m.LegalPageComponent),
        data: { docKind: 'terms' },
        title: 'Terms of Service — AKNOVA'
      },
      {
        path: 'refund-policy',
        loadComponent: () => import('./pages/legal/legal-page.component').then((m) => m.LegalPageComponent),
        data: { docKind: 'refund' },
        title: 'Refund & Cancellation Policy — AKNOVA'
      }
    ]
  }
];

