import { InvoiceDetail } from '../models/api.models';

interface SerialPortLike {
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  writable?: WritableStream<Uint8Array> | null;
  readable?: ReadableStream<Uint8Array> | null;
}

interface NavigatorSerial extends Navigator {
  serial?: {
    requestPort(): Promise<SerialPortLike>;
    getPorts(): Promise<SerialPortLike[]>;
  };
}

let cachedPrinterPort: SerialPortLike | null = null;

export function isWebSerialSupported(): boolean {
  return typeof navigator !== 'undefined' && 'serial' in navigator;
}

function asciiBytes(text: string): number[] {
  const bytes: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    bytes.push(code <= 0x7f ? code : 0x3f);
  }
  return bytes;
}

function padRow(left: string, right: string, width = 42): string {
  const cleanL = left.slice(0, Math.max(4, width - right.length - 1));
  const gap = Math.max(1, width - cleanL.length - right.length);
  return `${cleanL}${' '.repeat(gap)}${right}\n`;
}

/**
 * Encodes an 80mm (42-column) ESC/POS binary byte buffer for thermal receipt printers.
 */
export function encodeEscPosReceipt(invoice: InvoiceDetail, openDrawer = false): Uint8Array {
  const buf: number[] = [];
  const push = (...vals: number[]) => buf.push(...vals);
  const text = (s: string) => buf.push(...asciiBytes(s));

  // Initialize printer
  push(0x1b, 0x40);
  if (openDrawer) {
    // RJ11 Drawer Kick: ESC p m t1 t2
    push(0x1b, 0x70, 0x00, 0x19, 0xfa);
  }

  // Centered Store Header
  push(0x1b, 0x61, 0x01); // align center
  push(0x1b, 0x45, 0x01); // bold on
  push(0x1d, 0x21, 0x11); // double width & height
  text(`${invoice.businessName.slice(0, 21)}\n`);
  push(0x1d, 0x21, 0x00); // normal size
  push(0x1b, 0x45, 0x00); // bold off
  if (invoice.branchName) text(`Branch: ${invoice.branchName}\n`);
  if (invoice.businessAddress) text(`${invoice.businessAddress.slice(0, 42)}\n`);
  text(`Ph: ${invoice.businessPhone}\n`);
  if (invoice.isGstInvoice && invoice.businessGstin) text(`GSTIN: ${invoice.businessGstin}\n`);
  text('------------------------------------------\n');

  // Invoice Metadata (Left Align)
  push(0x1b, 0x61, 0x00);
  text(padRow(`Bill: ${invoice.invoiceNumber}`, invoice.status));
  text(`Date: ${new Date(invoice.invoiceDate).toLocaleString('en-IN')}\n`);
  text(`Cust: ${invoice.customerName}${invoice.customerPhone ? ' (' + invoice.customerPhone + ')' : ''}\n`);
  text('------------------------------------------\n');
  text(padRow('Item                 Qty   Rate', 'Amount'));
  text('------------------------------------------\n');

  for (const item of invoice.items) {
    text(`${item.productName.slice(0, 42)}\n`);
    const leftDetail = `  ${item.quantity} x ${item.unitPrice.toFixed(2)}${item.taxRate > 0 ? ' @' + item.taxRate + '%' : ''}`;
    text(padRow(leftDetail, `Rs.${item.lineTotal.toFixed(2)}`));
  }

  text('------------------------------------------\n');
  text(padRow('Subtotal:', `Rs.${invoice.subtotal.toFixed(2)}`));
  if (invoice.discountAmount > 0) {
    text(padRow('Discount:', `-Rs.${invoice.discountAmount.toFixed(2)}`));
  }
  if ((invoice.couponDiscountAmount ?? 0) > 0) {
    text(padRow(`Coupon (${invoice.couponCode || 'PROMO'}):`, `-Rs.${(invoice.couponDiscountAmount ?? 0).toFixed(2)}`));
  }
  if (invoice.taxAmount > 0) {
    text(padRow(`${invoice.taxLabel}:`, `Rs.${invoice.taxAmount.toFixed(2)}`));
  }
  if ((invoice.roundOffAmount ?? 0) !== 0) {
    const r = invoice.roundOffAmount ?? 0;
    const sign = r > 0 ? '+' : '-';
    text(padRow('Round Off:', `${sign}Rs.${Math.abs(r).toFixed(2)}`));
  }
  push(0x1b, 0x45, 0x01);
  push(0x1d, 0x21, 0x01);
  text(padRow('GRAND TOTAL:', `Rs.${invoice.grandTotal.toFixed(2)}`));
  push(0x1d, 0x21, 0x00);
  push(0x1b, 0x45, 0x00);

  if (invoice.payments.length > 0) {
    text(padRow(`Paid (${invoice.payments.map((p) => p.paymentMethod).join('+')})`, `Rs.${invoice.paidAmount.toFixed(2)}`));
  }
  if (invoice.dueAmount > 0) {
    text(padRow('Balance Due:', `Rs.${invoice.dueAmount.toFixed(2)}`));
  }
  if (invoice.irn) {
    text(`IRN: ${invoice.irn.slice(0, 36)}\n`);
  }

  push(0x1b, 0x61, 0x01);
  text('------------------------------------------\n');
  text(`${(invoice.invoiceFooterNote || 'Thank you for visiting!').slice(0, 42)}\n`);
  text('Powered by AKNOVA POS\n\n\n\n');

  // Partial paper cut: GS V 66 3
  push(0x1d, 0x56, 0x42, 0x03);
  return new Uint8Array(buf);
}

