'use client';

import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceArea,
} from 'recharts';
import { t, dateLocale } from '@/lib/i18n';
import type { ReferralAnalysisSeries } from '@/lib/api';

function formatDateLabel(date: string): string {
  if (!date) return '';
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return date;
  return d.toLocaleDateString(dateLocale(), { day: '2-digit', month: '2-digit', year: '2-digit' });
}

interface ChartDatum {
  date: string;
  label: string;
  value: number;
  unit: string;
  referralId: string;
  isCurrent: boolean;
}

function ChartTooltip({ active, payload, unit }: any) {
  if (!active || !payload?.length) return null;
  const p: ChartDatum = payload[0].payload;
  return (
    <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow px-2.5 py-1.5 text-xs">
      <p className="font-medium text-gray-800 dark:text-gray-200">
        {formatDateLabel(p.date)}{p.isCurrent ? ` (${t('Τρέχον')})` : ''}
      </p>
      <p className="text-gray-600 dark:text-gray-300">{p.value} {unit}</p>
    </div>
  );
}

export default function HistoryTrendChart({ series }: { series: ReferralAnalysisSeries }) {
  const data: ChartDatum[] = series.points.map(p => ({
    date: p.date,
    label: formatDateLabel(p.date),
    value: p.value,
    unit: p.unit || series.unit,
    referralId: p.referralId,
    isCurrent: p.isCurrent,
  }));

  const range = series.referenceRange;
  const candidates = [...data.map(d => d.value)];
  if (range) candidates.push(range.low, range.high);
  const minVal = candidates.length ? Math.min(...candidates) : 0;
  const maxVal = candidates.length ? Math.max(...candidates) : 1;
  const span = maxVal - minVal || Math.abs(maxVal) || 1;
  const domainMin = Math.floor(minVal - span * 0.15);
  const domainMax = Math.ceil(maxVal + span * 0.15);

  const change = series.changePercent;

  return (
    <div className="p-2.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800">
      <div className="flex items-start justify-between gap-2 mb-1">
        <div className="min-w-0">
          <p className="text-xs font-medium text-gray-800 dark:text-gray-200 truncate" title={series.testName}>
            {series.testName}
          </p>
          <p className="text-[10px] text-gray-400">
            {series.unit || '—'}
            {range ? ` · ${t('Εύρος:')} ${range.low}–${range.high}` : ''}
          </p>
        </div>
        {change !== undefined && (
          <span
            className={`text-[10px] px-1.5 py-0.5 rounded font-medium shrink-0 ${
              change > 0
                ? 'bg-orange-100 dark:bg-orange-900/40 text-orange-800 dark:text-orange-200'
                : change < 0
                  ? 'bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300'
                  : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300'
            }`}
          >
            {change > 0 ? '+' : ''}{change}%
          </span>
        )}
      </div>
      <div className="h-40 -ml-2">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#d1d5db" opacity={0.5} />
            <XAxis dataKey="label" tick={{ fontSize: 10 }} stroke="#9ca3af" />
            <YAxis domain={[domainMin, domainMax]} tick={{ fontSize: 10 }} stroke="#9ca3af" width={42} />
            <Tooltip content={<ChartTooltip unit={series.unit} />} />
            {range && range.high > range.low && (
              <ReferenceArea y1={range.low} y2={range.high} fill="#10b981" fillOpacity={0.12} />
            )}
            <Line
              type="monotone"
              dataKey="value"
              stroke="#6366f1"
              strokeWidth={2}
              dot={(props: any) => {
                const { cx, cy, payload, index } = props;
                if (cx === undefined || cy === undefined) return <g key={`dot-${index}`} />;
                const isCurrent = Boolean(payload?.isCurrent);
                return (
                  <circle
                    key={`dot-${index}`}
                    cx={cx}
                    cy={cy}
                    r={isCurrent ? 4.5 : 3}
                    fill={isCurrent ? '#4f46e5' : '#c7d2fe'}
                    stroke="#6366f1"
                    strokeWidth={1.5}
                  />
                );
              }}
              activeDot={{ r: 5 }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
