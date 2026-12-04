/**
 * Formats a Date as YYYY-MM-DD in the browser's local timezone (avoids UTC off-by-one shifts).
 */
export function toLocalDateInputValue(date: Date = new Date()): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}
