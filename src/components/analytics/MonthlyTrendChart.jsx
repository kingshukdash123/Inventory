import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  Cell,
} from 'recharts';
import { DarkChartTooltip } from './ChartCard';
import { formatAxisCompact } from './chartColors';

/**
 * Reusable interactive Apr -> Mar chart. Clicking a month bar drills down to that month.
 */
export default function MonthlyTrendChart({
  data = [],
  bars = [],
  lines = [],
  height = 280,
  selectedMonth = 'ALL',
  onSelectMonth = null,
  showRightAxis = false,
  rightAxisFormatter = (v) => `${v}%`,
  yAxisFormatter = formatAxisCompact,
  valueFormatter = null,
}) {
  if (!data || data.length === 0) {
    return (
      <div
        className="flex items-center justify-center text-xs text-zinc-500 border border-dashed border-zinc-800 rounded-xl"
        style={{ height }}
      >
        No data recorded for the selected period.
      </div>
    );
  }

  const handleChartClick = (state) => {
    if (!onSelectMonth || !state) return;
    const payload = state.activePayload?.[0]?.payload;
    if (payload && payload.calMonth !== undefined) {
      const next = Number(selectedMonth) === payload.calMonth ? 'ALL' : payload.calMonth;
      onSelectMonth(next);
    }
  };

  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart
          data={data}
          margin={{ top: 10, right: showRightAxis ? 14 : 12, left: 6, bottom: 2 }}
          onClick={handleChartClick}
          style={{ cursor: onSelectMonth ? 'pointer' : 'default' }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
          <XAxis
            dataKey="axisLabel"
            tick={{ fill: '#d4d4d8', fontSize: 11 }}
            axisLine={{ stroke: '#3f3f46' }}
            tickLine={false}
            padding={{ left: 10, right: 10 }}
          />
          <YAxis
            yAxisId="left"
            tick={{ fill: '#a1a1aa', fontSize: 10 }}
            axisLine={false}
            tickLine={false}
            tickFormatter={yAxisFormatter}
            width={54}
          />
          {showRightAxis && (
            <YAxis
              yAxisId="right"
              orientation="right"
              tick={{ fill: '#a1a1aa', fontSize: 10 }}
              axisLine={false}
              tickLine={false}
              tickFormatter={rightAxisFormatter}
              width={48}
            />
          )}
          <Tooltip
            content={<DarkChartTooltip valueFormatter={valueFormatter} />}
            cursor={{ fill: 'rgba(255,255,255,0.04)' }}
          />
          <Legend
            wrapperStyle={{ fontSize: '11px', paddingTop: '8px', color: '#a1a1aa' }}
            iconType="circle"
            iconSize={8}
          />

          {bars.map((bar) => (
            <Bar
              key={bar.dataKey}
              yAxisId={bar.yAxisId || 'left'}
              dataKey={bar.dataKey}
              name={bar.name}
              fill={bar.color}
              stackId={bar.stackId}
              radius={bar.radius || [4, 4, 0, 0]}
              maxBarSize={bar.maxBarSize || 28}
            >
              {selectedMonth !== 'ALL' &&
                data.map((entry, idx) => (
                  <Cell
                    key={`cell-${bar.dataKey}-${idx}`}
                    fill={bar.color}
                    fillOpacity={Number(selectedMonth) === entry.calMonth ? 1 : 0.28}
                  />
                ))}
            </Bar>
          ))}

          {lines.map((line) => (
            <Line
              key={line.dataKey}
              yAxisId={line.yAxisId || (showRightAxis ? 'right' : 'left')}
              type="monotone"
              dataKey={line.dataKey}
              name={line.name}
              stroke={line.color}
              strokeWidth={line.strokeWidth || 2.5}
              dot={{ r: 3.5, fill: line.color, stroke: '#09090b', strokeWidth: 1.5 }}
              activeDot={{ r: 5.5, fill: line.color, stroke: '#fafafa', strokeWidth: 2 }}
              connectNulls={false}
            />
          ))}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
