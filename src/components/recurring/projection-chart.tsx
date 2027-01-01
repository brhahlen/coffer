'use client';

import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { formatCents, type SupportedLocale } from '@/lib/money';
import type { BalanceWarningStatus, ProjectionPoint } from '@/lib/recurring/engine';

interface ProjectionChartProps {
  points: ProjectionPoint[];
  currency: string;
  locale: SupportedLocale;
  lowBalanceThresholdCents: number;
  status: BalanceWarningStatus;
}

const WIDTH = 720;
const HEIGHT = 220;
const PAD_LEFT = 76;
const PAD_RIGHT = 16;
const PAD_TOP = 16;
const PAD_BOTTOM = 28;
const PLOT_W = WIDTH - PAD_LEFT - PAD_RIGHT;
const PLOT_H = HEIGHT - PAD_TOP - PAD_BOTTOM;

function formatShortDate(iso: string, locale: SupportedLocale): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat(locale === 'nl' ? 'nl-NL' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(dt);
}

export function ProjectionChart({
  points,
  currency,
  locale,
  lowBalanceThresholdCents,
  status,
}: ProjectionChartProps) {
  const t = useTranslations('calendar');
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  const chart = useMemo(() => {
    if (points.length === 0) return null;

    let minVal = points[0].balanceCents;
    let maxVal = points[0].balanceCents;
    let lowestIdx = 0;

    for (let i = 0; i < points.length; i++) {
      const b = points[i].balanceCents;
      if (b < minVal) {
        minVal = b;
        lowestIdx = i;
      }
      if (b > maxVal) maxVal = b;
    }

    // Include 0 if values dip negative or come close, so the overdraft line is clearly visible
    if (minVal < 0) {
      maxVal = Math.max(maxVal, 0);
    } else if (minVal <= lowBalanceThresholdCents) {
      minVal = Math.min(minVal, 0);
    }

    const span = maxVal - minVal;
    const pad = span === 0 ? Math.max(Math.abs(maxVal) * 0.2, 10_000) : Math.ceil(span * 0.12);
    const yMin = Math.floor(minVal - pad);
    const yMax = Math.ceil(maxVal + pad);
    const yRange = Math.max(1, yMax - yMin);

    const xAt = (idx: number) =>
      points.length === 1 ? PAD_LEFT : PAD_LEFT + (idx / (points.length - 1)) * PLOT_W;
    const yAt = (cents: number) => PAD_TOP + (1 - (cents - yMin) / yRange) * PLOT_H;

    const coords = points.map((p, i) => ({ x: xAt(i), y: yAt(p.balanceCents), point: p }));
    const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
    const baselineY = yAt(Math.max(yMin, Math.min(yMax, 0)));
    const areaPath = `${linePath} L${coords[coords.length - 1].x.toFixed(1)},${baselineY.toFixed(1)} L${coords[0].x.toFixed(1)},${baselineY.toFixed(1)} Z`;

    const zeroY = yMin <= 0 && yMax >= 0 ? yAt(0) : null;
    const thresholdY =
      lowBalanceThresholdCents > 0 &&
      lowBalanceThresholdCents >= yMin &&
      lowBalanceThresholdCents <= yMax
        ? yAt(lowBalanceThresholdCents)
        : null;

    const midVal = Math.round((yMin + yMax) / 2);
    const yTicks = [
      { value: yMax, y: yAt(yMax) },
      { value: midVal, y: yAt(midVal) },
      { value: yMin, y: yAt(yMin) },
    ];

    const xTickIndices = Array.from(
      new Set([
        0,
        Math.floor((points.length - 1) * 0.25),
        Math.floor((points.length - 1) * 0.5),
        Math.floor((points.length - 1) * 0.75),
        points.length - 1,
      ]),
    );

    return {
      coords,
      linePath,
      areaPath,
      zeroY,
      thresholdY,
      yTicks,
      xTickIndices,
      lowestIdx,
    };
  }, [points, lowBalanceThresholdCents]);

  if (!chart) return null;

  const activeIdx = hoverIndex ?? chart.lowestIdx;
  const activeCoord = chart.coords[activeIdx] ?? chart.coords[0];

  const strokeClass =
    status === 'negative'
      ? 'stroke-rose-600 dark:stroke-rose-400'
      : status === 'low'
        ? 'stroke-amber-600 dark:stroke-amber-400'
        : 'stroke-emerald-600 dark:stroke-emerald-400';

  const fillClass =
    status === 'negative'
      ? 'fill-rose-500/12 dark:fill-rose-500/15'
      : status === 'low'
        ? 'fill-amber-500/12 dark:fill-amber-500/15'
        : 'fill-emerald-500/12 dark:fill-emerald-500/15';

  function handlePointerMove(e: React.PointerEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * WIDTH;
    const clamped = Math.max(PAD_LEFT, Math.min(WIDTH - PAD_RIGHT, relX));
    const ratio = (clamped - PAD_LEFT) / PLOT_W;
    const idx = Math.round(ratio * (points.length - 1));
    setHoverIndex(Math.max(0, Math.min(points.length - 1, idx)));
  }

  return (
    <div className="space-y-2" data-testid="projection-chart">
      {/* Live hover / lowest-point readout bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
        <span>
          <strong className="font-medium text-slate-900 dark:text-slate-100">
            {activeCoord.point.date}
          </strong>{' '}
          {hoverIndex === null ? `(${t('lowestPointLabel')})` : ''}
        </span>
        <div className="flex items-center gap-3 tabular-nums">
          {activeCoord.point.deltaCents !== 0 && (
            <span
              className={
                activeCoord.point.deltaCents < 0
                  ? 'text-rose-700 dark:text-rose-400'
                  : 'text-emerald-700 dark:text-emerald-400'
              }
            >
              {activeCoord.point.deltaCents > 0 ? '+' : ''}
              {formatCents(activeCoord.point.deltaCents, locale, currency)}
            </span>
          )}
          <span
            className={`font-semibold ${
              activeCoord.point.balanceCents < 0
                ? 'text-rose-700 dark:text-rose-400'
                : activeCoord.point.balanceCents < lowBalanceThresholdCents
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-slate-900 dark:text-slate-100'
            }`}
          >
            {formatCents(activeCoord.point.balanceCents, locale, currency)}
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={t('projectionChartLabel')}
        onPointerMove={handlePointerMove}
        onPointerLeave={() => setHoverIndex(null)}
        className="h-52 w-full select-none touch-none sm:h-56"
      >
        {/* Negative zone shading below 0 */}
        {chart.zeroY !== null && chart.zeroY < PAD_TOP + PLOT_H && (
          <rect
            x={PAD_LEFT}
            y={chart.zeroY}
            width={PLOT_W}
            height={PAD_TOP + PLOT_H - chart.zeroY}
            className="fill-rose-500/8 dark:fill-rose-500/12"
          />
        )}

        {/* Horizontal gridlines + Y-axis labels */}
        {chart.yTicks.map((tick) => (
          <g key={tick.value}>
            <line
              x1={PAD_LEFT}
              x2={WIDTH - PAD_RIGHT}
              y1={tick.y}
              y2={tick.y}
              className="stroke-slate-200 dark:stroke-slate-800"
              strokeWidth={1}
            />
            <text
              x={PAD_LEFT - 8}
              y={tick.y + 4}
              textAnchor="end"
              className="fill-slate-500 text-[10px] tabular-nums dark:fill-slate-400"
            >
              {formatCents(tick.value, locale, currency)}
            </text>
          </g>
        ))}

        {/* Low balance threshold line */}
        {chart.thresholdY !== null && (
          <line
            x1={PAD_LEFT}
            x2={WIDTH - PAD_RIGHT}
            y1={chart.thresholdY}
            y2={chart.thresholdY}
            className="stroke-amber-500/80 dark:stroke-amber-400/70"
            strokeWidth={1}
            strokeDasharray="4 4"
          />
        )}

        {/* Zero line */}
        {chart.zeroY !== null && (
          <line
            x1={PAD_LEFT}
            x2={WIDTH - PAD_RIGHT}
            y1={chart.zeroY}
            y2={chart.zeroY}
            className="stroke-rose-500/70 dark:stroke-rose-400/70"
            strokeWidth={1.25}
            strokeDasharray="3 3"
          />
        )}

        {/* Area + Line */}
        <path d={chart.areaPath} className={fillClass} />
        <path
          d={chart.linePath}
          fill="none"
          className={strokeClass}
          strokeWidth={2.25}
          strokeLinejoin="round"
          strokeLinecap="round"
        />

        {/* Active crosshair + point */}
        <line
          x1={activeCoord.x}
          x2={activeCoord.x}
          y1={PAD_TOP}
          y2={PAD_TOP + PLOT_H}
          className="stroke-slate-400/60 dark:stroke-slate-500/60"
          strokeWidth={1}
          strokeDasharray="2 3"
        />
        <circle
          cx={activeCoord.x}
          cy={activeCoord.y}
          r={4.5}
          className={`${strokeClass} fill-white dark:fill-slate-900`}
          strokeWidth={2.25}
        />

        {/* X-axis dates */}
        {chart.xTickIndices.map((idx) => {
          const coord = chart.coords[idx];
          const anchor =
            idx === 0 ? 'start' : idx === points.length - 1 ? 'end' : 'middle';
          return (
            <text
              key={idx}
              x={coord.x}
              y={HEIGHT - 6}
              textAnchor={anchor}
              className="fill-slate-500 text-[10px] dark:fill-slate-400"
            >
              {formatShortDate(coord.point.date, locale)}
            </text>
          );
        })}
      </svg>
    </div>
  );
}
