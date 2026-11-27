import { useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * Small dependency-free SVG charts for percentages (0-100): a score line and a column chart.
 * Each has a hover/focus tooltip per mark and a table view, so no value depends on hovering.
 */

export interface ChartPoint {
  label: string;
  value: number;
  /** Extra tooltip line, e.g. the exam title. */
  detail?: string;
}

const HEIGHT = 280;
const MARGIN = { top: 16, right: 16, bottom: 32, left: 40 };
const TICKS = [0, 25, 50, 75, 100];
const GRID = '#e2e8f0'; // slate-200: one step off the white surface
const AXIS_TEXT = '#64748b'; // slate-500
const SURFACE = '#ffffff';

/** Width of the chart's container, kept up to date on resize. */
function useWidth(fallback = 640) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(fallback);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    setWidth(element.clientWidth || fallback);
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width || fallback));
    observer.observe(element);
    return () => observer.disconnect();
  }, [fallback]);
  return { ref, width };
}

const yOf = (value: number, max = 100) => MARGIN.top + (1 - Math.max(0, Math.min(max, value)) / max) * (HEIGHT - MARGIN.top - MARGIN.bottom);

function Frame({ width, children, max = 100, unit = '%' }: { width: number; children: ReactNode; max?: number; unit?: string }) {
  const ticks = unit === '%' ? TICKS : TICKS.map((tick) => tick * max / 100);
  return (
    <>
      {ticks.map((tick) => (
        <g key={tick}>
          <line x1={MARGIN.left} x2={width - MARGIN.right} y1={yOf(tick, max)} y2={yOf(tick, max)} stroke={GRID} strokeWidth={1} strokeDasharray={unit === '' ? '3 4' : undefined} />
          <text x={MARGIN.left - 8} y={yOf(tick, max)} dy="0.32em" textAnchor="end" fontSize={11} fill={AXIS_TEXT}>
            {tick}{unit}
          </text>
        </g>
      ))}
      {children}
    </>
  );
}

function Tooltip({ x, y, point, width, unit = '%' }: { x: number; y: number; point: ChartPoint; width: number; unit?: string }) {
  const maxWidth = Math.min(160, Math.max(0, width - 16));
  const inset = 8 + maxWidth / 2;
  const left = Math.min(Math.max(x, inset), width - inset);
  return (
    <div
      role="status"
      className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-xl bg-slate-900 px-3 py-2 text-center shadow-xl"
      style={{ left, top: y - 12, maxWidth }}
    >
      <div className="text-sm font-black text-white">{point.value}{unit}</div>
      <div className="break-words text-[11px] font-semibold text-slate-300">{point.detail ? `${point.label} · ${point.detail}` : point.label}</div>
    </div>
  );
}

