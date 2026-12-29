/**
 * Indian Financial Year (1 April – 31 March) & timezone-safe date utilities.
 *
 * Conventions:
 *  - Financial Year key = starting calendar year as number (e.g. 2026 => "FY 2026-27", 2026-04-01 to 2027-03-31)
 *  - Month order in FY: Apr(4), May(5), Jun(6), Jul(7), Aug(8), Sep(9), Oct(10), Nov(11), Dec(12), Jan(1), Feb(2), Mar(3)
 *  - Quarters: Q1 (Apr–Jun), Q2 (Jul–Sep), Q3 (Oct–Dec), Q4 (Jan–Mar)
 */

export const FY_MONTHS = [
  { fyIndex: 0, calMonth: 4, short: 'Apr', label: 'April', quarter: 1 },
  { fyIndex: 1, calMonth: 5, short: 'May', label: 'May', quarter: 1 },
  { fyIndex: 2, calMonth: 6, short: 'Jun', label: 'June', quarter: 1 },
  { fyIndex: 3, calMonth: 7, short: 'Jul', label: 'July', quarter: 2 },
  { fyIndex: 4, calMonth: 8, short: 'Aug', label: 'August', quarter: 2 },
  { fyIndex: 5, calMonth: 9, short: 'Sep', label: 'September', quarter: 2 },
  { fyIndex: 6, calMonth: 10, short: 'Oct', label: 'October', quarter: 3 },
  { fyIndex: 7, calMonth: 11, short: 'Nov', label: 'November', quarter: 3 },
  { fyIndex: 8, calMonth: 12, short: 'Dec', label: 'December', quarter: 3 },
  { fyIndex: 9, calMonth: 1, short: 'Jan', label: 'January', quarter: 4 },
  { fyIndex: 10, calMonth: 2, short: 'Feb', label: 'February', quarter: 4 },
  { fyIndex: 11, calMonth: 3, short: 'Mar', label: 'March', quarter: 4 },
];

export const FY_MONTH_BY_CAL = Object.fromEntries(
  FY_MONTHS.map((m) => [m.calMonth, m])
);

export const FY_QUARTERS = [
  { quarter: 1, short: 'Q1', label: 'Q1 (Apr–Jun)', months: [4, 5, 6] },
  { quarter: 2, short: 'Q2', label: 'Q2 (Jul–Sep)', months: [7, 8, 9] },
  { quarter: 3, short: 'Q3', label: 'Q3 (Oct–Dec)', months: [10, 11, 12] },
  { quarter: 4, short: 'Q4', label: 'Q4 (Jan–Mar)', months: [1, 2, 3] },
];

function pad2(n) {
  return String(n).padStart(2, '0');
}

function isValidYmd(year, month, day) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (year < 1990 || year > 2100) return false;
  if (month < 1 || month > 12) return false;
  if (day < 1 || day > 31) return false;
  return true;
}

function buildParts(year, month, day) {
  if (!isValidYmd(year, month, day)) return null;
  const d = new Date(year, month - 1, day, 12, 0, 0, 0);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) {
    return null;
  }
  return {
    year,
    month,
    day,
    iso: `${year}-${pad2(month)}-${pad2(day)}`,
    timestamp: d.getTime(),
  };
}

/**
 * Parse a date input without UTC timezone shift on YYYY-MM-DD strings.
 * Supports: "YYYY-MM-DD", ISO strings, "DD/MM/YYYY", "DD-MM-YYYY", Date, Firestore Timestamp.
 */
export function parseDateParts(input) {
  if (!input) return null;

  if (typeof input === 'object' && typeof input.toDate === 'function') {
    const dt = input.toDate();
    if (dt instanceof Date && !isNaN(dt.getTime())) {
      return buildParts(dt.getFullYear(), dt.getMonth() + 1, dt.getDate());
    }
    return null;
  }

  if (input instanceof Date) {
    if (isNaN(input.getTime())) return null;
    return buildParts(input.getFullYear(), input.getMonth() + 1, input.getDate());
  }

  if (typeof input === 'number' && Number.isFinite(input)) {
    const dt = new Date(input);
    if (isNaN(dt.getTime())) return null;
    return buildParts(dt.getFullYear(), dt.getMonth() + 1, dt.getDate());
  }

  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed) return null;

  // YYYY-MM-DD or YYYY/MM/DD prefix (avoids UTC shift)
  const ymd = trimmed.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
  if (ymd) {
    return buildParts(parseInt(ymd[1], 10), parseInt(ymd[2], 10), parseInt(ymd[3], 10));
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (dmy) {
    return buildParts(parseInt(dmy[3], 10), parseInt(dmy[2], 10), parseInt(dmy[1], 10));
  }

  // Fallback generic Date parse
  const parsed = new Date(trimmed);
  if (!isNaN(parsed.getTime())) {
    return buildParts(parsed.getFullYear(), parsed.getMonth() + 1, parsed.getDate());
  }

  return null;
}

