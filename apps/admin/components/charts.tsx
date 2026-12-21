'use client';

import { useState } from 'react';
import { compactMoney, formatDate } from '@/lib/format';
import { useI18n } from '@/lib/i18n';

export function Sparkline({
  values,
  width = 88,
  height = 30,
  color = '#10816f',
}: {
  values: number[];
  width?: number;
  height?: number;
  color?: string;
}) {
  if (values.length < 2) return <div style={{ width, height }} />;
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const range = max - min || 1;
  const points = values
    .map((value, index) => {
      const x = (index / (values.length - 1)) * (width - 2) + 1;
      const y = height - 2 - ((value - min) / range) * (height - 4);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} fill="none" aria-hidden="true">
      <polyline
        points={points}
        stroke={color}
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.85"
      />
    </svg>
  );
}

export function RevenueChart({
  data,
  currency = 'USD',
}: {
  data: Array<{ day: string; revenueCents: number }>;
  currency?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const { t } = useI18n();

  if (data.length === 0) {
    return <div className="flex h-[240px] items-center justify-center text-[12.5px] text-muted">{t('No revenue yet')}</div>;
  }

  const width = 1000;
  const height = 220;
  const max = Math.max(...data.map((point) => point.revenueCents), 1);
  const points = data.map((point, index) => {
    const x = data.length === 1 ? 0 : (index / (data.length - 1)) * width;
    const y = height - 6 - (point.revenueCents / max) * (height - 16);
    return [x, y] as const;
  });
  const line = points
    .map(([x, y], index) => `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`)
    .join(' ');
  const area = `${line} L${width},${height} L0,${height} Z`;

  const ticks = [1, 0.75, 0.5, 0.25, 0].map((ratio) => Math.round(max * ratio));
  const labelIndexes = [0, Math.floor((data.length - 1) * 0.25), Math.floor((data.length - 1) * 0.5), Math.floor((data.length - 1) * 0.75), data.length - 1];
  const active = hover === null ? null : data[hover];

  return (
    <div>
      <div className="flex gap-3">
        <div className="flex h-[220px] w-11 shrink-0 flex-col justify-between pb-0 pt-1 text-right text-[10px] tabular-nums text-faint">
          {ticks.map((tick) => (
            <span key={tick}>{compactMoney(tick, currency)}</span>
          ))}
        </div>
        <div
          className="relative flex-1"
          onMouseMove={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
            setHover(Math.round(ratio * (data.length - 1)));
          }}
          onMouseLeave={() => setHover(null)}
        >
          <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className="h-[220px] w-full overflow-visible">
            <defs>
              <linearGradient id="revenue-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#1da189" stopOpacity="0.24" />
                <stop offset="100%" stopColor="#1da189" stopOpacity="0" />
              </linearGradient>
            </defs>
            {[0, 0.25, 0.5, 0.75, 1].map((ratio) => (
              <line
                key={ratio}
                x1="0"
                x2={width}
                y1={height - ratio * height}
                y2={height - ratio * height}
                stroke="#e4e7ec"
                strokeDasharray={ratio === 0 ? undefined : '3 5'}
                vectorEffect="non-scaling-stroke"
              />
            ))}
            <path d={area} fill="url(#revenue-fill)" />
            <path
              d={line}
              fill="none"
              stroke="#10816f"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
            {hover !== null && active ? (
              <line
                x1={points[hover][0]}
                x2={points[hover][0]}
                y1="0"
                y2={height}
                stroke="#98a2b3"
                strokeDasharray="3 4"
                vectorEffect="non-scaling-stroke"
              />
            ) : null}
          </svg>
          {active && hover !== null ? (
            <>
              <div
                className="pointer-events-none absolute top-0 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-brand-600 shadow"
                style={{
                  left: `${(hover / Math.max(1, data.length - 1)) * 100}%`,
                  top: `${((1 - active.revenueCents / max) * (height - 16) + 10) / height * 100}%`,
                }}
              />
              <div
                className="pointer-events-none absolute z-10 -translate-x-1/2 rounded-lg border border-line bg-white px-2.5 py-1.5 shadow-pop"
                style={{
                  left: `${Math.min(88, Math.max(12, (hover / Math.max(1, data.length - 1)) * 100))}%`,
                  top: -6,
                }}
              >
                <p className="text-[10px] uppercase tracking-wide text-faint">{formatDate(active.day)}</p>
                <p className="text-[12.5px] font-semibold tabular-nums text-ink">
                  {compactMoney(active.revenueCents, currency)}
                </p>
              </div>
            </>
          ) : null}
        </div>
      </div>
      <div className="ml-14 mt-2 flex justify-between text-[10.5px] text-faint">
        {labelIndexes.map((index, position) => (
          <span key={`${index}-${position}`}>{formatDate(data[index]?.day).replace(/, \d{4}$/, '')}</span>
        ))}
      </div>
    </div>
  );
}

export function Donut({
  segments,
  size = 150,
  thickness = 14,
  total,
}: {
  segments: Array<{ value: number; color: string }>;
  size?: number;
  thickness?: number;
  total: number;
}) {
  const radius = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radius;
  const sum = segments.reduce((accumulator, segment) => accumulator + segment.value, 0);
  const { t } = useI18n();
  let offset = 0;

  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="#eef0f3" strokeWidth={thickness} />
        {sum > 0
          ? segments.map((segment, index) => {
              const length = (segment.value / sum) * circumference;
              const dash = `${Math.max(0, length - 1.5)} ${circumference - length + 1.5}`;
              const element = (
                <circle
                  key={index}
                  cx={size / 2}
                  cy={size / 2}
                  r={radius}
                  fill="none"
                  stroke={segment.color}
                  strokeWidth={thickness}
                  strokeDasharray={dash}
                  strokeDashoffset={-offset}
                  strokeLinecap="round"
                />
              );
              offset += length;
              return element;
            })
          : null}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-[20px] font-semibold tabular-nums text-ink">{total}</span>
        <span className="text-[10.5px] text-muted">{t('orders')}</span>
      </div>
    </div>
  );
}
