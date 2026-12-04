import { encodeEscPosReceipt } from './escpos-printer';
import { InvoiceDetail } from '../models/api.models';

describe('escpos-printer', () => {
  it('encodes 80mm ESC/POS bytes including init, items, grand total, cut, and optional drawer kick', () => {
    const inv: InvoiceDetail = {
      id: 'inv-1',
      invoiceNumber: 'INV-2026-0001',
      invoiceDate: '2026-12-04T10:00:00Z',
      status: 'Paid',
      isGstInvoice: true,
      businessName: 'AKNOVA Mart',
      businessAddress: '123 MG Road',
      businessPhone: '9876543210',
      businessEmail: 'shop@aknova.in',
      businessGstin: '29ABCDE1234F1Z5',
      taxLabel: 'GST',
      invoiceFooterNote: 'Visit again!',
      customerName: 'Asha',
      subtotal: 150.6,
      discountAmount: 10,
      couponCode: 'FEST10',
      couponDiscountAmount: 10,
      taxAmount: 18,
      roundOffAmount: 0.4,
      grandTotal: 159,
      paidAmount: 159,
      dueAmount: 0,
      items: [
        {
          id: 'i-1',
          productId: 'p-1',
          productName: 'Basmati Rice 1KG',
          quantity: 1,
          unitPrice: 100,
          discountAmount: 0,
          taxRate: 18,
          taxAmount: 18,
          lineTotal: 118
        },
        {
          id: 'i-2',
          productId: null,
          productName: 'Home Delivery',
          quantity: 1,
          unitPrice: 50.6,
          discountAmount: 0,
          taxRate: 0,
          taxAmount: 0,
          lineTotal: 50.6
        }
      ],
      payments: [{ id: 'pay-1', paymentMethod: 'Cash', amount: 159, paidAt: '2026-12-04T10:00:00Z' }]
    };

    const bytes = encodeEscPosReceipt(inv, true);
    expect(bytes[0]).toBe(0x1b);
    expect(bytes[1]).toBe(0x40);
    // Contains RJ11 drawer kick command ESC p (0x1b, 0x70)
    expect(bytes[2]).toBe(0x1b);
    expect(bytes[3]).toBe(0x70);
    const decoded = new TextDecoder().decode(bytes);
    expect(decoded).toContain('AKNOVA Mart');
    expect(decoded).toContain('INV-2026-0001');
    expect(decoded).toContain('Basmati Rice 1KG');
    expect(decoded).toContain('Home Delivery');
    expect(decoded).toContain('Coupon (FEST10):');
    expect(decoded).toContain('Round Off:');
    expect(decoded).toContain('GRAND TOTAL:');
  });
});