export function formatFyLabel(fyStartYear) {
  const start = Number(fyStartYear);
  if (!Number.isFinite(start)) return 'All FY';
  const endShort = String(start + 1).slice(-2);
  return `FY ${start}-${endShort}`;
}

export function formatFyShort(fyStartYear) {
  const start = Number(fyStartYear);
  if (!Number.isFinite(start)) return 'All';
  return `${start}-${String(start + 1).slice(-2)}`;
}

export function getFyStartYearFromParts(parts) {
  if (!parts) return null;
  return parts.month >= 4 ? parts.year : parts.year - 1;
}

export function getCurrentFyStartYear(refDate = new Date()) {
  const parts = parseDateParts(refDate) || buildParts(2026, 4, 1);
  return getFyStartYearFromParts(parts);
}

/**
 * Full period metadata for a record date (with optional fallback like createdAt).
 */
export function getPeriodInfo(primaryDate, fallbackDate = null) {
  let parts = parseDateParts(primaryDate);
  let usedFallback = false;

  if (!parts && fallbackDate) {
    parts = parseDateParts(fallbackDate);
    usedFallback = Boolean(parts);
  }

  if (!parts) return null;

  const fyStartYear = getFyStartYearFromParts(parts);
  const monthMeta = FY_MONTH_BY_CAL[parts.month];

  return {
    parts,
    iso: parts.iso,
    year: parts.year,
    month: parts.month,
    day: parts.day,
    timestamp: parts.timestamp,
    usedFallback,
    fyStartYear,
    fyLabel: formatFyLabel(fyStartYear),
    fyMonthIndex: monthMeta.fyIndex,
    quarter: monthMeta.quarter,
    monthShort: monthMeta.short,
    monthLabel: monthMeta.label,
    monthKey: `${parts.year}-${pad2(parts.month)}`,
    monthYearLabel: `${monthMeta.short} ${parts.year}`,
  };
}

/**
 * Returns the 12 ordered month slots (Apr -> Mar) for a given Financial Year.
 */
export function getFyMonthSlots(fyStartYear) {
  const start = Number(fyStartYear);
  return FY_MONTHS.map((m) => {
    const calYear = m.calMonth >= 4 ? start : start + 1;
    const yy = String(calYear).slice(-2);
    return {
      ...m,
      calYear,
      monthKey: `${calYear}-${pad2(m.calMonth)}`,
      axisLabel: `${m.short} ${yy}`,
      fullLabel: `${m.label} ${calYear}`,
    };
  });
}

export function getPeriodStartIso(filter) {
  if (!filter || filter.fy === 'ALL') return null;
  const fy = Number(filter.fy);
  if (!Number.isFinite(fy)) return null;

  if (filter.month !== 'ALL' && filter.month !== undefined && filter.month !== null) {
    const m = Number(filter.month);
    const calYear = m >= 4 ? fy : fy + 1;
    return `${calYear}-${pad2(m)}-01`;
  }

  if (filter.quarter !== 'ALL' && filter.quarter !== undefined && filter.quarter !== null) {
    const q = Number(filter.quarter);
    if (q === 1) return `${fy}-04-01`;
    if (q === 2) return `${fy}-07-01`;
    if (q === 3) return `${fy}-10-01`;
    if (q === 4) return `${fy + 1}-01-01`;
  }

  return `${fy}-04-01`;
}

export function getPeriodEndIso(filter) {
  if (!filter || filter.fy === 'ALL') return null;
  const fy = Number(filter.fy);
  if (!Number.isFinite(fy)) return null;

  const lastDayOfMonth = (y, m) => new Date(y, m, 0).getDate();

  if (filter.month !== 'ALL' && filter.month !== undefined && filter.month !== null) {
    const m = Number(filter.month);
    const calYear = m >= 4 ? fy : fy + 1;
    return `${calYear}-${pad2(m)}-${pad2(lastDayOfMonth(calYear, m))}`;
  }

  if (filter.quarter !== 'ALL' && filter.quarter !== undefined && filter.quarter !== null) {
    const q = Number(filter.quarter);
    if (q === 1) return `${fy}-06-30`;
    if (q === 2) return `${fy}-09-30`;
    if (q === 3) return `${fy}-12-31`;
    if (q === 4) return `${fy + 1}-03-31`;
  }

  return `${fy + 1}-03-31`;
}

/**
 * Returns true if periodInfo falls inside the selected { fy, month, quarter } filter.
 */
export function matchesPeriod(periodInfo, filter) {
  if (!filter || filter.fy === 'ALL') return true;
  if (!periodInfo) return false;

  const targetFy = Number(filter.fy);
  if (periodInfo.fyStartYear !== targetFy) return false;

  if (filter.month !== 'ALL' && filter.month !== undefined && filter.month !== null) {
    return periodInfo.month === Number(filter.month);
  }

  if (filter.quarter !== 'ALL' && filter.quarter !== undefined && filter.quarter !== null) {
    return periodInfo.quarter === Number(filter.quarter);
  }

  return true;
}

