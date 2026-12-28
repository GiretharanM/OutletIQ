import { useEffect, useState } from 'react'
import { CheckSquare, Clock, AlertCircle, CheckCircle2, Calendar, IndianRupee } from 'lucide-react'
import { api } from '../api/client'
import { useApp } from '../context/AppContext'
import { LoadingState, ErrorState, EmptyState } from '../components/ErrorState'
import { formatDate, formatINR } from '../utils/format'

export default function FollowupsPage({ onOpenOutlet }) {
  const { selectedBdm, showToast } = useApp()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [statusFilter, setStatusFilter] = useState('open')

  const load = async () => {
    if (!selectedBdm) return
    setLoading(true)
    setError(null)
    try {
      const res = await api.getFollowups({ bdm_code: selectedBdm.code, status: statusFilter })
      setData(res)
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [selectedBdm?.code, statusFilter])

  const updateStatus = async (id, nextStatus) => {
    try {
      await api.updateFollowup(id, { status: nextStatus })
      showToast(nextStatus === 'done' ? 'Follow-up marked complete' : `Updated to ${nextStatus.replace('_', ' ')}`)
      load()
    } catch (e) {
      showToast(e.message, 'error')
    }
  }

  if (loading) return <LoadingState message="Loading follow-up tracker..." />
  if (error) return <ErrorState message={error} onRetry={load} />
  if (!data) return null

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">Action & Follow-up Tracker</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Overdue and open commitments created from completed field visits.
        </p>
      </div>

      {/* Filter pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        {[
          { id: 'open', label: `Open (${data.summary.pending + data.summary.in_progress})` },
          { id: 'pending', label: 'Pending' },
          { id: 'in_progress', label: 'In Progress' },
          { id: 'done', label: 'Completed' },
          { id: 'all', label: 'All' },
        ].map((f) => (
          <button
            key={f.id}
            onClick={() => setStatusFilter(f.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold border whitespace-nowrap transition ${
              statusFilter === f.id
                ? 'bg-navy-900 text-white border-navy-900'
                : 'bg-white text-slate-600 border-slate-200'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {data.followups.length === 0 ? (
        <EmptyState
          icon={CheckSquare}
          title={statusFilter === 'open' ? 'All caught up!' : 'No follow-ups in this view'}
          subtitle="Any agreed action, support promise, next order, or follow-up date saved during a guided visit automatically appears here."
        />
      ) : (
        <div className="space-y-3">
          {data.followups.map((fu) => (
            <div
              key={fu.id}
              className={`bg-white border rounded-2xl p-4 shadow-sm space-y-2.5 ${
                fu.is_overdue
                  ? 'border-rose-300 bg-rose-50/20'
                  : fu.status === 'done'
                  ? 'border-emerald-200 bg-emerald-50/20'
                  : 'border-slate-200'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <button
                    onClick={() => onOpenOutlet(fu.outlet_code)}
                    className="text-sm font-bold text-slate-900 hover:text-blue-600 text-left"
                  >
                    {fu.outlet_name} <span className="font-mono text-xs text-slate-400">({fu.outlet_code})</span>
                  </button>
                  <p className="text-xs font-semibold text-slate-800 mt-1">{fu.action_text}</p>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold capitalize shrink-0 ${
                    fu.status === 'done'
                      ? 'bg-emerald-100 text-emerald-700'
                      : fu.is_overdue
                      ? 'bg-rose-100 text-rose-700'
                      : fu.status === 'in_progress'
                      ? 'bg-blue-100 text-blue-700'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {fu.is_overdue && fu.status !== 'done' ? 'Overdue' : fu.status.replace('_', ' ')}
                </span>
              </div>

              <div className="flex flex-wrap gap-2 text-[11px] text-slate-600">
                {fu.due_date && (
                  <span className="inline-flex items-center gap-1 bg-slate-100 px-2 py-0.5 rounded-lg">
                    <Calendar className="w-3 h-3" /> Due {formatDate(fu.due_date)}
                  </span>
                )}
                {fu.pending_collection > 0 && (
                  <span className="inline-flex items-center gap-1 bg-amber-50 text-amber-800 px-2 py-0.5 rounded-lg tabular-nums">
                    <IndianRupee className="w-3 h-3" /> Pending {formatINR(fu.pending_collection, false)}
                  </span>
                )}
                {fu.next_order_follow_up && (
                  <span className="bg-blue-50 text-blue-700 px-2 py-0.5 rounded-lg font-medium">
                    Order: {fu.next_order_follow_up}
                  </span>
                )}
                {fu.support_promised && (
                  <span className="bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded-lg">
                    Support: {fu.support_promised}
                  </span>
                )}
              </div>

              {fu.status !== 'done' ? (
                <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                  {fu.status === 'pending' && (
                    <button
                      onClick={() => updateStatus(fu.id, 'in_progress')}
                      className="flex-1 inline-flex items-center justify-center gap-1 py-2 rounded-xl border border-blue-200 bg-blue-50 text-blue-700 text-xs font-bold hover:bg-blue-100"
                    >
                      <Clock className="w-3.5 h-3.5" /> Start
                    </button>
                  )}
                  <button
                    onClick={() => updateStatus(fu.id, 'done')}
                    className="flex-1 inline-flex items-center justify-center gap-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Mark Done
                  </button>
                </div>
              ) : (
                <div className="flex items-center justify-between pt-2 border-t border-emerald-100 text-[11px] text-emerald-700">
                  <span>Completed {formatDate(fu.completed_at)}</span>
                  <button onClick={() => updateStatus(fu.id, 'pending')} className="text-slate-500 hover:underline">
                    Reopen
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
