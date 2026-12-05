export const SEMANTIC_COLORS = {
  positive: '#059669',
  positiveLight: '#10b981',
  negative: '#dc2626',
  negativeLight: '#ef4444',
  warning: '#d97706',
  warningLight: '#f59e0b',
  primary: '#4f46e5',
  primaryLight: '#6366f1',
  info: '#0284c7',
  infoLight: '#0ea5e9',
  violet: '#7c3aed',
  neutral: '#64748b'
} as const;

/**
 * Harmonious categorical palette for neutral groupings (categories, plans, channels).
 * Intentionally avoids red (#dc2626) so red remains reserved for losses, deficits, and alerts.
 */
export const CHART_PALETTE = [
  '#4f46e5', // Indigo
  '#0284c7', // Sky Blue
  '#0d9488', // Teal
  '#7c3aed', // Violet
  '#2563eb', // Blue
  '#059669', // Emerald
  '#d97706', // Amber
  '#0891b2'  // Cyan
] as const;

export function pickChartColor(index: number, customColor?: string): string {
  if (customColor) return customColor;
  return CHART_PALETTE[Math.abs(index) % CHART_PALETTE.length];
}

export function getPaymentMethodColor(method: string, index = 0): string {
  const key = method.trim().toLowerCase();
  if (key.includes('upi')) return '#4f46e5';
  if (key.includes('cash')) return '#059669';
  if (key.includes('card')) return '#0284c7';
  if (key.includes('credit') || key.includes('due')) return '#d97706';
  if (key.includes('bank') || key.includes('neft')) return '#7c3aed';
  return pickChartColor(index);
}

/** Semantic colors for resource/quota utilization (higher = tighter capacity). */
export function getQuotaColors(pct: number): { color: string; accent: string } {
  if (pct >= 90) return { color: SEMANTIC_COLORS.negative, accent: SEMANTIC_COLORS.negativeLight };
  if (pct >= 70) return { color: SEMANTIC_COLORS.warning, accent: SEMANTIC_COLORS.warningLight };
  return { color: SEMANTIC_COLORS.positive, accent: SEMANTIC_COLORS.positiveLight };
}

/** Semantic colors for revenue/target goal progress (higher = better). */
export function getGoalColors(pct: number): { color: string; accent: string } {
  if (pct >= 100) return { color: SEMANTIC_COLORS.positive, accent: SEMANTIC_COLORS.positiveLight };
  if (pct >= 50) return { color: SEMANTIC_COLORS.primary, accent: SEMANTIC_COLORS.infoLight };
  return { color: SEMANTIC_COLORS.warning, accent: SEMANTIC_COLORS.warningLight };
}

export function formatChartValue(value: number, isCurrency: boolean): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  const prefix = isCurrency ? '₹' : '';

  if (abs >= 10_000_000) {
    return `${sign}${prefix}${(abs / 10_000_000).toFixed(2)}Cr`;
  }
  if (abs >= 100_000) {
    return `${sign}${prefix}${(abs / 100_000).toFixed(2)}L`;
  }
  if (abs >= 1_000) {
    return `${sign}${prefix}${(abs / 1_000).toFixed(1)}k`;
  }
  return `${sign}${prefix}${Math.round(abs).toLocaleString('en-IN')}`;
}

export function formatFullChartValue(value: number, isCurrency: boolean): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (isCurrency) {
    return `${sign}₹${abs.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
  }
  return `${sign}${abs.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}
