import React, { useCallback, useMemo, useState } from 'react';
import axios from 'axios';
import {
  CalendarCheck,
  ChevronDown,
  CreditCard,
  DollarSign,
  MessageSquare,
  Receipt,
  ShieldAlert,
  UserCheck,
} from 'lucide-react';
import PerformanceChart from './PerformanceChart';
import { useLivePoll } from '../hooks/useLivePoll';
import { cachedGet } from '../utils/requestCache';

const RANGES = [
  { id: '1d', label: '1D' },
  { id: '1w', label: '1W' },
  { id: '1m', label: '1M' },
  { id: '6m', label: '6M' },
  { id: '1y', label: '1Y' },
];

const RANGE_LABELS = {
  '1d': 'last 24 hours',
  '1w': 'this week',
  '1m': 'last 30 days',
  '6m': 'last 6 months',
  '1y': 'last 12 months',
};

const formatMoney = (amount) =>
  new Intl.NumberFormat('en-GH', { style: 'currency', currency: 'GHS', maximumFractionDigits: 2 }).format(amount || 0);

const formatTime = (iso) => {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return String(iso);
  return date.toLocaleString();
};

const SchoolAnalyticsChart = () => {
  const [data, setData] = useState(null);
  const [range, setRange] = useState('1w');
  const [selectedPanel, setSelectedPanel] = useState('attendance');
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [loading, setLoading] = useState(true);

  const fetchData = useCallback(
    async ({ silent = false } = {}) => {
      try {
        const payload = await cachedGet(
          `analytics:${range}`,
          async () => (await axios.get('/api/dashboard/analytics', { params: { range } })).data,
          45000
        );
        setData(payload);
      } catch {
        if (!silent) setData(null);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [range]
  );

  React.useEffect(() => {
    setLoading(true);
    fetchData({ silent: false });
  }, [fetchData]);

  useLivePoll(() => fetchData({ silent: true }), 60000, !loading);

  const totals = data?.totals || {};
  const previews = data?.previews || {};
  const rangeLabel = RANGE_LABELS[range] || RANGE_LABELS['1w'];

  const panels = useMemo(
    () => [
      {
        id: 'attendance',
        title: 'Attendance',
        value: totals.attendanceInRange || 0,
        icon: CalendarCheck,
        formatValue: (value) => `${Number(value || 0).toLocaleString()} marked`,
      },
      {
        id: 'feesPaid',
        title: 'Fees paid',
        value: totals.feesPaidInRange || 0,
        icon: DollarSign,
        formatValue: (value) => formatMoney(value),
      },
      {
        id: 'feesUnpaid',
        title: 'Unpaid fees',
        value: totals.feesUnpaidNow || 0,
        icon: Receipt,
        formatValue: (value) => formatMoney(value),
      },
      {
        id: 'feesFailed',
        title: 'Failed fee payments',
        value: totals.feesFailedInRange || 0,
        icon: CreditCard,
        formatValue: (value) => `${Number(value || 0).toLocaleString()} failed`,
      },
      {
        id: 'smsDelivered',
        title: 'SMS delivered',
        value: totals.smsDeliveredInRange || 0,
        icon: MessageSquare,
        formatValue: (value) => `${Number(value || 0).toLocaleString()} delivered`,
      },
      {
        id: 'smsFailed',
        title: 'SMS failed',
        value: totals.smsFailedInRange || 0,
        icon: MessageSquare,
        formatValue: (value) => `${Number(value || 0).toLocaleString()} failed`,
      },
      {
        id: 'failedLogin',
        title: 'Failed login',
        value: totals.failedLoginInRange || 0,
        icon: ShieldAlert,
        formatValue: (value) => `${Number(value || 0).toLocaleString()} failed`,
      },
      {
        id: 'activeStaff',
        title: 'Active Staff login',
        value: totals.activeStaffInRange || 0,
        icon: UserCheck,
        formatValue: (value) => `${Number(value || 0).toLocaleString()} Staff`,
      },
    ],
    [totals]
  );

  const selected = panels.find((panel) => panel.id === selectedPanel) || panels[0];
  const series = data?.chart?.series?.[selected.id] || [];
  const latest = series[series.length - 1]?.value ?? 0;

  const preview = previews[selected.id] || [];

  return (
    <section className="school-performance-card relative overflow-hidden rounded-2xl border border-slate-200 bg-[#fff] p-3 shadow-sm md:rounded-3xl md:p-7">
      <div className="relative z-10">
        <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between md:gap-4">
          <div className="min-w-0">
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500 md:text-xs">
              School performance
            </h2>
            <p className="mt-1.5 text-lg font-semibold text-slate-900 md:mt-2 md:text-2xl">{selected.title}</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 md:mt-2 md:gap-2 md:text-sm">
              <span className="text-base font-semibold text-slate-800 md:text-lg">
                {selected.formatValue(latest)}
              </span>
              <span>· {rangeLabel}</span>
            </div>
          </div>
          <div className="relative w-full md:w-auto md:shrink-0">
            <select
              aria-label="Performance date range"
              value={range}
              onChange={(event) => {
                setRange(event.target.value);
                setDetailsOpen(false);
              }}
              className="chart-range-select min-h-10 w-full appearance-none rounded-lg border border-slate-200 bg-white pl-3 pr-9 text-xs font-medium text-slate-600 shadow-sm outline-none transition hover:border-slate-300 focus:border-blue-400 focus:ring-2 focus:ring-blue-100 md:w-auto"
            >
              {RANGES.map((item) => (
                <option key={item.id} value={item.id}>
                  {RANGE_LABELS[item.id]}
                </option>
              ))}
            </select>
            <ChevronDown
              aria-hidden="true"
              className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
            />
          </div>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-1.5 md:mt-5 md:flex md:flex-wrap">
          {panels.map((panel) => {
            const Icon = panel.icon;
            const active = selectedPanel === panel.id;
            return (
              <button
                key={panel.id}
                type="button"
                onClick={() => {
                  setSelectedPanel(panel.id);
                  setDetailsOpen(false);
                }}
                className={`inline-flex min-h-9 items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-left text-[11px] font-medium leading-tight transition md:min-h-0 md:justify-start md:rounded-full md:px-2.5 md:py-1 md:text-xs ${
                  active
                    ? 'border-blue-200 bg-blue-50 text-blue-700'
                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="hidden h-3.5 w-3.5 shrink-0 md:block" />
                <span className="truncate">{panel.title}</span>
              </button>
            );
          })}
        </div>

        <div className="mt-4 md:mt-6">
          {loading && !data ? (
            <p className="py-16 text-center text-sm text-slate-500">Loading school chart…</p>
          ) : (
            <PerformanceChart
              points={series}
              unit={data?.chart?.unit || 'day'}
              formatValue={selected.formatValue}
              appearance="light"
            />
          )}
        </div>

        <div className="mt-4 border-t border-slate-200 pt-3 md:mt-6 md:pt-4">
          <button
            type="button"
            onClick={() => setDetailsOpen((open) => !open)}
            className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-100"
            aria-expanded={detailsOpen}
          >
            <span>
              {detailsOpen ? 'Hide' : 'View'} {selected.title.toLowerCase()} records
              <span className="ml-1.5 text-xs text-slate-500">({preview.length})</span>
            </span>
            <ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition ${detailsOpen ? 'rotate-180' : ''}`} />
          </button>
          {detailsOpen ? (
            preview.length === 0 ? (
              <p className="py-4 text-center text-sm text-slate-500">
                No {selected.title.toLowerCase()} records in this range.
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-100 px-3">
                {preview.map((row) => (
                  <li key={row.id} className="flex items-start justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-900">{row.title || row.name || 'Record'}</p>
                      <p className="text-sm text-slate-600">{row.description || '—'}</p>
                    </div>
                    <span className="shrink-0 text-xs text-slate-500">{formatTime(row.createdAt)}</span>
                  </li>
                ))}
              </ul>
            )
          ) : null}
        </div>
      </div>
    </section>
  );
};

export default SchoolAnalyticsChart;
