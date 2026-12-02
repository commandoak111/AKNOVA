import { Customer, InvoiceDetail } from '../models/api.models';
import { buildUpiPaymentUri } from '../../shared/components/upi-qr/upi-qr.component';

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
    const retNote = (item.returnedQuantity ?? 0) > 0 ? ` (Returned ${item.returnedQuantity})` : '';
    lines.push(`• ${item.productName} × ${item.quantity}${retNote} = ${formatInr(item.lineTotal)}`);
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
  if ((invoice.returnedAmount ?? 0) > 0) {
    lines.push(`Returned: -${formatInr(invoice.returnedAmount!)}`);
    lines.push(`*Net Total: ${formatInr(Math.max(0, invoice.grandTotal - invoice.returnedAmount!))}*`);
  }

  if (invoice.payments.length > 0) {
    const paySummary = invoice.payments.map((p) => `${p.paymentMethod} (${formatInr(p.amount)})`).join(', ');
    lines.push(`Paid via: ${paySummary}`);
  }

  if (invoice.dueAmount > 0) {
    lines.push(`*Balance Due: ${formatInr(invoice.dueAmount)}*`);
    if (invoice.businessUpiId) {
      const upiLink = buildUpiPaymentUri(invoice.businessUpiId, invoice.businessName, invoice.dueAmount, `Invoice ${invoice.invoiceNumber}`);
      lines.push(`Pay UPI (${invoice.businessUpiId}): ${upiLink}`);
    }
  }

  if (invoice.publicToken && typeof window !== 'undefined') {
    lines.push(`View Digital Bill: ${window.location.origin}/receipt/${invoice.publicToken}`);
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

export function buildWhatsAppDueReminderUrl(customer: Customer, businessName: string, upiId?: string | null): string {
  const upiBlock = upiId?.trim()
    ? `\n\nUPI ID: *${upiId.trim()}*\nPay now: ${buildUpiPaymentUri(upiId, businessName, customer.pendingDue, `Credit settlement - ${customer.name}`)}`
    : '';
  const msg =
    `Hi ${customer.name},\n\n` +
    `Friendly reminder from *${businessName}*: your pending credit balance is *${formatInr(customer.pendingDue)}*.` +
    upiBlock +
    `\n\nPlease share confirmation once paid or visit the store. Thank you!`;
  const text = encodeURIComponent(msg);
  const phone = normalizeWhatsAppPhone(customer.phone);
  return phone ? `https://wa.me/${phone}?text=${text}` : `https://wa.me/?text=${text}`;
}

