export function buildUpiPaymentUri(
  upiId: string,
  payeeName: string,
  amount?: number,
  note?: string
): string {
  const params = new URLSearchParams({
    pa: upiId.trim(),
    pn: payeeName.trim() || 'Store',
    cu: 'INR'
  });
  if (amount && amount > 0) {
    params.set('am', amount.toFixed(2));
  }
  if (note?.trim()) {
    params.set('tn', note.trim().slice(0, 60));
  }
  return `upi://pay?${params.toString()}`;
}