async function resolveSerialPort(): Promise<SerialPortLike> {
  const nav = navigator as NavigatorSerial;
  if (!nav.serial) {
    throw new Error('WebSerial is not supported in this browser. Use Chrome or Edge over HTTPS/localhost.');
  }
  if (cachedPrinterPort) return cachedPrinterPort;
  const existing = await nav.serial.getPorts();
  const port = existing[0] ?? (await nav.serial.requestPort());
  cachedPrinterPort = port;
  return port;
}

async function writeToSerialPort(bytes: Uint8Array, baudRate = 9600): Promise<void> {
  const port = await resolveSerialPort();
  try {
    await port.open({ baudRate });
  } catch (err) {
    // Retry freshly with requestPort if previously cached port was disconnected
    cachedPrinterPort = null;
    throw err;
  }
  try {
    if (!port.writable) throw new Error('Serial port is not writable.');
    const writer = port.writable.getWriter();
    await writer.write(bytes);
    writer.releaseLock();
  } finally {
    await port.close().catch(() => undefined);
  }
}

export async function printEscPosReceipt(invoice: InvoiceDetail, openDrawer = false): Promise<void> {
  const payload = encodeEscPosReceipt(invoice, openDrawer);
  await writeToSerialPort(payload);
}

export async function kickCashDrawerEscPos(): Promise<void> {
  // ESC @ + ESC p 0 25 250 (Pin 2 pulse for 50ms)
  await writeToSerialPort(new Uint8Array([0x1b, 0x40, 0x1b, 0x70, 0x00, 0x19, 0xfa]));
}

export async function readWeightFromSerialScale(): Promise<number> {
  const nav = navigator as NavigatorSerial;
  if (!nav.serial) {
    throw new Error('WebSerial is not supported in this browser. Use Chrome or Edge.');
  }
  const port = await nav.serial.requestPort();
  await port.open({ baudRate: 9600 });
  const decoder = new TextDecoder();
  let collected = '';
  const reader = port.readable?.getReader();
  try {
    if (!reader) throw new Error('Scale serial stream is not readable.');
    const timeoutAt = Date.now() + 2500;
    while (Date.now() < timeoutAt && collected.length < 120) {
      const result = await Promise.race([
        reader.read(),
        new Promise<{ value?: Uint8Array; done: boolean }>((resolve) =>
          setTimeout(() => resolve({ done: true }), 800)
        )
      ]);
      if (result.value) {
        collected += decoder.decode(result.value);
        const match = collected.match(/([0-9]+(?:\.[0-9]{1,3})?)/);
        if (match && Number(match[1]) > 0) {
          return Number(Number(match[1]).toFixed(3));
        }
      }
      if (result.done) break;
    }
    const finalMatch = collected.match(/([0-9]+(?:\.[0-9]{1,3})?)/);
    if (!finalMatch) throw new Error('No stable weight reading detected from scale.');
    return Number(Number(finalMatch[1]).toFixed(3));
  } finally {
    await reader?.cancel().catch(() => undefined);
    reader?.releaseLock();
    await port.close().catch(() => undefined);
  }
}
