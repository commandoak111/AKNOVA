import { ExpenseCategory, PaymentMethod } from '../models/api.models';
import { ShopType } from '../services/shop-profile.service';

export type ReportDownloadKind =
  | 'sales_csv'
  | 'gst_hsn_csv'
  | 'b2b_csv'
  | 'purchase_itc_csv'
  | 'gstr1_json'
  | 'tally_xml'
  | 'backup_json';

export type CopilotActionIntent =
  | {
      kind: 'download';
      reportKind: ReportDownloadKind;
      period: 'today' | 'month';
      label: string;
    }
  | {
      kind: 'navigate';
      route: string;
      permission?: string;
      label: string;
    }
  | {
      kind: 'update_settings';
      patch: {
        shopType?: ShopType;
        monthlySalesTarget?: number | null;
        enableAutoRoundOff?: boolean;
        enableLoyaltyPoints?: boolean;
        autoDueRemindersEnabled?: boolean;
        invoicePrefix?: string;
        upiId?: string;
        maxCashierDiscountPercent?: number;
      };
      summary: string;
    }
  | {
      kind: 'create_expense';
      amount: number;
      category: ExpenseCategory;
      paymentMethod: PaymentMethod;
      description: string;
      summary: string;
    };

export function parseIndianAmount(text: string): number | null {
  const cleaned = text.toLowerCase().replace(/₹|rs\.?|inr|,/gi, ' ').trim();
  const match = cleaned.match(/(\d+(?:\.\d+)?)\s*(crore|cr|lakh|lac|lakhs|lacs|thousand|k)?\b/i);
  if (!match) return null;
  const base = Number(match[1]);
  if (!Number.isFinite(base) || base < 0) return null;
  const unit = (match[2] ?? '').toLowerCase();
  if (unit === 'crore' || unit === 'cr') return Math.round(base * 10_000_000);
  if (unit === 'lakh' || unit === 'lac' || unit === 'lakhs' || unit === 'lacs') return Math.round(base * 100_000);
  if (unit === 'thousand' || unit === 'k') return Math.round(base * 1_000);
  return Number(base.toFixed(2));
}

