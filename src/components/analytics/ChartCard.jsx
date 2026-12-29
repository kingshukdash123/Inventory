import { ArrowUpRight, ArrowDownRight, Minus, AlertTriangle } from 'lucide-react';
import { formatCurrency } from '../../utils/calculations';

export function ChartCard({ title, subtitle, action, children, className = '' }) {
  return (
    <div
      className={`bg-zinc-900/60 border border-zinc-800/80 rounded-2xl p-4 sm:p-5 flex flex-col ${className}`}
    >
      {(title || subtitle || action) && (
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 mb-4">
          <div className="min-w-0">
            {title && (
              <h3 className="text-sm font-bold text-zinc-100 tracking-tight truncate">
                {title}
              </h3>
            )}
            {subtitle && (
              <p className="text-[11px] text-zinc-400 mt-0.5 leading-snug">
                {subtitle}
              </p>
            )}
          </div>
          {action && <div className="shrink-0 flex items-center gap-2">{action}</div>}
        </div>
      )}
      <div className="flex-1 min-h-0">{children}</div>
    </div>
  );
}

export function KpiDeltaBadge({ delta, invert = false, prefix = '' }) {
  if (!delta) return null;
  const { direction, pct } = delta;

  if (direction === 'flat') {
    return (
      <span className="inline-flex items-center gap-0.5 text-[10px] font-mono font-semibold text-zinc-400 bg-zinc-800/80 border border-zinc-700/60 px-1.5 py-0.5 rounded-md">
        <Minus className="h-2.5 w-2.5" />
        0%
      </span>
    );
  }

  const isGood = invert ? direction === 'down' : direction === 'up';
  const colorClass = isGood
    ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20'
    : 'text-rose-400 bg-rose-500/10 border-rose-500/20';

  const Icon = direction === 'up' ? ArrowUpRight : ArrowDownRight;
  const text = pct === null ? 'New' : `${pct > 0 ? '+' : ''}${pct.toFixed(1)}%`;

  return (
    <span
      className={`inline-flex items-center gap-0.5 text-[10px] font-mono font-semibold border px-1.5 py-0.5 rounded-md ${colorClass}`}
      title="Change vs previous period"
    >
      <Icon className="h-2.5 w-2.5" />
      {prefix}
      {text}
    </span>
  );
}

