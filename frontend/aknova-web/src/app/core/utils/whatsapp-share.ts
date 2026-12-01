import { InvoiceDetail } from '../models/api.models';

function formatInr(amount: number): string {
  return `₹${amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatInvoiceShareText(invoice: InvoiceDetail): string {
  const dateStr = new Date(invoice.invoiceDate).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });

  const lines: string[] = [
    `*${invoice.businessName}*`,
    `Invoice: *${invoice.invoiceNumber}* (${invoice.status})`,
    `Date: ${dateStr}`,
    `Customer: ${invoice.customerName}`,
    '------------------------------'
  ];

  for (const item of invoice.items) {
    lines.push(`• ${item.productName} × ${item.quantity} = ${formatInr(item.lineTotal)}`);
  }

  lines.push('------------------------------');
  lines.push(`Subtotal: ${formatInr(invoice.subtotal)}`);
  if (invoice.discountAmount > 0) {
    lines.push(`Discount: -${formatInr(invoice.discountAmount)}`);
  }
  if (invoice.taxAmount > 0) {
    lines.push(`${invoice.taxLabel || 'Tax'}: ${formatInr(invoice.taxAmount)}`);
  }
  lines.push(`*Grand Total: ${formatInr(invoice.grandTotal)}*`);

  if (invoice.payments.length > 0) {
    const paySummary = invoice.payments.map((p) => `${p.paymentMethod} (${formatInr(p.amount)})`).join(', ');
    lines.push(`Paid via: ${paySummary}`);
  }

  if (invoice.invoiceFooterNote) {
    lines.push('');
    lines.push(invoice.invoiceFooterNote);
  }

  return lines.join('\n');
}

export function normalizeWhatsAppPhone(rawPhone?: string | null): string | null {
  if (!rawPhone) return null;
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  if (digits.length >= 11 && digits.length <= 15) return digits;
  return null;
}

export function buildWhatsAppInvoiceUrl(invoice: InvoiceDetail): string {
  const text = encodeURIComponent(formatInvoiceShareText(invoice));
  const phone = normalizeWhatsAppPhone(invoice.customerPhone);
  return phone ? `https://wa.me/${phone}?text=${text}` : `https://wa.me/?text=${text}`;
}