export function parseCopilotCommand(rawInput: string): CopilotActionIntent | null {
  const text = rawInput.trim();
  if (!text) return null;
  const lower = text.toLowerCase();

  // 1. Report / Backup Downloads
  if (/\b(download|export|get)\b/.test(lower)) {
    const period: 'today' | 'month' = /\b(today|daily)\b/.test(lower) ? 'today' : 'month';
    if (/\bbackup\b/.test(lower)) {
      return { kind: 'download', reportKind: 'backup_json', period: 'month', label: 'Full Tenant JSON Backup' };
    }
    if (/\bgstr[\s-]?1\b/.test(lower)) {
      return { kind: 'download', reportKind: 'gstr1_json', period, label: `GSTR-1 JSON (${period === 'today' ? 'Today' : 'This Month'})` };
    }
    if (/\btally\b/.test(lower)) {
      return { kind: 'download', reportKind: 'tally_xml', period, label: `Tally Prime XML (${period === 'today' ? 'Today' : 'This Month'})` };
    }
    if (/\bb2b\b|\bgstin\b/.test(lower)) {
      return { kind: 'download', reportKind: 'b2b_csv', period, label: `B2B GSTIN Invoices CSV (${period === 'today' ? 'Today' : 'This Month'})` };
    }
    if (/\bitc\b|\bpurchase\b/.test(lower)) {
      return { kind: 'download', reportKind: 'purchase_itc_csv', period, label: `Purchase ITC Register CSV (${period === 'today' ? 'Today' : 'This Month'})` };
    }
    if (/\bgst\b|\bhsn\b/.test(lower)) {
      return { kind: 'download', reportKind: 'gst_hsn_csv', period, label: `GST HSN Summary CSV (${period === 'today' ? 'Today' : 'This Month'})` };
    }
    if (/\bsales\b|\breport\b|\bcsv\b/.test(lower)) {
      return { kind: 'download', reportKind: 'sales_csv', period, label: `Sales Report CSV (${period === 'today' ? 'Today' : 'This Month'})` };
    }
  }

  // 2. Settings Updates
  if (/\b(shop\s*type|preset|workspace\s*mode|store\s*type)\b/.test(lower) && /\b(set|change|switch|make|update)\b/.test(lower)) {
    const map: Record<string, ShopType> = {
      textile: 'textile', garment: 'textile', saree: 'textile', apparel: 'textile',
      kirana: 'kirana', grocery: 'kirana', supermarket: 'kirana',
      pharmacy: 'pharmacy', medical: 'pharmacy', chemist: 'pharmacy',
      electronics: 'electronics', mobile: 'electronics',
      bakery: 'bakery', cafe: 'bakery',
      general: 'general'
    };
    for (const [kw, st] of Object.entries(map)) {
      if (lower.includes(kw)) {
        return {
          kind: 'update_settings',
          patch: { shopType: st },
          summary: `Change Shop Type preset to "${st.toUpperCase()}"`
        };
      }
    }
  }

  if (/\b(sales\s*target|monthly\s*target|monthly\s*goal)\b/.test(lower) && /\b(set|change|update|make)\b/.test(lower)) {
    const targetVal = parseIndianAmount(lower.replace(/.*(target|goal)/, ''));
    if (targetVal !== null && targetVal > 0) {
      return {
        kind: 'update_settings',
        patch: { monthlySalesTarget: targetVal },
        summary: `Set Monthly Sales Target to ₹${targetVal.toLocaleString('en-IN')}`
      };
    }
  }

  if (/\bround[\s-]?off\b/.test(lower) && /\b(enable|disable|turn\s*on|turn\s*off)\b/.test(lower)) {
    const enable = !/\b(disable|turn\s*off)\b/.test(lower);
    return {
      kind: 'update_settings',
      patch: { enableAutoRoundOff: enable },
      summary: `${enable ? 'Enable' : 'Disable'} Auto Round-Off on POS bills`
    };
  }

  if (/\bloyalty\b/.test(lower) && /\b(enable|disable|turn\s*on|turn\s*off)\b/.test(lower)) {
    const enable = !/\b(disable|turn\s*off)\b/.test(lower);
    return {
      kind: 'update_settings',
      patch: { enableLoyaltyPoints: enable },
      summary: `${enable ? 'Enable' : 'Disable'} Customer Loyalty Points`
    };
  }

  if (/\bdue\s*reminder/.test(lower) && /\b(enable|disable|turn\s*on|turn\s*off)\b/.test(lower)) {
    const enable = !/\b(disable|turn\s*off)\b/.test(lower);
    return {
      kind: 'update_settings',
      patch: { autoDueRemindersEnabled: enable },
      summary: `${enable ? 'Enable' : 'Disable'} Automatic Due Reminders`
    };
  }

  if (/\binvoice\s*prefix\b/.test(lower) && /\b(set|change|update)\b/.test(lower)) {
    const m = text.match(/\b(?:to|as)\s+([a-zA-Z0-9-]{2,10})\b/i);
    if (m) {
      const prefix = m[1].toUpperCase();
      return {
        kind: 'update_settings',
        patch: { invoicePrefix: prefix },
        summary: `Change Invoice Prefix to "${prefix}"`
      };
    }
  }

  if (/\bupi(\s*id)?\b/.test(lower) && /\b(set|change|update)\b/.test(lower)) {
    const m = text.match(/([a-zA-Z0-9._-]+@[a-zA-Z0-9._-]+)/);
    if (m) {
      return {
        kind: 'update_settings',
        patch: { upiId: m[1].toLowerCase() },
        summary: `Update Merchant UPI ID to "${m[1].toLowerCase()}"`
      };
    }
  }

  if (/\bcashier\s*discount\b/.test(lower) && /\b(set|change|update)\b/.test(lower)) {
    const m = lower.match(/(\d+(?:\.\d+)?)\s*%?/);
    if (m) {
      const pct = Math.min(100, Math.max(0, Number(m[1])));
      return {
        kind: 'update_settings',
        patch: { maxCashierDiscountPercent: pct },
        summary: `Set Max Cashier Discount Cap to ${pct}%`
      };
    }
  }

  // 3. Log Store Expense
  if (/\b(add|log|record)\s+expense\b/.test(lower) || /^expense\s+\d/.test(lower)) {
    const amt = parseIndianAmount(lower);
    if (amt && amt > 0) {
      const paymentMethod: PaymentMethod = /\bupi\b/.test(lower) ? 'UPI' : /\bcard\b/.test(lower) ? 'Card' : 'Cash';
      let category: ExpenseCategory = 'Other';
      if (/\brent\b/.test(lower)) category = 'Rent';
      else if (/\belectricity|power|water|wifi|internet|bill|utility|utilities\b/.test(lower)) category = 'Utilities';
      else if (/\bsalary|wages|staff\b/.test(lower)) category = 'Salary';
      else if (/\btransport|petrol|diesel|fuel|delivery|auto|freight\b/.test(lower)) category = 'Transport';
      else if (/\bsupplies|packing|bag|stationery|paper\b/.test(lower)) category = 'Supplies';
      else if (/\bmarketing|ads|banner|pamphlet\b/.test(lower)) category = 'Marketing';

      const forMatch = text.match(/\b(?:for|on)\s+(.+)$/i);
      const description = (forMatch?.[1]?.trim() || `${category} expense`).slice(0, 120);
      return {
        kind: 'create_expense',
        amount: amt,
        category,
        paymentMethod,
        description,
        summary: `Record ₹${amt.toLocaleString('en-IN')} (${paymentMethod} • ${category}) — "${description}"`
      };
    }
  }

  // 4. Quick Navigation
  if (/^(open|go\s+to|show|navigate\s+to)\b/.test(lower)) {
    const routes: { pattern: RegExp; route: string; permission?: string; label: string }[] = [
      { pattern: /\bpos|billing|new\s*bill\b/, route: '/app/pos', permission: 'pos.view', label: 'POS Billing' },
      { pattern: /\bproducts?|catalog|items?\b/, route: '/app/products', permission: 'products.view', label: 'Products Catalog' },
      { pattern: /\binventory|low\s*stock|stock\b/, route: '/app/inventory', permission: 'inventory.view', label: 'Inventory & Stock' },
      { pattern: /\breports?|gst\s*summary\b/, route: '/app/reports', permission: 'reports.view', label: 'Sales Reports' },
      { pattern: /\binvoices?|bills?\b/, route: '/app/invoices', permission: 'invoices.view', label: 'Invoices' },
      { pattern: /\bcustomers?|udhaar|dues\b/, route: '/app/customers', permission: 'customers.view', label: 'Customers & Dues' },
      { pattern: /\bexpenses?\b/, route: '/app/expenses', permission: 'expenses.view', label: 'Store Expenses' },
      { pattern: /\bsettings?\b/, route: '/app/settings', permission: 'settings.view', label: 'Business Settings' },
      { pattern: /\bdashboard|home\b/, route: '/app/dashboard', label: 'Business Dashboard' },
      { pattern: /\bpurchases?|suppliers?\b/, route: '/app/purchases', permission: 'purchases.view', label: 'Purchases & Suppliers' },
      { pattern: /\bbranches?|outlets?\b/, route: '/app/branches', permission: 'branches.view', label: 'Branches' }
    ];
    for (const r of routes) {
      if (r.pattern.test(lower)) {
        return { kind: 'navigate', route: r.route, permission: r.permission, label: r.label };
      }
    }
  }

  return null;
}
