import { useState, type ReactNode } from 'react';
import { Activity, Bell, CircleCheck, Clock3, CreditCard, Database, Package, RefreshCw, Server, ShieldCheck, TrendingUp, Users, Zap } from 'lucide-react';
import { adminApi, type AdminDiagnostic, type AdminDiagnostics, type AnalyticsGranularity, type TelemetryPoint } from '@/lib/api';
import { useApi } from '../../hooks/useApi';
import { NotificationError, statusLabel } from '../../components/notifications/Notifications';
import { ScoreLineChart } from '../../components/ui/Charts';
import { Empty, Field, TableLoading, card, date, inputClass, rupees } from './adminUi';

const services = [
  ['postgresql', 'PostgreSQL Database', Database], ['backend_api', 'Backend API', Server], ['authentication', 'Authentication', ShieldCheck],
  ['payment_integration', 'Payment integration', CreditCard], ['notification_service', 'Notification service', Bell], ['rental_service', 'Rental service', Package],
] as const;

const series = [
  ['registrations', 'Registrations'], ['activity_events', 'Activity events'],
] as const;

const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', dateStyle: 'short' });
const chartDate = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' });
const count = (value?: number | null) => value == null ? 'Unavailable' : value.toLocaleString('en-IN');
const currency = (value?: string | null) => value == null ? 'Unavailable' : rupees(value);
const latency = (value: number | null | undefined) => value == null ? '' : `${Math.round(value)} ms`;
function timeSpent(seconds: number | null | undefined) {
  if (seconds == null) return 'Unavailable';
  if (seconds >= 3600) return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`;
  return `${Math.floor(seconds / 60)}m ${Math.floor(seconds % 60)}s`;
}

function diagnostic(value: unknown): AdminDiagnostic | undefined {
  if (!value || typeof value !== 'object' || !('status' in value) || !('detail' in value) || typeof value.detail !== 'string') return;
  if (value.status !== 'operational' && value.status !== 'degraded' && value.status !== 'unavailable') return;
  return {
    status: value.status, detail: value.detail,
    response_time_ms: 'response_time_ms' in value && typeof value.response_time_ms === 'number' ? value.response_time_ms : null,
    last_verified_at: 'last_verified_at' in value && typeof value.last_verified_at === 'string' ? value.last_verified_at : null,
  };
}

function statusTone(status: AdminDiagnostic['status']) {
  if (status === 'operational') return 'border-emerald-200 bg-emerald-50 text-emerald-800';
  if (status === 'degraded') return 'border-amber-200 bg-amber-50 text-amber-800';
  return 'border-slate-200 bg-slate-100 text-slate-700';
}

function Measurement({ label, value }: { label: string; value: string }) {
  return <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b border-slate-100 py-2.5 last:border-0">
    <dt className="text-sm text-slate-600">{label}</dt>
    <dd className="text-sm font-bold tabular-nums text-slate-900">{value}</dd>
  </div>;
}

function MetricCard({ title, icon, tone, badge, children }: { title: string; icon: ReactNode; tone: string; badge?: string; children: ReactNode }) {
  return <article className={`${card} flex min-w-0 flex-col rounded-[1.3rem] p-5 sm:p-7 xl:min-h-[326px] xl:p-[34px]`}>
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3.5"><span className={`grid size-[50px] shrink-0 place-items-center rounded-2xl ${tone}`}>{icon}</span>
      <h3 className="text-sm font-bold uppercase tracking-wide text-slate-700">{title}</h3>
      </div>
      {badge && <span className="rounded-full border border-slate-200 bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700">{badge}</span>}
    </div>
    {children}
  </article>;
}

function LeadMetric({ label, value, online = false }: { label: string; value: string; online?: boolean }) {
  return <div>
    <p className="text-xs font-bold uppercase tracking-wide text-slate-600">{label}</p>
    <p className={`mt-1 flex items-center gap-2 break-words font-display font-black tabular-nums tracking-tight ${value === 'Unavailable' ? 'text-2xl text-slate-700' : 'text-[2.75rem] leading-none text-slate-950'}`}>
      <span className={online ? 'text-sky-700' : undefined}>{value}</span>{online && <span className="size-4 shrink-0 rounded-full bg-sky-200" aria-hidden />}
    </p>
  </div>;
}

export default function AdminOverview() {
  const [windowDays, setWindowDays] = useState(30);
  const [granularity, setGranularity] = useState<AnalyticsGranularity>('day');
  const [view, setView] = useState<'cohort' | 'trajectory'>('cohort');
  const [metric, setMetric] = useState<(typeof series)[number][0]>('registrations');
  const state = useApi(async () => {
    const end = day.format(new Date());
    const start = new Date(Date.parse(end) - (windowDays - 1) * 86_400_000).toISOString().slice(0, 10);
    const started = performance.now();
    const overview = await adminApi.overview({ start_date: start, end_date: end, granularity });
    return { overview, responseTime: performance.now() - started };
  }, [windowDays, granularity]);
  const overview = state.error ? undefined : state.data?.overview;
  const revenue = overview?.revenue_summary;
  const fleet = overview?.fleet_readiness;
  const mission = overview?.mission_duration;
  const telemetry = overview?.growth_telemetry;
  const failure = state.error?.detail;
  const errorDiagnostics = failure && typeof failure === 'object' && 'system_diagnostics' in failure ? failure.system_diagnostics as Partial<AdminDiagnostics> : undefined;
  const diagnostics = overview?.system_diagnostics ?? errorDiagnostics;
  const api = diagnostic(diagnostics?.backend_api);
  const responseTime = api?.response_time_ms ?? (!state.error ? state.data?.responseTime : null);
  const points = telemetry?.points.map((point: TelemetryPoint) => ({
    label: chartDate.format(new Date(point.date)), value: point[view === 'cohort' ? 'active_students' : metric],
  })) ?? [];
  const trajectoryTitle = view === 'cohort' ? 'Active students' : series.find(([value]) => value === metric)?.[1] ?? '';
  const verification = revenue?.verification_status;
  const telemetryStatus = state.loading ? 'Refreshing' : statusLabel(api?.status ?? 'unavailable');

  return <section className="space-y-7 sm:space-y-9" aria-labelledby="strategic-command-title">
    <header className="flex flex-wrap items-center justify-between gap-5 border-b border-slate-200 pb-7 sm:pb-8">
      <div>
        <span className="inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-orange-800"><ShieldCheck className="size-4" aria-hidden /> Aviation Command Operations</span>
        <h2 id="strategic-command-title" className="mt-3 font-display text-3xl font-bold tracking-tight text-slate-950 sm:text-[2.9rem]">Strategic <span className="text-[#cc6500]">Command Center<span aria-hidden="true">.</span></span></h2>
        <p className="mt-1.5 max-w-3xl text-sm leading-6 text-slate-600 sm:text-base">Live fleet readiness, telemetry pipelines, and financial intelligence across Fly Stable infrastructure.</p>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
        <span aria-label={`Live Telemetry · ${telemetryStatus}${!state.loading && responseTime != null ? ` · ${latency(responseTime)}` : ''}`} role="status" className={`inline-flex min-h-10 items-center gap-2.5 rounded-2xl border px-4 text-sm ${statusTone(api?.status ?? 'unavailable')}`}>
          <span aria-hidden className="size-2.5 rounded-full bg-current" /> Live Telemetry
          {state.loading || api?.status !== 'operational' ? <span className="text-xs">{telemetryStatus}</span> : null}
          {!state.loading && responseTime != null && <span className="font-mono text-[11px]">({latency(responseTime)})</span>}
        </span>
        <button type="button" onClick={state.reload} disabled={state.loading} className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-3 font-bold uppercase text-white shadow-sm hover:bg-slate-800 disabled:opacity-50"><RefreshCw className="size-4" aria-hidden /> Refresh</button>
      </div>
    </header>

    {state.error && <NotificationError error={state.error} onRetry={state.reload} />}

    <div className="grid gap-5 lg:grid-cols-3 xl:gap-7">
      <MetricCard title="Economics & Revenue" tone="bg-emerald-50 text-emerald-700" icon={<TrendingUp className="size-6" aria-hidden />} badge="INR Settlements">
        {state.loading && !overview ? <TableLoading label="Loading revenue" /> : <>
          <LeadMetric label="Total Ingested Revenue" value={currency(revenue?.total_collected)} />
          <dl className="mt-5 flex flex-wrap justify-between gap-3 border-t border-slate-100 pt-4">
            <div><dt className="text-xs font-bold uppercase tracking-wide text-slate-500">Month to Date</dt><dd className="mt-1 font-bold tabular-nums text-orange-700">{currency(revenue?.month_to_date_collected)}</dd></div>
            <div className="sm:text-right"><dt className="text-xs font-bold uppercase tracking-wide text-slate-500">Status</dt><dd className={`mt-1 inline-flex items-center gap-1 text-sm font-bold ${verification === 'verified' ? 'text-emerald-700' : 'text-slate-800'}`}>{verification === 'verified' && <CircleCheck className="size-4" aria-hidden />}{verification ? statusLabel(verification) : 'Unavailable'}</dd></div>
          </dl>
          <details className="mt-4 text-xs">
            <summary className="cursor-pointer font-semibold text-slate-600 hover:text-blue-800">Settlement details</summary>
            <dl className="mt-2">
            <Measurement label="Verified collections" value={count(revenue?.collected_payments)} />
            <Measurement label="Unverified paid records" value={count(revenue?.unverified_paid_records)} />
            <Measurement label="INR Settlements" value={revenue ? statusLabel(revenue.settlement_summary.status) : 'Unavailable'} />
            <Measurement label="Refunded amount" value={currency(revenue?.settlement_summary.refunded_amount)} />
            </dl>
            {revenue && <p className="mt-2 text-xs leading-5 text-slate-600">{revenue.settlement_summary.detail}</p>}
          </details>
        </>}
      </MetricCard>
      <MetricCard title="Fleet Readiness" tone="bg-sky-50 text-sky-700" icon={<Users className="size-6" aria-hidden />} badge={fleet ? `${count(fleet.registered_students)} Registered` : undefined}>
        {state.loading && !overview ? <TableLoading label="Loading fleet readiness" /> : <>
          <div className="flex flex-wrap justify-between gap-3">
            <LeadMetric label="Pilots Online Now" value={count(fleet?.online_now)} online={(fleet?.online_now ?? 0) > 0} />
            <dl className="sm:text-right"><dt className="text-xs font-bold uppercase text-slate-500">DAU / MAU</dt><dd className="mt-1 text-sm font-bold text-slate-900">{fleet?.dau_mau_percentage == null ? 'Unavailable' : `${fleet.dau_mau_percentage}%`}</dd></dl>
          </div>
          <dl aria-label="Active students by time window" className="mt-5 grid grid-cols-3 gap-2 border-t border-slate-100 pt-4">
            {[
              ['24h', fleet?.daily_active_users], ['7 days', fleet?.weekly_active_users], ['30 days', fleet?.monthly_active_users],
            ].map(([label, value]) => <div key={label} className="rounded-xl border border-slate-100 bg-slate-50 px-1.5 py-3 text-center">
              <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-500">{label}</dt><dd className="mt-1 break-words text-sm font-bold tabular-nums text-slate-900">{count(typeof value === 'number' ? value : null)}</dd>
            </div>)}
          </dl>
        </>}
      </MetricCard>
      <MetricCard title="Mission Duration" tone="bg-amber-50 text-orange-700" icon={<Clock3 className="size-6" aria-hidden />} badge="Flight Test Telemetry">
        {state.loading && !overview ? <TableLoading label="Loading session durations" /> : <>
          <LeadMetric label="Avg Flight Deck Session" value={timeSpent(mission?.average_flight_deck_session_seconds)} />
          <div className="mt-5 flex gap-3 rounded-2xl border border-amber-100 bg-amber-50/60 p-4 text-sm leading-6 text-slate-700"><Activity className="mt-1 size-4 shrink-0 text-orange-700" aria-hidden />
            <p>{mission?.average_mock_exam_seconds != null ? <>Mock exams averaged <strong>{timeSpent(mission.average_mock_exam_seconds)}</strong> across {count(mission.mock_exam_sample_count)} {mission.mock_exam_sample_count === 1 ? 'attempt' : 'attempts'} in this cohort window.</> : 'No recorded mock exam durations for this cohort window.'}</p>
          </div>
          {mission?.average_learning_session_seconds != null && <dl className="mt-2"><Measurement label="Average learning session" value={timeSpent(mission.average_learning_session_seconds)} /></dl>}
        </>}
      </MetricCard>
    </div>

    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,2.08fr)_minmax(0,1fr)] xl:gap-8">
      <section className={`${card} min-w-0 rounded-[1.3rem] p-5 sm:p-8`} aria-labelledby="growth-title">
        <header className="mb-7 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h3 id="growth-title" className="font-display text-[1.4rem] font-bold tracking-tight text-slate-950">Growth &amp; Telemetry Matrix</h3>
            <p className="mt-1 text-sm text-slate-600">Distribution of active aviation trainees across operational cohorts.</p>
          </div>
          <div role="group" aria-label="Telemetry view" className="inline-flex rounded-2xl border border-slate-200 bg-slate-100 p-1">
            {([['cohort', 'Cohort Window'], ['trajectory', 'Trajectory']] as const).map(([key, label]) => (
              <button key={key} type="button" aria-pressed={view === key} onClick={() => setView(key)} className={`rounded-xl px-3 py-2 text-sm font-semibold ${view === key ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600 hover:text-slate-950'}`}>
                {label}
              </button>
            ))}
          </div>
        </header>
        {state.loading ? <TableLoading label="Loading cohort telemetry" /> : points.some(({ value }) => value > 0)
          ? <ScoreLineChart points={points} title={trajectoryTitle} color="#1d4ed8" unit="" />
          : <div className="grid min-h-[280px] place-items-center rounded-xl border border-dashed border-slate-200 bg-slate-50 p-5 text-center"><Empty>{telemetry ? 'No activity in this series for the selected window.' : 'Telemetry is unavailable.'}</Empty></div>}
        <details className="mt-4 border-t border-slate-100 pt-3 text-sm">
          <summary className="cursor-pointer font-semibold text-slate-600 hover:text-blue-800">Chart settings</summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <Field label="Date window"><select className={inputClass} value={windowDays} onChange={(event) => setWindowDays(Number(event.target.value))}>
              {[7, 30, 90, 365].map((days) => <option key={days} value={days}>Last {days} days</option>)}
            </select></Field>
            <Field label="Group by"><select className={inputClass} value={granularity} onChange={(event) => setGranularity(event.target.value as AnalyticsGranularity)}>
              <option value="day">Day</option><option value="week">Week</option><option value="month">Month</option>
            </select></Field>
            {view === 'trajectory' && <Field label="Trajectory metric"><select className={inputClass} value={metric} onChange={(event) => setMetric(event.target.value as typeof metric)}>
              {series.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select></Field>}
          </div>
        </details>
      </section>
      <section className={`${card} rounded-[1.3rem] p-5 sm:p-8`} aria-labelledby="diagnostics-title">
        <header className="flex items-center justify-between gap-3">
          <div>
            <h3 id="diagnostics-title" className="font-display text-[1.4rem] font-bold tracking-tight text-slate-950">System Diagnostics</h3>
            <p className="mt-1 text-sm text-slate-600">Latest infrastructure health checks.</p>
          </div>
          <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-emerald-50 text-emerald-700"><Zap className="size-5" aria-hidden /></span>
        </header>
        {state.loading && !diagnostics ? <TableLoading label="Loading service diagnostics" /> : <ul className="mt-7 space-y-2.5">
          {services.map(([key, label, Icon]) => {
            const service = diagnostic(diagnostics?.[key]);
            const status = service?.status ?? 'unavailable';
            const timing = latency(key === 'backend_api' ? responseTime : service?.response_time_ms);
            return <li key={key} className="flex items-start gap-3 rounded-2xl border border-slate-100 bg-slate-50 p-3 sm:p-4">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600"><Icon className="size-5" aria-hidden /></span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-bold text-slate-900">{label}</p>
                  <span className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${statusTone(status)}`}>{statusLabel(status)}{timing && ` · ${timing}`}</span>
                </div>
                <p className="mt-1 text-xs leading-5 text-slate-600">{service?.detail ?? 'No diagnostic response available.'}</p>
                {service?.last_verified_at && <p className="text-xs text-slate-600">Last verified {date(service.last_verified_at)}</p>}
              </div>
            </li>;
          })}
        </ul>}
        {overview?.as_of && <p className="mt-4 text-xs text-slate-600">Checked {date(overview.as_of)}</p>}
      </section>
    </div>
  </section>;
}
