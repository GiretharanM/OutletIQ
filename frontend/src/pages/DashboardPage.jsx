import { useEffect, useState, useMemo } from 'react'
import {
  Play,
  Store,
  CheckCircle2,
  AlertTriangle,
  TrendingDown,
  CalendarCheck,
  ClipboardList,
  Search,
  Info,
  Route,
  ArrowRight,
} from 'lucide-react'
import { api } from '../api/client'
import { useApp } from '../context/AppContext'
import { LoadingState, ErrorState } from '../components/ErrorState'
import PriorityCard from '../components/PriorityCard'
import { formatMonth, formatDate } from '../utils/format'

export default function DashboardPage({ onNavigate, onOpenOutlet, onStartVisit }) {
  const { selectedBdm, setActiveVisitId, showToast } = useApp()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')

  const load = async () => {
    if (!selectedBdm) return
    setLoading(true)
    setError(null)
    try {
      const res = await api.getDashboard(selectedBdm.code)
      setData(res)
      if (res.active_visit) {
        setActiveVisitId(res.active_visit.id)
      }
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [selectedBdm?.code])

  const filteredOutlets = useMemo(() => {
    if (!data?.priority_outlets) return []
    return data.priority_outlets.filter((o) => {
      const q = search.trim().toLowerCase()
      const matchesQ =
        !q ||
        o.name.toLowerCase().includes(q) ||
        o.code.toLowerCase().includes(q) ||
        o.territory.toLowerCase().includes(q)
      if (!matchesQ) return false
      if (filter === 'all') return true
      if (filter === 'high') return o.priority_band === 'High'
      if (filter === 'inactive') return o.health === 'Inactive'
      if (filter === 'declining') return o.billing_trend === 'down' || o.billing_trend === 'dropped'
      if (filter === 'at_risk') return o.health === 'At Risk'
      return true
    })
  }, [data, search, filter])

  const handleAddBeat = async (outletCode) => {
    try {
      const res = await api.addBeatOutlet(selectedBdm.code, outletCode)
      showToast(res.duplicate ? `${outletCode} is already in today's beat` : `Added ${outletCode} to today's beat`)
      load()
    } catch (e) {
      showToast(e.message, 'error')
    }
  }

  if (loading) return <LoadingState message="Building your daily sales brief..." />
  if (error) return <ErrorState message={error} onRetry={load} />
  if (!data) return null

  const m = data.metrics
  const ctx = data.dataset_context

  const kpis = [
    { label: 'Assigned Outlets', value: m.total_assigned, icon: Store, color: 'text-slate-900', bg: 'bg-slate-100' },
    { label: `Active Billing (${formatMonth(ctx.latest_month)})`, value: m.active_billing, icon: CheckCircle2, color: 'text-emerald-700', bg: 'bg-emerald-50' },
    { label: 'Inactive Outlets', value: m.inactive_outlets, icon: AlertTriangle, color: 'text-rose-700', bg: 'bg-rose-50' },
    { label: 'Declining / Stopped', value: m.declining_outlets, icon: TrendingDown, color: 'text-amber-700', bg: 'bg-amber-50' },
    { label: 'Planned Today', value: `${m.planned_completed_today}/${m.planned_visits_today}`, icon: Route, color: 'text-blue-700', bg: 'bg-blue-50' },
    { label: 'Pending Follow-ups', value: m.pending_followups, icon: ClipboardList, color: 'text-navy-700', bg: 'bg-indigo-50' },
  ]

  return (
    <div className="space-y-5">
      {/* Header & Primary Action */}
      <div className="bg-navy-900 text-white rounded-3xl p-5 sm:p-6 shadow-md relative overflow-hidden">
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-300">
              {data.bdm.territory} Territory · {data.bdm.code}
            </p>
            <h1 className="text-2xl sm:text-3xl font-extrabold mt-1">
              Hello, {data.bdm.name.split(' ')[0]}
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 mt-1.5 max-w-xl">
              <strong className="text-white">{data.all_outlet_summary.high} high-priority</strong> outlets need attention based on{' '}
              {formatMonth(ctx.prev_month)} vs {formatMonth(ctx.latest_month)} billing and visit gaps.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
            <button
              onClick={() => onNavigate('beat')}
              className="inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl bg-blue-600 hover:bg-blue-500 active:scale-[0.98] text-white font-bold text-sm shadow-lg shadow-blue-950/50 transition"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Start Today's Visits</span>
            </button>
          </div>
        </div>

        {/* Active Visit Resume Banner */}
        {data.active_visit && (
          <div className="mt-4 pt-4 border-t border-white/15 flex items-center justify-between gap-3">
            <div className="text-xs text-emerald-300 font-medium">
              Active visit in progress at <strong className="text-white">{data.active_visit.outlet_code}</strong> ·{' '}
              <span>{data.active_visit.verification_status}</span>
            </div>
            <button
              onClick={() => {
                setActiveVisitId(data.active_visit.id)
                onNavigate('visit')
              }}
              className="inline-flex items-center gap-1 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 rounded-lg shrink-0"
            >
              Resume <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Dataset honesty notice */}
      <div className="flex items-start gap-2.5 bg-blue-50/80 border border-blue-200/80 rounded-2xl px-4 py-3 text-xs text-blue-900">
        <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          Analytics use the actual CSV dataset: latest billing month is <strong>{formatMonth(ctx.latest_month)}</strong> and visit-gap calculations anchor to{' '}
          <strong>{formatDate(ctx.reference_date)}</strong>. Historical visits logged in {formatMonth(ctx.latest_month)}:{' '}
          <strong>{m.historical_visits_latest_month}</strong> (legacy, unverified). Newly verified app visits:{' '}
          <strong>{m.new_verified_visits}</strong>.
        </p>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {kpis.map((k) => {
          const Icon = k.icon
          return (
            <div key={k.label} className="bg-white border border-slate-200 rounded-2xl p-3.5 shadow-sm">
              <div className={`w-8 h-8 rounded-xl ${k.bg} flex items-center justify-center mb-2`}>
                <Icon className={`w-4 h-4 ${k.color}`} />
              </div>
              <p className={`text-2xl font-extrabold tabular-nums leading-none ${k.color}`}>{k.value}</p>
              <p className="text-[11px] font-medium text-slate-500 mt-1.5 leading-tight">{k.label}</p>
            </div>
          )
        })}
      </div>

      {/* Prioritized Outlet List */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">Top Prioritized Outlets</h2>
            <p className="text-xs text-slate-500">
              Ranked by Inactivity ({data.weights.inactivity}), Billing Decline ({data.weights.billing_decline}), Visit Gap ({data.weights.visit_gap}), and Potential ({data.weights.historical_potential}).
            </p>
          </div>
          <button
            onClick={() => onNavigate('outlets')}
            className="inline-flex items-center gap-1 text-xs font-bold text-blue-600 hover:text-blue-700 self-start sm:self-auto"
          >
            View all {m.total_assigned} outlets <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Search & Filter chips */}
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search outlet name or code..."
              className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
            />
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {[
              { id: 'all', label: 'All Top' },
              { id: 'high', label: 'High Priority' },
              { id: 'inactive', label: 'Inactive' },
              { id: 'declining', label: 'Declining' },
              { id: 'at_risk', label: 'At Risk' },
            ].map((chip) => (
              <button
                key={chip.id}
                onClick={() => setFilter(chip.id)}
                className={`px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap border transition ${
                  filter === chip.id
                    ? 'bg-navy-900 text-white border-navy-900'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>
        </div>

        {filteredOutlets.length === 0 ? (
          <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-8 text-center text-xs text-slate-500">
            No outlets match this filter in your top prioritized list.{' '}
            <button onClick={() => onNavigate('outlets')} className="text-blue-600 font-semibold underline">
              Search all {m.total_assigned} outlets
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredOutlets.map((o) => (
              <PriorityCard
                key={o.code}
                outlet={o}
                onOpen={onOpenOutlet}
                onStartVisit={onStartVisit}
                onAddBeat={handleAddBeat}
                showBeatButton
              />
            ))}
          </div>
        )}
      </section>

      {/* Secondary quick strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button
          onClick={() => onNavigate('followups')}
          className="flex items-center justify-between p-4 bg-white border border-slate-200 rounded-2xl hover:border-blue-300 transition text-left"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 flex items-center justify-center">
              <CalendarCheck className="w-5 h-5 text-indigo-600" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900">Action & Follow-up Tracker</p>
              <p className="text-xs text-slate-500">{m.pending_followups} open action(s) from visits</p>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-400" />
        </button>

        <button
          onClick={() => onNavigate('history')}
          className="flex items-center justify-between p-4 bg-white border border-slate-200 rounded-2xl hover:border-blue-300 transition text-left"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 flex items-center justify-center">
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900">Visit History & Evidence</p>
              <p className="text-xs text-slate-500">{m.new_verified_visits} verified · {m.historical_visits_latest_month} legacy ({formatMonth(ctx.latest_month)})</p>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-400" />
        </button>
      </div>
    </div>
  )
}