export function KpiCard({
  label,
  value,
  sublabel,
  icon: Icon,
  delta,
  invertDelta = false,
  valueClassName = 'text-zinc-100',
  badge,
  loading = false,
  onClick,
}) {
  return (
    <div
      onClick={onClick}
      className={`bg-zinc-900/80 border border-zinc-800/90 rounded-xl p-4 flex flex-col justify-between transition-colors ${
        onClick ? 'cursor-pointer hover:border-zinc-700 hover:bg-zinc-900' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-[11px] font-semibold text-zinc-400 uppercase tracking-wider leading-tight">
          {label}
        </span>
        {Icon && (
          <div className="p-1.5 rounded-lg bg-zinc-800/80 border border-zinc-700/60 text-zinc-300 shrink-0">
            <Icon className="h-3.5 w-3.5" />
          </div>
        )}
      </div>

      <div className="mt-2.5">
        {loading ? (
          <div className="h-7 w-24 bg-zinc-800 rounded animate-pulse" />
        ) : (
          <div className="flex flex-wrap items-baseline gap-2">
            <span className={`text-xl font-bold font-mono tracking-tight ${valueClassName}`}>
              {value}
            </span>
            {badge}
          </div>
        )}
      </div>

      {(sublabel || delta) && (
        <div className="mt-1.5 flex items-center justify-between gap-2 flex-wrap">
          {sublabel && (
            <span className="text-[11px] text-zinc-500 leading-tight truncate">
              {sublabel}
            </span>
          )}
          {delta && <KpiDeltaBadge delta={delta} invert={invertDelta} />}
        </div>
      )}
    </div>
  );
}

export function DarkChartTooltip({ active, payload, label, valueFormatter, labelPrefix = '' }) {
  if (!active || !payload || payload.length === 0) return null;

  return (
    <div className="bg-zinc-950/95 border border-zinc-700/80 rounded-xl px-3.5 py-2.5 shadow-2xl backdrop-blur-sm min-w-[170px]">
      <div className="text-[11px] font-bold text-zinc-200 mb-1.5 border-b border-zinc-800 pb-1">
        {labelPrefix}
        {label}
      </div>
      <div className="space-y-1">
        {payload.map((entry, idx) => {
          const val = entry.value;
          let formatted;
          if (typeof valueFormatter === 'function') {
            formatted = valueFormatter(val, entry);
          } else if (entry.dataKey?.toLowerCase().includes('pct') || entry.dataKey?.toLowerCase().includes('margin')) {
            formatted = val === null || val === undefined ? '—' : `${Number(val).toFixed(1)}%`;
          } else if (
            entry.dataKey?.toLowerCase().includes('deal') ||
            entry.dataKey?.toLowerCase().includes('unit') ||
            entry.dataKey?.toLowerCase().includes('qty') ||
            entry.dataKey?.toLowerCase().includes('count')
          ) {
            formatted = Number(val || 0).toLocaleString('en-IN');
          } else {
            formatted = formatCurrency(val || 0);
          }

          return (
            <div key={`${entry.dataKey}-${idx}`} className="flex items-center justify-between gap-4 text-[11px]">
              <span className="flex items-center gap-1.5 text-zinc-400">
                <span
                  className="h-2 w-2 rounded-full shrink-0"
                  style={{ backgroundColor: entry.color || entry.fill || '#a1a1aa' }}
                />
                <span className="truncate max-w-[120px]">{entry.name || entry.dataKey}</span>
              </span>
              <span className="font-mono font-semibold text-zinc-100">{formatted}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function DataHealthBanner({ draftCounts, undatedCounts, missingTaxIdCount = 0 }) {
  const draftsTotal = (draftCounts?.collection || 0) + (draftCounts?.selling || 0);
  const undatedTotal =
    (undatedCounts?.collection || 0) +
    (undatedCounts?.selling || 0) +
    (undatedCounts?.payments || 0);

  if (draftsTotal === 0 && undatedTotal === 0 && missingTaxIdCount === 0) {
    return null;
  }

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-3.5 py-2 rounded-xl bg-zinc-900/60 border border-zinc-800/80 text-[11px] text-zinc-400">
      <AlertTriangle className="h-3.5 w-3.5 text-amber-400 shrink-0" />
      {draftsTotal > 0 && (
        <span>
          Excludes <strong className="text-zinc-200 font-mono">{draftsTotal}</strong> draft{' '}
          {draftsTotal === 1 ? 'bill' : 'bills'} ({draftCounts.collection} purchase, {draftCounts.selling} sale)
        </span>
      )}
      {undatedTotal > 0 && (
        <span className="text-amber-300">
          <strong className="font-mono">{undatedTotal}</strong> undated records (visible only in All FY)
        </span>
      )}
      {missingTaxIdCount > 0 && (
        <span className="text-rose-300">
          <strong className="font-mono">{missingTaxIdCount}</strong> invoices missing Doctor Tax ID
        </span>
      )}
    </div>
  );
}

export function CostSourceBadge({ source }) {
  switch (source) {
    case 'SNAPSHOT':
      return (
        <span className="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
          Snapshot
        </span>
      );
    case 'EXACT_BATCH':
      return (
        <span className="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
          Exact Batch
        </span>
      );
    case 'MED_AVG':
    case 'MIXED':
      return (
        <span className="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/20">
          {source === 'MIXED' ? 'Mixed' : 'Med Avg'}
        </span>
      );
    case 'PARTIAL':
      return (
        <span className="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-orange-500/10 text-orange-400 border border-orange-500/20">
          Partial
        </span>
      );
    default:
      return (
        <span className="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-rose-500/10 text-rose-400 border border-rose-500/20">
          Unmatched
        </span>
      );
  }
}
