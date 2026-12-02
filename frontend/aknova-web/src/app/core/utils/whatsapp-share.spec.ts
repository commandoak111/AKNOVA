import { Customer, InvoiceDetail } from '../models/api.models';
import {
  buildWhatsAppDueReminderUrl,
  buildWhatsAppInvoiceUrl,
  formatInvoiceShareText,
  normalizeWhatsAppPhone
} from './whatsapp-share';

describe('whatsapp-share utilities', () => {
  it('normalizes 10-digit Indian phone numbers with 91 country code', () => {
    expect(normalizeWhatsAppPhone('98765 43210')).toBe('919876543210');
    expect(normalizeWhatsAppPhone('+91-9876543210')).toBe('919876543210');
    expect(normalizeWhatsAppPhone('12345')).toBeNull();
  });

  it('formats invoice receipt text with itemized lines, UPI due link, and public receipt URL', () => {
    const invoice: InvoiceDetail = {
      id: 'inv-1',
      invoiceNumber: 'INV-202612-0001',
      invoiceDate: '2026-12-01T10:30:00Z',
      status: 'PartiallyPaid',
      isGstInvoice: true,
      businessName: 'Aknova Mart',
      businessAddress: 'MG Road',
      businessPhone: '9876500000',
      businessEmail: 'mart@example.com',
      taxLabel: 'GST',
      invoiceFooterNote: 'Thanks!',
      customerName: 'Ramesh',
      customerPhone: '9988776655',
      subtotal: 200,
      discountAmount: 10,
      taxAmount: 9.5,
      grandTotal: 199.5,
      paidAmount: 100,
      dueAmount: 99.5,
      businessUpiId: 'aknova@okicici',
      publicToken: 'tok123abc',
      items: [
        {
          id: 'it-1',
          productId: 'p-1',
          productName: 'Atta 5kg',
          quantity: 1,
          unitPrice: 200,
          discountAmount: 10,
          taxRate: 5,
          taxAmount: 9.5,
          lineTotal: 199.5
        }
      ],
      payments: [
        { id: 'pay-1', paymentMethod: 'Cash', amount: 100, paidAt: '2026-12-01T10:30:00Z' }
      ]
    };

    const text = formatInvoiceShareText(invoice);
    expect(text).toContain('*Aknova Mart*');
    expect(text).toContain('Atta 5kg');
    expect(text).toContain('Balance Due');
    expect(text).toContain('upi://pay?');
    expect(text).toContain('/receipt/tok123abc');

    const url = buildWhatsAppInvoiceUrl(invoice);
    expect(url.startsWith('https://wa.me/919988776655?text=')).toBeTrue();
  });

  it('builds customer due reminder link', () => {
    const cust: Customer = {
      id: 'c1',
      name: 'Anita',
      phone: '9123456789',
      isActive: true,
      invoiceCount: 2,
      totalSpent: 1200,
      pendingDue: 450
    };
    const url = buildWhatsAppDueReminderUrl(cust, 'Aknova Mart', 'aknova@upi');
    expect(url).toContain('https://wa.me/919123456789?text=');
    expect(decodeURIComponent(url)).toContain('450');
    expect(decodeURIComponent(url)).toContain('aknova@upi');
  });
});
