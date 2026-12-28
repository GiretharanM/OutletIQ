import { useEffect, useState } from 'react'
import { History, ShieldCheck, AlertCircle, CalendarClock, ChevronDown, ChevronUp } from 'lucide-react'
import { api } from '../api/client'
import { useApp } from '../context/AppContext'
import { LoadingState, ErrorState, EmptyState } from '../components/ErrorState'
import { VerificationBadge } from '../components/StatusBadge'
import { formatDate, formatTime, formatINR } from '../utils/format'

export default function VisitHistoryPage({ onOpenOutlet }) {
  const { selectedBdm } = useApp()
  const [tab, setTab] = useState('new') // new | historical
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [expanded, setExpanded] = useState(null)

  const load = async () => {
    if (!selectedBdm) return
    setLoading(true)
    setError(null)
    try {
      const res = await api.getVisitHistory({ bdm_code: selectedBdm.code, limit: 100 })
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

  if (loading) return <LoadingState message="Loading visit history..." />
  if (error) return <ErrorState message={error} onRetry={load} />
  if (!data) return null

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">Visit History</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Newly verified app visits are kept strictly separate from legacy CSV logs.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex bg-slate-200/70 p-1 rounded-2xl">
        <button
          onClick={() => setTab('new')}
          className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 ${
            tab === 'new' ? 'bg-white text-navy-900 shadow-sm' : 'text-slate-600'
          }`}
        >
          <ShieldCheck className="w-4 h-4 text-emerald-600" />
          App Visits ({data.new_visits.length})
        </button>
        <button
          onClick={() => setTab('historical')}
          className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 ${
            tab === 'historical' ? 'bg-white text-navy-900 shadow-sm' : 'text-slate-600'
          }`}
        >
          <CalendarClock className="w-4 h-4 text-slate-500" />
          Legacy CSV ({data.historical_visits.length})
        </button>
      </div>

      {tab === 'new' ? (
        data.new_visits.length === 0 ? (
          <EmptyState
            icon={History}
            title="No new app visits completed yet"
            subtitle="Complete a guided visit to see verified GPS evidence, checklist answers, and outcomes here."
          />
        ) : (
          <div className="space-y-3">
            {data.new_visits.map((v) => {
              const isOpen = expanded === v.id
              return (
                <div key={v.id} className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
                  <div className="flex items-start justify-between gap-2">
                    <button onClick={() => onOpenOutlet(v.outlet_code)} className="text-left">
                      <p className="text-sm font-bold text-slate-900 hover:text-blue-600">
                        {v.outlet_name} <span className="font-mono text-xs text-slate-400">({v.outlet_code})</span>
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {formatDate(v.completed_at)} · {formatTime(v.started_at)} · {v.duration_mins || 1} min · Method: {v.confirmation_method}
                      </p>
                    </button>
                    <VerificationBadge status={v.verification_status} size="xs" />
                  </div>

                  <div className="mt-2.5 flex flex-wrap gap-2 text-xs text-slate-700">
                    {v.business_challenge && (
                      <span className="px-2 py-0.5 rounded-lg bg-slate-100">{v.business_challenge}</span>
                    )}
                    {v.payment_collected > 0 && (
                      <span className="px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 font-semibold tabular-nums">
                        Collected {formatINR(v.payment_collected, false)}
                      </span>
                    )}
                    {v.next_order_amount > 0 && (
                      <span className="px-2 py-0.5 rounded-lg bg-blue-50 text-blue-700 font-semibold tabular-nums">
                        Order {formatINR(v.next_order_amount, false)}
                      </span>
                    )}
                  </div>

                  <button
                    onClick={() => setExpanded(isOpen ? null : v.id)}
                    className="mt-3 text-[11px] font-semibold text-blue-600 inline-flex items-center gap-1"
                  >
                    {isOpen ? 'Hide verification & checklist' : 'Show verification evidence & checklist'}
                    {isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>

                  {isOpen && (
                    <div className="mt-3 pt-3 border-t border-slate-100 space-y-2.5 text-xs">
                      {v.verification_evidence && (
                        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-600">
                          <p className="font-bold text-slate-800 mb-1">Verification Evidence</p>
                          <p>{v.verification_evidence.explanation}</p>
                        </div>
                      )}
                      {v.checklist?.length > 0 && (
                        <div className="space-y-1">
                          <p className="font-bold text-slate-800">Checklist</p>
                          {v.checklist.map((c) => (
                            <div key={c.question_key} className="flex items-start justify-between gap-2 text-[11px] py-1 border-b border-slate-100 last:border-0">
                              <span className="text-slate-700">{c.question_text}</span>
                              <span className="font-bold uppercase shrink-0 text-slate-900">{c.answer || '—'}</span>
                            </div>
                          ))}
                        </div>
                      )}
                      {v.notes && <p className="text-slate-600"><strong>Notes:</strong> {v.notes}</p>}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )
      ) : (
        <div className="space-y-2.5">
          <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-2xl p-3 text-xs text-amber-900">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>
              Legacy records imported from <code className="font-mono">visit-log.csv</code> (May–Jul 2026). None have GPS verification. Showing latest 100 entries.
            </span>
          </div>
          {data.historical_visits.map((hv) => (
            <div key={hv.visit_id} className="bg-white border border-slate-200 rounded-2xl p-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <button onClick={() => onOpenOutlet(hv.outlet_code)} className="font-bold text-slate-900 hover:text-blue-600 text-left">
                  {hv.outlet_name} <span className="font-mono text-[11px] text-slate-400">({hv.outlet_code})</span>
                </button>
                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-semibold">
                  Legacy (Unverified)
                </span>
              </div>
              <div className="flex items-center gap-2 mt-1 text-[11px] text-slate-500 flex-wrap">
                <span>{formatDate(hv.visit_date)} · {hv.check_in_time || 'No time'}</span>
                <span>•</span>
                <span>{hv.duration_mins ? `${hv.duration_mins} min` : 'No duration'}</span>
                <span>•</span>
                <span className="font-medium text-slate-700">{hv.purpose}</span>
                {hv.remarks && (
                  <>
                    <span>•</span>
                    <span>{hv.remarks}</span>
                  </>
                )}
                {hv.is_same_day_repeat && (
                  <span className="text-rose-600 font-semibold">Same-day repeat</span>
                )}
                {hv.is_cross_territory && (
                  <span className="text-amber-700 font-semibold">Cross-territory</span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
