import { useEffect, useState } from 'react'
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts'
import {
  ShieldCheck,
  Database,
  Sliders,
  Info,
  CheckCircle2,
  Save,
} from 'lucide-react'
import { api } from '../api/client'
import { useApp } from '../context/AppContext'
import { LoadingState, ErrorState } from '../components/ErrorState'
import { VerificationBadge } from '../components/StatusBadge'
import { formatINR, formatMonth } from '../utils/format'

export default function ManagementPage() {
  const { showToast } = useApp()
  const [overview, setOverview] = useState(null)
  const [dq, setDq] = useState(null)
  const [weights, setWeights] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [savingW, setSavingW] = useState(false)

  const load = async () => {
    setLoading(true)
    setError(null)
    try {
      const [ov, dqRes] = await Promise.all([
        api.getManagementOverview(),
        api.getDataQuality(),
      ])
      setOverview(ov)
      setDq(dqRes.logs)
      setWeights(ov.weights)
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  const saveWeights = async () => {
    setSavingW(true)
    try {
      await api.updateWeights(weights)
      showToast('Priority weights updated — all scores recalculated')
      load()
    } catch (e) {
      showToast(e.message, 'error')
    } finally {
      setSavingW(false)
    }
  }

  if (loading) return <LoadingState message="Loading management overview..." />
  if (error) return <ErrorState message={error} onRetry={load} />
  if (!overview) return null

  const s = overview.summary
  const ctx = overview.dataset_context
  const trendData = overview.billing_trends.map((b) => ({
    ...b,
    label: formatMonth(b.month),
    valueCr: Number((b.total_value / 10000000).toFixed(2)),
  }))

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-bold uppercase tracking-wider text-blue-600">Management Visibility</p>
        <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 mt-0.5">
          Tamil Nadu Distribution Overview
        </h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Derived from live SQLite records and actual CSV datasets ({formatMonth(ctx.months[0])} – {formatMonth(ctx.latest_month)}).
        </p>
      </div>

      {/* Honesty Banner */}
      <div className="bg-blue-50 border border-blue-200 rounded-2xl p-3.5 text-xs text-blue-900 flex items-start gap-2.5">
        <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
        <p>
          <strong>Legacy vs Verified:</strong> Historical visits from <code className="font-mono">visit-log.csv</code> ({s.historical_visits_total.toLocaleString('en-IN')}) are shown separately from newly completed app visits ({s.new_visits_completed}).
        </p>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: 'Total Outlets', val: s.total_outlets, sub: `${s.total_bdms} BDMs` },
          { label: `Active Billing (${formatMonth(ctx.latest_month)})`, val: s.active_billing_outlets, sub: `${Math.round((s.active_billing_outlets / Math.max(1, s.total_outlets)) * 100)}% of base`, color: 'text-emerald-700' },
          { label: 'Inactive Outlets', val: s.inactive_outlets, sub: `${s.inactive_covered_by_new_visits} visited in app`, color: 'text-rose-700' },
          { label: 'High-Priority Coverage', val: `${s.high_priority_covered_by_new_visits}/${s.high_priority_outlets}`, sub: 'New app visits only', color: 'text-blue-700' },
          { label: 'New App Visits', val: s.new_visits_completed, sub: `${s.new_visits_verified} Verified` },
          { label: 'Legacy CSV Visits', val: s.historical_visits_total.toLocaleString('en-IN'), sub: 'Unverified history' },
          { label: 'Follow-ups Completed', val: `${s.followups_done}/${s.followups_total}`, sub: 'From app visits' },
          { label: 'Location Risk', val: s.colocated_outlets, sub: `Co-located · ${s.missing_coords_outlets} no GPS`, color: 'text-amber-700' },
        ].map((k) => (
          <div key={k.label} className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
            <p className="text-[11px] font-semibold text-slate-500">{k.label}</p>
            <p className={`text-2xl font-extrabold tabular-nums mt-1 ${k.color || 'text-slate-900'}`}>{k.val}</p>
            <p className="text-[11px] text-slate-400 mt-0.5">{k.sub}</p>
          </div>
        ))}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
          <h2 className="text-sm font-extrabold text-slate-900 mb-1">6-Month Billing Value & Active Outlets</h2>
          <p className="text-[11px] text-slate-500 mb-3">Bars: Billing value (₹ Cr) · Line: Actively billing outlets</p>
          <div className="w-full h-64">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={trendData} margin={{ top: 10, right: 12, left: -8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis yAxisId="left" tickFormatter={(v) => `₹${v}Cr`} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11, fill: '#2563EB' }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(value, name) =>
                    name === 'total_value' ? [formatINR(value), 'Billing Value'] : [value, 'Active Outlets']
                  }
                />
                <Bar yAxisId="left" dataKey="total_value" fill="#1E3A5F" radius={[6, 6, 0, 0]} maxBarSize={42} />
                <Line yAxisId="right" type="monotone" dataKey="active_outlets" stroke="#2563EB" strokeWidth={2.5} dot={{ r: 4 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Visit Verification Breakdown */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
          <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5 mb-3">
            <ShieldCheck className="w-4 h-4 text-emerald-600" /> Verification Status (New Visits)
          </h2>
          <div className="space-y-2.5">
            {overview.verification_breakdown.map((v) => (
              <div key={v.status} className="flex items-center justify-between gap-2 text-xs py-1.5 border-b border-slate-100 last:border-0">
                <VerificationBadge status={v.status} size="xs" />
                <span className="font-extrabold tabular-nums text-slate-900">{v.count}</span>
              </div>
            ))}
          </div>
          {s.new_visits_completed === 0 && (
            <p className="text-[11px] text-slate-400 mt-4 leading-relaxed">
              No new visits completed yet. Switch to a BDM profile and finish a guided visit to see live verification stats.
            </p>
          )}
        </div>
      </div>

      {/* Territory-wise Table */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100">
          <h2 className="text-sm font-extrabold text-slate-900">Territory & BDM Coverage</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 font-semibold">Territory / BDM</th>
                <th className="px-3 py-3 font-semibold text-right">Outlets</th>
                <th className="px-3 py-3 font-semibold text-right">Billing ({formatMonth(ctx.latest_month)})</th>
                <th className="px-3 py-3 font-semibold text-right">Inactive</th>
                <th className="px-3 py-3 font-semibold text-right">High Prio</th>
                <th className="px-3 py-3 font-semibold text-right">Value ({formatMonth(ctx.latest_month)})</th>
                <th className="px-3 py-3 font-semibold text-right">New Visits</th>
                <th className="px-3 py-3 font-semibold text-right">Legacy Visits</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {overview.territory_stats.map((t) => (
                <tr key={t.bdm_code} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <p className="font-bold text-slate-900">{t.territory}</p>
                    <p className="text-[11px] text-slate-500">{t.bdm_name} · {t.bdm_code}</p>
                  </td>
                  <td className="px-3 py-3 text-right font-semibold">{t.total_outlets}</td>
                  <td className="px-3 py-3 text-right font-semibold text-emerald-700">{t.active_billing}</td>
                  <td className="px-3 py-3 text-right text-rose-700 font-semibold">{t.inactive_outlets}</td>
                  <td className="px-3 py-3 text-right font-semibold">{t.high_priority_outlets}</td>
                  <td className="px-3 py-3 text-right font-semibold">{formatINR(t.latest_billing_value)}</td>
                  <td className="px-3 py-3 text-right font-bold text-blue-700">
                    {t.new_visits_completed} ({t.new_visits_verified} verified)
                  </td>
                  <td className="px-3 py-3 text-right text-slate-500">{t.historical_visits_total}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Configurable Priority Weights + Data Quality Audit */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
              <Sliders className="w-4 h-4 text-blue-600" /> Configurable Priority Weights
            </h2>
            <span className="text-xs font-bold text-slate-500 tabular-nums">
              Total: {weights ? Object.values(weights).reduce((a, b) => a + Number(b), 0) : 100}
            </span>
          </div>
          {weights && (
            <div className="space-y-3 text-xs">
              {[
                { key: 'inactivity', label: 'Inactivity (no billing in latest month)' },
                { key: 'billing_decline', label: 'Billing Decline (MoM drop / irregularity)' },
                { key: 'visit_gap', label: 'Visit Gap (days since last visit)' },
                { key: 'historical_potential', label: 'Historical Sales Potential' },
              ].map((w) => (
                <div key={w.key}>
                  <div className="flex justify-between mb-1">
                    <span className="font-medium text-slate-700">{w.label}</span>
                    <span className="font-extrabold text-navy-900 tabular-nums">{weights[w.key]} pts</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="60"
                    step="5"
                    value={weights[w.key]}
                    onChange={(e) => setWeights({ ...weights, [w.key]: Number(e.target.value) })}
                    className="w-full accent-blue-600"
                  />
                </div>
              ))}
              <button
                disabled={savingW}
                onClick={saveWeights}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-navy-900 hover:bg-navy-800 text-white font-bold text-xs disabled:opacity-60"
              >
                <Save className="w-4 h-4" />
                {savingW ? 'Saving...' : 'Save Weights & Recalculate Scores'}
              </button>
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
          <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5 mb-3">
            <Database className="w-4 h-4 text-blue-600" /> CSV Data Quality & Cleaning Log
          </h2>
          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {dq?.map((log) => (
              <div key={log.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-800 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    {log.metric}
                  </span>
                  <span className="font-mono font-bold text-navy-900 tabular-nums">{log.count}</span>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">{log.dataset} — {log.details}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
