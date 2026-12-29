/**
 * Centralized high-contrast, colorblind-friendly palette for dark zinc UI (#09090b).
 * Every adjacent series uses a clearly distinct hue family (orange, blue, emerald, purple, rose, gold, cyan, indigo).
 */

export const CHART_COLORS = {
  // Primary financial metrics
  purchases: '#f97316',   // Vivid Orange
  sales: '#3b82f6',       // Royal Blue
  collected: '#a855f7',   // Vivid Purple
  profit: '#10b981',      // Emerald Green
  cogs: '#f43f5e',        // Coral Rose Red
  marginPct: '#facc15',   // Bright Gold Yellow

  // Stock flow (maximally separated)
  inward: '#10b981',      // Emerald Green
  outward: '#f97316',     // Vivid Orange

  // GST & Tax
  taxableBase: '#6366f1', // Indigo
  inputGst: '#06b6d4',    // Bright Cyan
  outputGst: '#f97316',   // Vivid Orange
  netGst: '#facc15',      // Bright Gold Yellow

  // Deals / Counts overlay
  deals: '#facc15',       // Bright Gold Yellow
};

export const EXPIRY_COLORS = {
  expired: '#ef4444', // Bright Red
  m0_3: '#f97316',    // Vivid Orange
  m3_6: '#eab308',    // Bright Yellow-Amber
  m6_12: '#3b82f6',   // Royal Blue
  gt12: '#10b981',    // Emerald Green
  unknown: '#64748b', // Slate
};

export const PAYMENT_MODE_COLORS = [
  '#10b981', // Emerald
  '#3b82f6', // Blue
  '#f97316', // Orange
  '#a855f7', // Purple
  '#eab308', // Yellow
  '#ec4899', // Pink
];

export function formatAxisCompact(value) {
  const n = Number(value) || 0;
  const abs = Math.abs(n);
  if (abs >= 10000000) return `${(n / 10000000).toFixed(1)}Cr`;
  if (abs >= 100000) return `${(n / 100000).toFixed(1)}L`;
  if (abs >= 1000) return `${(n / 1000).toFixed(abs >= 10000 ? 0 : 1)}k`;
  return String(Math.round(n));
}
