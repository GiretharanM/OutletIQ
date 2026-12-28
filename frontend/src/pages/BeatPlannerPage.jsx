import { useEffect, useState } from 'react'
import { Route, Sparkles, Navigation, Trash2, CheckCircle2, Plus, Clock } from 'lucide-react'
import { api } from '../api/client'
import { useApp } from '../context/AppContext'
import { LoadingState, ErrorState, EmptyState } from '../components/ErrorState'
import { HealthBadge, PriorityBadge } from '../components/StatusBadge'
import { formatINR } from '../utils/format'

export default function BeatPlannerPage({ onOpenOutlet, onStartVisit }) {
  const { selectedBdm, showToast } = useApp()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  const load = async () => {
    if (!selectedBdm) return
    setLoading(true)
    setError(null)
    try {
      const res = await api.getBeatPlan(selectedBdm.code)
      setData(res)
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [selectedBdm?.code])

  const handleAutoFill = async () => {
    setBusy(true)
    try {
      const res = await api.autoFillBeat(selectedBdm.code, 6)
      showToast(`Added ${res.added} high-priority outlets to today's beat`)
      await load()
    } catch (e) {
      showToast(e.message, 'error')
    } finally {
      setBusy(false)
    }
  }

  const handleAdd = async (outletCode) => {
    try {
      await api.addBeatOutlet(selectedBdm.code, outletCode)
      showToast(`Added ${outletCode} to beat`)
      load()
    } catch (e) {
      showToast(e.message, 'error')
    }
  }

  const handleRemove = async (beatId) => {
    try {
      await api.removeBeatOutlet(beatId)
      showToast('Removed from beat')
      load()
    } catch (e) {
      showToast(e.message, 'error')
    }
  }

  if (loading) return <LoadingState message="Loading today's beat plan..." />
  if (error) return <ErrorState message={error} onRetry={load} />
  if (!data) return null

  const doneCount = data.planned.filter((p) => p.status === 'completed').length

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">Daily Beat Planner</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {data.plan_date} · {doneCount} of {data.planned.length} planned visits completed
          </p>
        </div>
        <button
          disabled={busy}
          onClick={handleAutoFill}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm disabled:opacity-60"
        >
          <Sparkles className="w-4 h-4" />
          {busy ? 'Planning...' : 'Auto-Fill Top 6 Priorities'}
        </button>
      </div>

      {/* Today's Queue */}
      <section className="space-y-2.5">
        <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-500">Today's Visit Queue</h2>
        {data.planned.length === 0 ? (
          <EmptyState
            icon={Route}
            title="No outlets queued for today yet"
            subtitle="Tap 'Auto-Fill Top 6 Priorities' to build a smart beat based on inactivity, decline, and visit gaps."
            action={
              <button
                onClick={handleAutoFill}
                className="px-4 py-2 rounded-xl bg-navy-900 text-white text-xs font-bold"
              >
                Build Smart Beat
              </button>
            }
          />
        ) : (
          <div className="space-y-2.5">
            {data.planned.map((item, idx) => {
              const o = item.outlet
              const completed = item.status === 'completed'
              return (
                <div
                  key={item.id}
                  className={`bg-white border rounded-2xl p-4 shadow-sm flex flex-col sm:flex-row sm:items-center gap-3 ${
                    completed ? 'border-emerald-200 bg-emerald-50/30' : 'border-slate-200'
                  }`}
                >
                  <div className="flex items-start gap-3 flex-1 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center font-extrabold text-xs shrink-0 ${
                        completed
                          ? 'bg-emerald-600 text-white'
                          : 'bg-navy-900 text-white'
                      }`}
                    >
                      {completed ? <CheckCircle2 className="w-4 h-4" /> : idx + 1}
                    </div>
                    <div className="min-w-0 flex-1">
                      <button onClick={() => onOpenOutlet(o.code)} className="text-left group">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-bold text-slate-900 group-hover:text-blue-600">{o.name}</span>
                          <span className="font-mono text-[11px] text-slate-500">{o.code}</span>
                          <PriorityBadge score={o.priority_score} band={o.priority_band} />
                        </div>
                      </button>
                      <div className="flex items-center gap-2 mt-1 flex-wrap text-[11px] text-slate-500">
                        <HealthBadge health={o.health} size="xs" />
                        <span className="tabular-nums">
                          Last: {o.last_available_value !== null ? formatINR(o.last_available_value) : 'No data'}
                        </span>
                        {item.status === 'in_progress' && (
                          <span className="inline-flex items-center gap-1 text-blue-600 font-semibold">
                            <Clock className="w-3 h-3" /> In progress
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-600 mt-1.5 line-clamp-1">{o.recommended_action}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 sm:shrink-0">
                    {!completed && (
                      <button
                        onClick={() => onStartVisit(o.code)}
                        className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-bold"
                      >
                        <Navigation className="w-3.5 h-3.5" /> Start Visit
                      </button>
                    )}
                    <button
                      onClick={() => handleRemove(item.id)}
                      className="p-2.5 rounded-xl border border-slate-200 text-slate-400 hover:text-rose-600 hover:border-rose-200"
                      title="Remove from beat"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </section>

      {/* Suggested Outlets */}
      <section className="space-y-2.5">
        <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-500">
          Recommended High-Priority Additions
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {data.suggested.slice(0, 8).map((o) => (
            <div key={o.code} className="bg-white border border-slate-200 rounded-2xl p-3.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <button onClick={() => onOpenOutlet(o.code)} className="text-left">
                  <p className="text-sm font-bold text-slate-900 truncate">{o.name}</p>
                  <p className="text-[11px] text-slate-500 flex items-center gap-1.5 mt-0.5">
                    <span className="font-mono">{o.code}</span>
                    <span>•</span>
                    <span>{o.health}</span>
                    <span>•</span>
                    <span className="font-bold text-rose-600">Score {o.priority_score}</span>
                  </p>
                </button>
              </div>
              <button
                onClick={() => handleAdd(o.code)}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-blue-50 border border-blue-200 text-blue-700 text-xs font-bold hover:bg-blue-100 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