function TableView({ caption, points, valueLabel, unit = '%' }: { caption: string; points: ChartPoint[]; valueLabel: string; unit?: string }) {
  return (
    <details className="mt-4 text-sm">
      <summary className="cursor-pointer text-[10px] font-black uppercase tracking-widest text-slate-500 hover:text-slate-900">Show as table</summary>
      <table className="mt-3 w-full table-fixed text-left">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="text-[10px] font-black uppercase tracking-widest text-slate-400">
            <th className="py-2 pr-4">Item</th>
            <th className="w-20 py-2 text-right">{valueLabel}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {points.map((point, index) => (
            <tr key={`${point.label}-${index}`}>
              <td className="break-words py-2 pr-4 text-slate-700">{point.detail ? `${point.label} · ${point.detail}` : point.label}</td>
              <td className="py-2 text-right font-bold text-slate-900">{point.value}{unit}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

/** Scores over time, with an optional benchmark or reference line. */
export function ScoreLineChart({ points, passMark, average, color, title, unit = '%' }: { points: ChartPoint[]; passMark?: number; average?: number; color: string; title: string; unit?: '%' | '' }) {
  const { ref, width } = useWidth();
  const [active, setActive] = useState<number | null>(null);
  const inner = width - MARGIN.left - MARGIN.right;
  const xOf = (index: number) => MARGIN.left + (points.length === 1 ? inner / 2 : (index / (points.length - 1)) * inner);
  const peak = Math.max(1, ...points.map((point) => point.value));
  const max = unit === '%' ? 100 : Math.ceil(peak / 4) * 4;
  const plotY = (value: number) => yOf(value, max);
  const path = points.map((point, index) => `${index ? 'L' : 'M'}${xOf(index)},${plotY(point.value)}`).join(' ');
  const last = points.length - 1;
  const activeIndex = active !== null && active < points.length ? active : null;
  const labelStep = Math.max(1, Math.ceil(points.length / Math.max(2, Math.floor(inner / 64))));

  return (
    <div>
      <div ref={ref} className="relative" onPointerLeave={() => setActive(null)}>
        <svg width={width} height={HEIGHT} role="img" aria-label={`${title}: ${points.map((p) => `${p.label} ${p.value}${unit}`).join(', ')}`}>
          <Frame width={width} max={max} unit={unit}>
            {average !== undefined && (
              <line x1={MARGIN.left} x2={width - MARGIN.right} y1={plotY(average)} y2={plotY(average)} stroke="#64748b" strokeDasharray="4 4" />
            )}
            {passMark !== undefined && (
              <>
                <line x1={MARGIN.left} x2={width - MARGIN.right} y1={yOf(passMark)} y2={yOf(passMark)} stroke="#10b981" strokeWidth={1} />
                <text x={width - MARGIN.right} y={yOf(passMark) - 6} textAnchor="end" fontSize={11} fontWeight={700} fill={AXIS_TEXT}>
                  Pass {passMark}%
                </text>
              </>
            )}
            {points.map((point, index) => index % labelStep === 0 && (
              <text key={`x-${index}`} x={xOf(index)} y={HEIGHT - 10} textAnchor="middle" fontSize={11} fill={AXIS_TEXT}>
                {point.label}
              </text>
            ))}
            {activeIndex !== null && <line x1={xOf(activeIndex)} x2={xOf(activeIndex)} y1={MARGIN.top} y2={HEIGHT - MARGIN.bottom} stroke={GRID} strokeWidth={1} />}
            <path d={path} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {points.map((point, index) => (
              <g key={`p-${index}`}>
                <circle cx={xOf(index)} cy={plotY(point.value)} r={activeIndex === index ? 6 : unit === '%' || points.length <= 30 ? 4 : 2} fill={color} stroke={SURFACE} strokeWidth={2} />
                {/* Larger invisible hit target, reachable by keyboard too. */}
                <circle
                  cx={xOf(index)}
                  cy={plotY(point.value)}
                  r={14}
                  fill="transparent"
                  tabIndex={0}
                  aria-label={`${point.label}${point.detail ? ` ${point.detail}` : ''}: ${point.value}${unit}`}
                  onPointerEnter={() => setActive(index)}
                  onFocus={() => setActive(index)}
                  onBlur={() => setActive(null)}
                  className="cursor-pointer outline-none"
                />
              </g>
            ))}
            {activeIndex === null && last >= 0 && (
              <text x={xOf(last)} y={plotY(points[last].value) - 12} textAnchor="middle" fontSize={12} fontWeight={800} fill="#0f172a">
                {points[last].value}{unit}
              </text>
            )}
          </Frame>
        </svg>
        {activeIndex !== null && <Tooltip x={xOf(activeIndex)} y={plotY(points[activeIndex].value)} point={points[activeIndex]} width={width} unit={unit} />}
      </div>
      {average !== undefined && (
        <p className="flex items-center gap-2 text-xs font-semibold text-slate-600">
          <span aria-hidden className="w-5 border-t border-dashed border-slate-500" /> Average {average}{unit}
        </p>
      )}
      <TableView caption={title} points={points} valueLabel={unit === '%' ? 'Score' : 'Count'} unit={unit} />
    </div>
  );
}

/** A polygon requires at least three axes. The value list handles smaller sets. */
export function SkillRadarChart({ points, title }: { points: ChartPoint[]; title: string }) {
  const center = 110;
  const radius = 83;
  const coordinates = (index: number, proportion: number) => {
    const angle = (index / points.length) * 2 * Math.PI - Math.PI / 2;
    return [center + Math.cos(angle) * radius * proportion, center + Math.sin(angle) * radius * proportion] as const;
  };
  const polygon = (valueAt: (point: ChartPoint) => number) =>
    points.map((point, index) => coordinates(index, valueAt(point)).join(',')).join(' ');

  return (
    <div>
      {points.length >= 3 ? (
        <svg viewBox="0 0 220 220" className="mx-auto h-52 w-full max-w-64" role="img" aria-label={`${title}: ${points.map((point) => `${point.label} ${point.value}%`).join(', ')}`}>
          {[0.25, 0.5, 0.75, 1].map((level) => <polygon key={level} points={polygon(() => level)} fill="none" stroke={GRID} />)}
          {points.map((point, index) => {
            const [endX, endY] = coordinates(index, 1);
            const [labelX, labelY] = coordinates(index, 1.18);
            return (
              <g key={point.label}>
                <line x1={center} y1={center} x2={endX} y2={endY} stroke={GRID} />
                <text x={labelX} y={labelY} fill={AXIS_TEXT} textAnchor="middle" dominantBaseline="central" fontSize={9}>{index + 1}</text>
              </g>
            );
          })}
          <polygon points={polygon((point) => point.value / 100)} fill="#dbeafe" fillOpacity={0.8} stroke="#2563eb" strokeWidth={2} />
          {points.map((point, index) => {
            const [x, y] = coordinates(index, point.value / 100);
            return <circle key={point.label} cx={x} cy={y} r={3} fill="#2563eb" />;
          })}
        </svg>
      ) : (
        <p className="py-3 text-sm text-slate-600">Results in three subjects are needed to plot the radar.</p>
      )}
      <ol className="grid gap-2 sm:grid-cols-2 md:grid-cols-1 xl:grid-cols-2">
        {points.map((point, index) => (
          <li key={point.label} className="flex items-start gap-2 rounded-lg bg-slate-50 px-2.5 py-2 text-xs">
            {points.length >= 3 && <span className="shrink-0 tabular-nums text-blue-700">{index + 1}.</span>}
            <span className="flex-1 break-words min-w-0 text-slate-700">{point.label}</span>
            <strong className="shrink-0 tabular-nums text-slate-900">{point.value}%</strong>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** One column per category on a 0-100% scale. */
export function PercentColumnChart({ points, color, title }: { points: ChartPoint[]; color: string; title: string }) {
  const { ref, width } = useWidth();
  const [active, setActive] = useState<number | null>(null);
  const inner = width - MARGIN.left - MARGIN.right;
  const band = points.length ? inner / points.length : inner;
  const barWidth = Math.min(24, band * 0.6);
  const baseline = yOf(0);
  const centerOf = (index: number) => MARGIN.left + band * index + band / 2;

  // 4px rounded data end, square at the baseline.
  const column = (x: number, top: number) => {
    const r = Math.min(4, barWidth / 2, baseline - top);
    return `M${x},${baseline} V${top + r} Q${x},${top} ${x + r},${top} H${x + barWidth - r} Q${x + barWidth},${top} ${x + barWidth},${top + r} V${baseline} Z`;
  };

  return (
    <div>
      <div ref={ref} className="relative" onPointerLeave={() => setActive(null)}>
        <svg width={width} height={HEIGHT} role="img" aria-label={`${title}: ${points.map((p) => `${p.label} ${p.value}%`).join(', ')}`}>
          <Frame width={width}>
            {points.map((point, index) => {
              const x = centerOf(index) - barWidth / 2;
              const top = yOf(point.value);
              return (
                <g key={`${point.label}-${index}`}>
                  {active === index && <rect x={centerOf(index) - band / 2} y={MARGIN.top} width={band} height={baseline - MARGIN.top} fill="#f8fafc" />}
                  {point.value > 0 && <path d={column(x, top)} fill={color} />}
                  <text x={centerOf(index)} y={top - 6} textAnchor="middle" fontSize={11} fontWeight={700} fill="#0f172a">
                    {point.value}%
                  </text>
                  <text x={centerOf(index)} y={HEIGHT - 10} textAnchor="middle" fontSize={11} fill={AXIS_TEXT}>
                    {point.label.length > 16 && band < 120 ? `${point.label.slice(0, 14)}…` : point.label}
                  </text>
                  <rect
                    x={centerOf(index) - band / 2}
                    y={MARGIN.top}
                    width={band}
                    height={HEIGHT - MARGIN.top}
                    fill="transparent"
                    tabIndex={0}
                    aria-label={`${point.label}: ${point.value}%`}
                    onPointerEnter={() => setActive(index)}
                    onFocus={() => setActive(index)}
                    onBlur={() => setActive(null)}
                    className="cursor-pointer outline-none"
                  />
                </g>
              );
            })}
          </Frame>
        </svg>
        {active !== null && <Tooltip x={centerOf(active)} y={yOf(points[active].value)} point={points[active]} width={width} />}
      </div>
      <TableView caption={title} points={points} valueLabel="Accuracy" />
    </div>
  );
}
