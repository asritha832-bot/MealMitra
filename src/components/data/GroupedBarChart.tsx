import { Card, EmptyState } from '../ui';

export interface ChartSeries {
  key: string;
  label: string;
  color: string;
}

export interface ChartDatum {
  label: string;
  values: Record<string, number | null>;
}

/**
 * Clean, zero-dependency responsive SVG grouped bar chart.
 * Renders only real saved values and shows an empty state when no data exists.
 */
export function GroupedBarChart({
  title,
  description,
  unitLabel,
  series,
  data,
  emptyTitle = 'No saved data for this date range',
  emptyDescription = 'Add records in the active modules or widen the date filter.',
}: {
  title: string;
  description: string;
  unitLabel: string;
  series: ChartSeries[];
  data: ChartDatum[];
  emptyTitle?: string;
  emptyDescription?: string;
}) {
  const maxVal = data.reduce((acc, item) => {
    for (const s of series) {
      const v = item.values[s.key];
      if (v !== null && v !== undefined && v > acc) acc = v;
    }
    return acc;
  }, 0);

  const hasAnyValue =
    data.length > 0 &&
    data.some((d) =>
      series.some((s) => {
        const v = d.values[s.key];
        return v !== null && v !== undefined;
      })
    );

  const safeMax = maxVal > 0 ? maxVal * 1.15 : 1;
  const chartHeight = 190;
  const topPad = 14;
  const bottomPad = 42;
  const leftPad = 42;
  const groupWidth = Math.max(54, Math.min(92, Math.floor(600 / Math.max(1, data.length))));
  const svgWidth = Math.max(420, leftPad + data.length * groupWidth + 16);
  const innerHeight = chartHeight - topPad - bottomPad;
  const barWidth = Math.max(
    8,
    Math.min(22, Math.floor((groupWidth - 16) / Math.max(1, series.length)))
  );

  const yTicks = [0, 0.5, 1];

  return (
    <Card title={title} description={description}>
      {!hasAnyValue ? (
        <EmptyState compact title={emptyTitle} description={emptyDescription} />
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-4 text-xs text-slate-700">
            {series.map((s) => (
              <div key={s.key} className="flex items-center gap-1.5">
                <span
                  className="inline-block h-3 w-3 rounded-sm"
                  style={{ backgroundColor: s.color }}
                />
                <span>{s.label}</span>
              </div>
            ))}
            <span className="text-slate-500">Unit: {unitLabel}</span>
          </div>

          <div className="overflow-x-auto">
            <svg
              viewBox={`0 0 ${svgWidth} ${chartHeight}`}
              className="w-full min-w-[420px]"
              role="img"
              aria-label={title}
            >
              {/* Horizontal gridlines */}
              {yTicks.map((t) => {
                const y = topPad + innerHeight * (1 - t);
                const val = Number((safeMax * t).toFixed(maxVal < 10 ? 1 : 0));
                return (
                  <g key={t}>
                    <line
                      x1={leftPad}
                      y1={y}
                      x2={svgWidth - 8}
                      y2={y}
                      stroke="#dbe4dd"
                      strokeDasharray={t === 0 ? undefined : '3 3'}
                    />
                    <text
                      x={leftPad - 6}
                      y={y + 4}
                      textAnchor="end"
                      fontSize="10"
                      fill="#64748b"
                    >
                      {val}
                    </text>
                  </g>
                );
              })}

              {/* Bars */}
              {data.map((item, idx) => {
                const groupStart = leftPad + idx * groupWidth + 8;
                const totalBarsWidth = series.length * barWidth + (series.length - 1) * 3;
                const offsetX = groupStart + Math.max(0, (groupWidth - 16 - totalBarsWidth) / 2);

                return (
                  <g key={`${item.label}-${idx}`}>
                    {series.map((s, sIdx) => {
                      const raw = item.values[s.key];
                      if (raw === null || raw === undefined) return null;
                      const height = Math.max(raw > 0 ? 2 : 0, (raw / safeMax) * innerHeight);
                      const x = offsetX + sIdx * (barWidth + 3);
                      const y = topPad + innerHeight - height;
                      return (
                        <rect
                          key={s.key}
                          x={x}
                          y={y}
                          width={barWidth}
                          height={height}
                          rx={2}
                          fill={s.color}
                        >
                          <title>{`${item.label} — ${s.label}: ${Number(raw.toFixed(2))} ${unitLabel}`}</title>
                        </rect>
                      );
                    })}
                    <text
                      x={leftPad + idx * groupWidth + groupWidth / 2}
                      y={chartHeight - 18}
                      textAnchor="middle"
                      fontSize="10"
                      fill="#334155"
                    >
                      {item.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      )}
    </Card>
  );
}
