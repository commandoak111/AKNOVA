export interface DefaultWebsitePackage {
  id: string;
  name: string;
  price: number;
  pricePrefix?: string;
  tagline: string;
  popular?: boolean;
  deliveryEstimate: string;
  features: string[];
}

export interface DefaultBillingPlan {
  id: string;
  code: string;
  name: string;
  monthlyPrice: number;
  tagline: string;
  popular?: boolean;
  limits: string;
  features: string[];
}

export const DEFAULT_WEBSITE_PACKAGES: DefaultWebsitePackage[] = [
  {
    id: 'basic-website',
    name: 'Basic Website',
    price: 5999,
    tagline: 'Ideal for local shops, clinics, and service providers launching online.',
    deliveryEstimate: '5–7 business days',
    features: [
      'Up to 5 custom responsive pages',
      'Mobile-first modern UI design',
      'Enquiry & contact form integration',
      'Direct WhatsApp chat button',
      'Basic on-page SEO setup'
    ]
  },
  {
    id: 'professional-website',
    name: 'Professional Website',
    price: 9999,
    popular: true,
    tagline: 'Built for growing SMEs needing strong credibility and lead conversion.',
    deliveryEstimate: '7–12 business days',
    features: [
      'Up to 10 structured pages',
      'Advanced SaaS-grade UI & visual hierarchy',
      'Lead capture & contact forms',
      'WhatsApp business integration',
      'Comprehensive technical SEO setup'
    ]
  },
  {
    id: 'ecommerce-website',
    name: 'E-commerce Website',
    price: 19999,
    pricePrefix: 'Starting',
    tagline: 'Complete e-commerce web portal with catalogue, cart, payments, and admin tools.',
    deliveryEstimate: '2–3 weeks',
    features: [
      'Structured product catalogue & categories',
      'Shopping cart & checkout workflow',
      'Order management & status tracking',
      'Payment gateway integration (UPI / Cards)',
      'Dedicated store admin dashboard'
    ]
  }
];

export const DEFAULT_BILLING_PLANS: DefaultBillingPlan[] = [
  {
    id: 'starter',
    code: 'STARTER',
    name: 'Starter',
    monthlyPrice: 299,
    tagline: 'For single-counter retail shops getting off paper bills.',
    limits: '1 User • Up to 250 Products',
    features: [
      'POS Sales Billing & Invoice Print',
      'PDF Invoice Download',
      'Configurable Tax / Non-GST Billing',
      'Customer Directory & Basic Reports'
    ]
  },
  {
    id: 'basic',
    code: 'BASIC',
    name: 'Basic',
    monthlyPrice: 499,
    tagline: 'For growing retail stores managing stock & low-stock alerts.',
    limits: '3 Users • Up to 1,500 Products',
    features: [
      'Everything in Starter',
      'Inventory & Stock Ledger Tracking',
      'Low-Stock Reorder Alerts',
      'Invoice Cancellation with Stock Reversal'
    ]
  },
  {
    id: 'standard',
    code: 'STANDARD',
    name: 'Standard',
    monthlyPrice: 999,
    popular: true,
    tagline: 'Our most popular plan for multi-staff shops & GST retail.',
    limits: '8 Users • Up to 10,000 Products',
    features: [
      'Everything in Basic',
      'Role-Based Access (Owner, Manager, Cashier)',
      'Daily & Monthly Sales + Payment Reports',
      'Custom Logo & Tax Invoice Header/Footer'
    ]
  },
  {
    id: 'premium',
    code: 'PREMIUM',
    name: 'Premium',
    monthlyPrice: 1499,
    tagline: 'For high-volume retail stores needing full audit & backup control.',
    limits: 'Unlimited Users • Unlimited Products',
    features: [
      'Everything in Standard',
      'Full Audit Log History',
      'One-Click JSON/CSV Data Backup',
      'Priority Onboarding & Support'
    ]
  }
];