export function isBeforePeriodStart(periodInfo, filter) {
  const startIso = getPeriodStartIso(filter);
  if (!startIso || !periodInfo) return false;
  return periodInfo.iso < startIso;
}

export function isOnOrBeforePeriodEnd(periodInfo, filter) {
  const endIso = getPeriodEndIso(filter);
  if (!endIso) return true;
  if (!periodInfo) return false;
  return periodInfo.iso <= endIso;
}

/**
 * Compute the immediately preceding comparable period filter.
 * Handles April -> March wrap across FY boundaries and Q1 -> Q4 wrap.
 */
export function getPreviousPeriodFilter(filter) {
  if (!filter || filter.fy === 'ALL') return null;
  const fy = Number(filter.fy);
  if (!Number.isFinite(fy)) return null;

  if (filter.month !== 'ALL' && filter.month !== undefined && filter.month !== null) {
    const m = Number(filter.month);
    if (m === 4) {
      return { fy: fy - 1, month: 3, quarter: 'ALL' };
    }
    if (m === 1) {
      return { fy, month: 12, quarter: 'ALL' };
    }
    return { fy, month: m - 1, quarter: 'ALL' };
  }

  if (filter.quarter !== 'ALL' && filter.quarter !== undefined && filter.quarter !== null) {
    const q = Number(filter.quarter);
    if (q === 1) {
      return { fy: fy - 1, month: 'ALL', quarter: 4 };
    }
    return { fy, month: 'ALL', quarter: q - 1 };
  }

  return { fy: fy - 1, month: 'ALL', quarter: 'ALL' };
}

/**
 * Discover all available FY start years from records, always including current FY.
 */
export function getAvailableFinancialYears(
  { collectionBills = [], sellingBills = [], payments = [] } = {},
  refDate = new Date()
) {
  const fySet = new Set([getCurrentFyStartYear(refDate)]);

  for (const b of collectionBills) {
    if (b?.isDraft) continue;
    const p = getPeriodInfo(b.invoiceDate, b.createdAt);
    if (p) fySet.add(p.fyStartYear);
  }
  for (const b of sellingBills) {
    if (b?.isDraft) continue;
    const p = getPeriodInfo(b.invoiceDate, b.createdAt);
    if (p) fySet.add(p.fyStartYear);
  }
  for (const pay of payments) {
    const p = getPeriodInfo(pay.paymentDate, pay.createdAt);
    if (p) fySet.add(p.fyStartYear);
  }

  return Array.from(fySet).sort((a, b) => b - a);
}

export function formatPeriodLabel(filter) {
  if (!filter || filter.fy === 'ALL') return 'All Financial Years';
  const fy = Number(filter.fy);
  const fyLabel = formatFyLabel(fy);

  if (filter.month !== 'ALL' && filter.month !== undefined && filter.month !== null) {
    const m = Number(filter.month);
    const meta = FY_MONTH_BY_CAL[m];
    const calYear = m >= 4 ? fy : fy + 1;
    return `${meta ? meta.label : m} ${calYear} (${fyLabel})`;
  }

  if (filter.quarter !== 'ALL' && filter.quarter !== undefined && filter.quarter !== null) {
    const qMeta = FY_QUARTERS.find((q) => q.quarter === Number(filter.quarter));
    return `${qMeta ? qMeta.label : `Q${filter.quarter}`} · ${fyLabel}`;
  }

  return `${fyLabel} (Apr ${fy} – Mar ${fy + 1})`;
}

export function getPeriodFileStamp(filter) {
  if (!filter || filter.fy === 'ALL') return 'AllFY';
  const fy = Number(filter.fy);
  const base = `FY${fy}-${String(fy + 1).slice(-2)}`;

  if (filter.month !== 'ALL' && filter.month !== undefined && filter.month !== null) {
    const m = Number(filter.month);
    const meta = FY_MONTH_BY_CAL[m];
    const calYear = m >= 4 ? fy : fy + 1;
    return `${base}_${meta ? meta.short : m}${calYear}`;
  }

  if (filter.quarter !== 'ALL' && filter.quarter !== undefined && filter.quarter !== null) {
    return `${base}_Q${filter.quarter}`;
  }

  return base;
}

export function computeDelta(current, previous) {
  const cur = Number(current) || 0;
  const prev = Number(previous) || 0;
  const diff = cur - prev;

  if (prev === 0) {
    return {
      diff,
      pct: cur === 0 ? 0 : null,
      direction: cur > 0 ? 'up' : cur < 0 ? 'down' : 'flat',
    };
  }

  const pct = (diff / Math.abs(prev)) * 100;
  return {
    diff,
    pct,
    direction: Math.abs(diff) < 0.005 ? 'flat' : diff > 0 ? 'up' : 'down',
  };
}
