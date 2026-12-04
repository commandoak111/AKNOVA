export interface WebsitePackage {
  id: string;
  name: string;
  price: number;
  pricePrefix?: string;
  tagline: string;
  popular?: boolean;
  deliveryEstimate: string;
  features: string[];
}

export interface BillingPlan {
  id: string;
  code: string;
  name: string;
  monthlyPrice: number;
  tagline: string;
  popular?: boolean;
  limits: string;
  features: string[];
}

export interface BillingFeature {
  title: string;
  description: string;
  iconKey: string;
}

export interface ProcessStep {
  step: string;
  title: string;
  description: string;
}

export interface SampleTestimonial {
  quote: string;
  author: string;
  role: string;
  company: string;
  isSample: true;
}

export interface SamplePortfolioItem {
  id: string;
  title: string;
  category: 'Business Websites' | 'E-commerce' | 'Billing & Retail';
  industry: string;
  summary: string;
  outcomes: string[];
  stack: string[];
  isSample: true;
}

export interface FaqItem {
  question: string;
  answer: string;
}

export const WEBSITE_PACKAGES: WebsitePackage[] = [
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

export const BILLING_FEATURES: BillingFeature[] = [
  {
    title: 'Real-Time Dashboard',
    description: 'Track daily revenue, monthly trends, invoice volume, and low-stock items at a glance.',
    iconKey: 'layout-dashboard'
  },
  {
    title: 'Fast Sales Billing',
    description: 'Create multi-item bills in seconds with item discounts, Cash/UPI/Card splits, and walk-in support.',
    iconKey: 'receipt'
  },
  {
    title: 'Product Management',
    description: 'Organize SKUs, barcodes, HSN/SAC codes, cost vs. selling prices, and per-item tax rates.',
    iconKey: 'package'
  },
  {
    title: 'Inventory Control',
    description: 'Automatic stock deduction on billing, opening stock, purchase inward, and reversal on cancellation.',
    iconKey: 'boxes'
  },
  {
    title: 'Customer Directory',
    description: 'Maintain repeat customer profiles, optional GSTIN details, and complete purchase history.',
    iconKey: 'users'
  },
  {
    title: 'Invoice Printing & PDF',
    description: 'Print thermal or A4 invoices and download clean PDF bills with your shop logo and footer.',
    iconKey: 'printer'
  },
  {
    title: 'Sales & Tax Reports',
    description: 'Daily and monthly sales summaries, payment mode splits, and GST/tax breakups.',
    iconKey: 'bar-chart-3'
  },
  {
    title: 'User & Role Access',
    description: 'Separate permissions for Business Owner, Manager, and Cashier under one secure tenant.',
    iconKey: 'shield-check'
  },
  {
    title: 'Low-Stock Alerts',
    description: 'Set reorder thresholds per product and catch shortages before fast-moving items run out.',
    iconKey: 'bell-ring'
  },
  {
    title: 'One-Click Data Backup',
    description: 'Export your products, customers, and invoices anytime for reliable offline backups.',
    iconKey: 'database-backup'
  }
];

export const BILLING_PLANS: BillingPlan[] = [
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

export const WHY_CHOOSE_ITEMS = [
  {
    title: 'Built for Indian SMEs & Retail',
    description: 'Transparent INR pricing, UPI/Cash/Card support, WhatsApp-ready websites, and optional GST compliance.'
  },
  {
    title: 'Multi-Tenant Security by Design',
    description: 'Strict BusinessId isolation at both the API and PostgreSQL database access layers with role permissions.'
  },
  {
    title: 'No Bloat, Fast Everyday Workflows',
    description: 'Clean interfaces engineered so cashiers bill customers in under 15 seconds and business sites load fast.'
  },
  {
    title: 'Single Partner for Web + Ops',
    description: 'Launch your business web presence and run your back-office billing & inventory with one reliable engineering team.'
  }
];

export const DEVELOPMENT_PROCESS: ProcessStep[] = [
  {
    step: '01',
    title: 'Discovery & Scope',
    description: 'We map your business goals, target customers, page structure, or retail billing workflow.'
  },
  {
    step: '02',
    title: 'UI/UX & Architecture',
    description: 'Clean wireframes, brand-aligned components, and structured data design before coding begins.'
  },
  {
    step: '03',
    title: 'Engineering & QA',
    description: 'Responsive frontend, secure APIs, SEO basics, and real-device testing across mobile and desktop.'
  },
  {
    step: '04',
    title: 'Launch & Support',
    description: 'Smooth deployment, team walkthrough, and dependable post-launch maintenance.'
  }
];

export const SAMPLE_TESTIMONIALS: SampleTestimonial[] = [
  {
    quote: 'Our new store website started bringing WhatsApp enquiries within the first week, and moving our counter to AKNOVA billing cut end-of-day tallying time in half.',
    author: 'Ramesh Nair',
    role: 'Owner',
    company: 'Kaveri Fresh Mart (Sample)',
    isSample: true
  },
  {
    quote: 'We are not GST registered yet, so having a billing tool that lets us configure taxes cleanly without forcing rigid tax fields made onboarding effortless.',
    author: 'Priya Menon',
    role: 'Founder',
    company: 'Craft & Loom Studio (Sample)',
    isSample: true
  },
  {
    quote: 'Clean layout, transparent ₹9,999 pricing, and quick delivery. Our clinic website looks sharp on mobile and patients book appointments easily.',
    author: 'Dr. Arvind Kulkarni',
    role: 'Director',
    company: 'PulseCare Clinic (Sample)',
    isSample: true
  }
];

export const SAMPLE_PORTFOLIO: SamplePortfolioItem[] = [
  {
    id: 'sample-1',
    title: 'GreenBasket Neighbourhood Grocers',
    category: 'Billing & Retail',
    industry: 'Retail Supermarket',
    summary: 'Deployed multi-counter POS billing, barcode SKU catalog, low-stock alerts, and daily Cash/UPI reconciliation.',
    outcomes: ['35% faster checkout', 'Zero stockout surprises on top 100 SKUs', 'Automated PDF invoices'],
    stack: ['Angular', 'ASP.NET Core', 'PostgreSQL'],
    isSample: true
  },
  {
    id: 'sample-2',
    title: 'Vastra Heritage Apparel Portal',
    category: 'E-commerce',
    industry: 'Fashion & Apparel',
    summary: 'Custom e-commerce web application with filterable catalogue, shopping cart, Razorpay/UPI checkout, and order admin panel.',
    outcomes: ['Mobile-first shopping flow', 'Admin order status tracking', 'WhatsApp order updates'],
    stack: ['Angular', 'SCSS', 'Payment Gateway'],
    isSample: true
  },
  {
    id: 'sample-3',
    title: 'Apex Precision Diagnostics',
    category: 'Business Websites',
    industry: 'Healthcare Services',
    summary: '10-page professional company website with service directories, home-collection enquiry form, and local SEO structure.',
    outcomes: ['Sub-2s page loads', 'WhatsApp appointment capture', 'Structured SEO metadata'],
    stack: ['Angular', 'Responsive SCSS', 'SEO'],
    isSample: true
  },
  {
    id: 'sample-4',
    title: 'Metro Hardware & Electricals',
    category: 'Billing & Retail',
    industry: 'Hardware Distribution',
    summary: 'GST-enabled invoicing with HSN codes, manager/cashier role separation, and invoice cancellation audit trails.',
    outcomes: ['GST-ready PDF bills', 'Role-isolated cashier accounts', 'Monthly tax summaries'],
    stack: ['AKNOVA Billing', 'QuestPDF', 'PostgreSQL'],
    isSample: true
  }
];

export const MARKETING_FAQS: FaqItem[] = [
  {
    question: 'Do I need to be GST registered to use AKNOVA Billing Software?',
    answer: 'No. In Business Settings you can toggle whether your business is GST registered. Non-GST shops get clean, compliant retail invoices without mandatory GSTIN fields, while GST-registered businesses can enable GSTIN, tax labels, and per-item rates.'
  },
  {
    question: 'How long does it take to build a company website?',
    answer: 'Basic Websites (up to 5 pages) typically launch within 5–7 business days once content is shared. Professional Websites take 7–12 business days, and E-commerce stores take 2–3 weeks depending on catalogue size.'
  },
  {
    question: 'Can multiple staff members use the billing software at the same time?',
    answer: 'Yes. Business Owners can create separate Manager and Cashier accounts within their business workspace, each with scoped permissions.'
  },
  {
    question: 'Is my shop data isolated from other businesses?',
    answer: 'Yes. Every tenant is isolated by BusinessId across authentication claims, API authorization policies, and database-level query filters.'
  },
  {
    question: 'What happens if an invoice needs to be cancelled?',
    answer: 'Authorized users (Owner or Manager) can cancel an invoice with a mandatory reason. The system automatically restores product stock quantities and records the change in the audit log.'
  }
];

