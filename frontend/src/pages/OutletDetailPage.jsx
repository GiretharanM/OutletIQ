import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  Navigation,
  Phone,
  User,
  MapPin,
  QrCode,
  Sparkles,
  AlertTriangle,
  HelpCircle,
  CheckCircle2,
  CalendarClock,
  Info,
  Edit3,
  Plus,
  X,
} from 'lucide-react'
import { api } from '../api/client'
import { useApp } from '../context/AppContext'
import { LoadingState, ErrorState } from '../components/ErrorState'
import { HealthBadge, PriorityBadge, VerificationBadge } from '../components/StatusBadge'
import BillingChart from '../components/BillingChart'
import { formatINR, formatMonth, formatDate } from '../utils/format'

export default function OutletDetailPage({ outletCode, onBack, onStartVisit }) {
  const { selectedBdm, showToast } = useApp()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [showQr, setShowQr] = useState(false)
  const [showCoordEdit, setShowCoordEdit] = useState(false)
  const [latInput, setLatInput] = useState('')
  const [lngInput, setLngInput] = useState('')
  const [savingCoords, setSavingCoords] = useState(false)

  const load = async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await api.getOutletDetail(outletCode)
      setData(res)
      setLatInput(res.outlet.latitude ?? '')
      setLngInput(res.outlet.longitude ?? '')
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [outletCode])

  const handleSaveCoords = async (e) => {
    e.preventDefault()
    setSavingCoords(true)
    try {
      await api.updateOutletCoords(outletCode, parseFloat(latInput), parseFloat(lngInput))
      showToast('Outlet coordinates saved (marked as manually configured)')
      setShowCoordEdit(false)
      load()
    } catch (err) {
      showToast(err.message, 'error')
    } finally {
      setSavingCoords(false)
    }
  }

  const handleAddBeat = async () => {
    if (!selectedBdm) return
    try {
      const res = await api.addBeatOutlet(selectedBdm.code, outletCode)
      showToast(res.duplicate ? 'Already in today’s beat' : 'Added to today’s beat')
    } catch (e) {
      showToast(e.message, 'error')
    }
  }

  if (loading) return <LoadingState message="Preparing outlet business review..." />
  if (error) return <ErrorState message={error} onRetry={load} />
  if (!data) return null

  const o = data.outlet
  const rev = data.business_review
  const bdm = data.bdm
  const ctx = data.dataset_context
  const bd = o.priority_breakdown

  return (
    <div className="space-y-4">
      {/* Back button */}
      <button
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="w-4 h-4" /> Back
      </button>

      {/* Outlet Header Card */}
      <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">{o.name}</h1>
              <span className="font-mono text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded-lg">{o.code}</span>
            </div>
            <p className="text-xs text-slate-500 mt-1 flex items-center gap-2 flex-wrap">
              <span>{o.outlet_type || 'Unspecified Type'}</span>
              <span className="text-slate-300">•</span>
              <span>{o.territory} {o.town_raw && o.town_raw !== o.territory ? `(raw: ${o.town_raw})` : ''}</span>
              {o.status_clean && (
                <>
                  <span className="text-slate-300">•</span>
                  <span>Master Status: <strong>{o.status_clean}</strong></span>
                </>
              )}
            </p>
            <div className="flex items-center gap-2 flex-wrap mt-3">
              <HealthBadge health={o.health} />
              <PriorityBadge score={o.priority_score} band={o.priority_band} />
              {o.has_missing_name && (
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-medium">
                  Name missing in CSV
                </span>
              )}
              {o.possible_duplicate_of && (
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-medium">
                  Possible duplicate of {o.possible_duplicate_of}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <button
              onClick={() => setShowQr(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <QrCode className="w-4 h-4" /> QR Code
            </button>
            <button
              onClick={handleAddBeat}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-blue-200 bg-blue-50 text-xs font-semibold text-blue-700 hover:bg-blue-100"
            >
              <Plus className="w-4 h-4" /> Beat
            </button>
            <button
              onClick={() => onStartVisit(o.code)}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-bold shadow-sm"
            >
              <Navigation className="w-4 h-4" /> Start Visit
            </button>
          </div>
        </div>

        {/* Contact & metadata grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 pt-4 border-t border-slate-100 text-xs">
          <div>
            <p className="text-slate-400 font-medium flex items-center gap-1"><User className="w-3 h-3" /> Owner</p>
            <p className="font-semibold text-slate-800 mt-0.5">{o.owner_name || 'Not recorded'}</p>
          </div>
          <div>
            <p className="text-slate-400 font-medium flex items-center gap-1"><Phone className="w-3 h-3" /> Phone</p>
            <p className="font-semibold text-slate-800 mt-0.5 tabular-nums">
              {o.phone || <span className="text-slate-400 font-normal">Missing/invalid</span>}
            </p>
          </div>
          <div>
            <p className="text-slate-400 font-medium">Credit Terms</p>
            <p className="font-semibold text-slate-800 mt-0.5">
              {o.credit_days === 0 ? 'COD' : o.credit_days ? `${o.credit_days} days` : 'Not recorded'}
            </p>
          </div>
          <div>
            <p className="text-slate-400 font-medium">Assigned BDM</p>
            <p className="font-semibold text-slate-800 mt-0.5">{bdm ? `${bdm.name} (${bdm.code})` : o.assigned_bdm_code}</p>
          </div>
        </div>
      </div>

      {/* Co-located ambiguity alert */}
      {data.nearby_outlets.length > 0 && (
        <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="text-xs text-amber-900">
            <p className="font-bold">GPS Ambiguity Warning — Co-located Outlet(s)</p>
            <p className="mt-0.5 leading-relaxed">
              GPS alone cannot reliably distinguish this outlet from{' '}
              {data.nearby_outlets.map((n) => `${n.outlet_code} (${n.outlet_name}, ${n.distance_m}m)`).join(', ')}.
              Visits here will be flagged <strong>Location Ambiguous</strong> unless confirmed with the outlet QR code ({o.qr_token}).
            </p>
          </div>
        </div>
      )}

      {/* Business Review Copilot (< 30s briefing) */}
      <div className="bg-gradient-to-br from-navy-900 to-navy-700 text-white rounded-3xl p-5 shadow-md">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-blue-500/30 flex items-center justify-center">
              <Sparkles className="w-4 h-4 text-blue-200" />
            </div>
            <div>
              <h2 className="text-base font-extrabold leading-none">Business Review Copilot</h2>
              <p className="text-[11px] text-blue-200 mt-0.5">Rule-based · ~{rev.review_read_time_sec}s pre-visit brief</p>
            </div>
          </div>
        </div>

        <p className="text-sm font-medium text-white/95 bg-white/10 rounded-2xl p-3.5 leading-relaxed border border-white/10">
          {rev.auto_summary}
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3.5">
          <div className="bg-white/10 rounded-2xl p-3.5 border border-white/10">
            <p className="text-[11px] font-bold uppercase tracking-wider text-blue-200 mb-1.5">What Changed</p>
            <p className="text-xs text-slate-100 leading-relaxed">{rev.what_changed}</p>
            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-300 mt-3 mb-1.5">Investigate</p>
            <ul className="space-y-1 text-xs text-slate-100">
              {rev.investigate.map((item, i) => (
                <li key={i} className="flex items-start gap-1.5">
                  <span className="text-amber-300 mt-0.5">•</span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="bg-white/10 rounded-2xl p-3.5 border border-white/10">
            <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-300 mb-1.5 flex items-center gap-1">
              <HelpCircle className="w-3.5 h-3.5" /> Questions to Ask Retailer
            </p>
            <ul className="space-y-1.5 text-xs text-slate-100">
              {rev.questions_to_ask.map((q, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="font-bold text-emerald-300 tabular-nums">{i + 1}.</span>
                  <span>{q}</span>
                </li>
              ))}
            </ul>
            <p className="text-[11px] font-bold uppercase tracking-wider text-blue-200 mt-3 mb-1">Recommended Action</p>
            <p className="text-xs font-semibold text-white">{rev.recommended_action}</p>
          </div>
        </div>

        <p className="text-[10px] text-slate-300/90 mt-3">{rev.data_grounding_note}</p>
      </div>

      {/* Billing History & Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">6-Month Billing History</h3>
              <p className="text-[11px] text-slate-500">
                {formatMonth(ctx.months[0])} – {formatMonth(ctx.latest_month)} · Grey = missing row, Amber = explicit ₹0
              </p>
            </div>
            <div className="text-right">
              <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">MoM Change</p>
              <p
                className={`text-base font-extrabold tabular-nums ${
                  o.mom_pct === null
                    ? 'text-slate-400'
                    : o.mom_pct >= 0
                    ? 'text-emerald-600'
                    : 'text-rose-600'
                }`}
              >
                {o.mom_pct !== null ? `${o.mom_pct > 0 ? '+' : ''}${o.mom_pct}%` : 'N/A'}
              </p>
            </div>
          </div>

          <BillingChart data={data.billing_history} />

          <div className="grid grid-cols-3 gap-2 mt-4 pt-3 border-t border-slate-100 text-xs">
            <div>
              <p className="text-slate-400 font-medium">{formatMonth(ctx.prev_month)}</p>
              <p className="font-bold text-slate-900 tabular-nums mt-0.5">
                {o.prev_value !== null ? formatINR(o.prev_value) : 'No record'}
              </p>
              {o.prev_units !== null && <p className="text-[11px] text-slate-500">{o.prev_units} units</p>}
            </div>
            <div>
              <p className="text-slate-400 font-medium">{formatMonth(ctx.latest_month)}</p>
              <p className="font-bold text-slate-900 tabular-nums mt-0.5">
                {o.latest_value !== null ? formatINR(o.latest_value) : 'No record'}
              </p>
              {o.latest_units !== null && <p className="text-[11px] text-slate-500">{o.latest_units} units</p>}
            </div>
            <div>
              <p className="text-slate-400 font-medium">Avg / Active Mo</p>
              <p className="font-bold text-slate-900 tabular-nums mt-0.5">
                {o.active_months_count > 0 ? formatINR(o.avg_active_value) : 'No data'}
              </p>
              <p className="text-[11px] text-slate-500">{o.active_months_count} of 6 active</p>
            </div>
          </div>

          <div className="mt-3 flex items-start gap-2 bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-[11px] text-slate-600">
            <Info className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
            <span>{data.outstanding_dues_note}</span>
          </div>
        </div>

        {/* Priority Score Breakdown & Location Card */}
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-extrabold text-slate-900">Priority Breakdown</h3>
              <PriorityBadge score={o.priority_score} band={o.priority_band} />
            </div>
            <div className="space-y-2.5 text-xs">
              {[
                { label: 'Inactivity', val: bd.inactivity, max: data.weights.inactivity, color: 'bg-rose-500' },
                { label: 'Billing Decline', val: bd.billing_decline, max: data.weights.billing_decline, color: 'bg-amber-500' },
                { label: 'Visit Gap', val: bd.visit_gap, max: data.weights.visit_gap, color: 'bg-blue-500' },
                { label: 'Historical Potential', val: bd.historical_potential, max: data.weights.historical_potential, color: 'bg-emerald-500' },
              ].map((bar) => (
                <div key={bar.label}>
                  <div className="flex justify-between mb-1">
                    <span className="font-medium text-slate-600">{bar.label}</span>
                    <span className="font-bold text-slate-900 tabular-nums">{bar.val} / {bar.max}</span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${bar.color}`}
                      style={{ width: `${Math.min(100, (bar.val / Math.max(1, bar.max)) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
            <ul className="mt-3 pt-3 border-t border-slate-100 space-y-1.5 text-[11px] text-slate-600">
              {o.priority_reasons.map((r, i) => (
                <li key={i} className="flex items-start gap-1.5">
                  <span className="text-blue-500 mt-0.5">•</span>
                  <span>{r}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-blue-600" /> Outlet Location
              </h3>
              <button
                onClick={() => setShowCoordEdit((s) => !s)}
                className="text-xs font-semibold text-blue-600 inline-flex items-center gap-1 hover:underline"
              >
                <Edit3 className="w-3 h-3" /> {o.has_coordinates ? 'Edit' : 'Configure'}
              </button>
            </div>
            {o.has_coordinates ? (
              <div className="text-xs text-slate-600 space-y-1">
                <p className="font-mono tabular-nums text-slate-900">
                  {o.latitude.toFixed(6)}, {o.longitude.toFixed(6)}
                </p>
                <p className="text-[11px]">
                  Source: <span className="font-semibold uppercase">{o.coords_source}</span>
                </p>
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Missing in source CSV. Coordinates are not faked — configure them or use QR confirmation.
              </p>
            )}

            {showCoordEdit && (
              <form onSubmit={handleSaveCoords} className="mt-3 pt-3 border-t border-slate-100 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    step="any"
                    required
                    placeholder="Latitude"
                    value={latInput}
                    onChange={(e) => setLatInput(e.target.value)}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="number"
                    step="any"
                    required
                    placeholder="Longitude"
                    value={lngInput}
                    onChange={(e) => setLngInput(e.target.value)}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                  />
                </div>
                <button
                  disabled={savingCoords}
                  className="w-full py-2 rounded-lg bg-navy-900 text-white text-xs font-semibold hover:bg-navy-800 disabled:opacity-50"
                >
                  {savingCoords ? 'Saving...' : 'Save Coordinates'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>

      {/* Visit Activity Timeline (Clearly separated: New App Visits vs Legacy CSV) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" /> Verified App Visits ({data.new_visits.length})
            </h3>
          </div>
          {data.new_visits.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center border border-dashed border-slate-200 rounded-xl">
              No visits logged in this app yet for {o.code}.
            </p>
          ) : (
            <div className="space-y-2.5">
              {data.new_visits.map((nv) => (
                <div key={nv.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900">{formatDate(nv.completed_at || nv.started_at)}</span>
                    <VerificationBadge status={nv.verification_status} size="xs" />
                  </div>
                  {nv.business_challenge && <p className="mt-1 text-slate-700"><strong>Challenge:</strong> {nv.business_challenge}</p>}
                  {(nv.payment_collected || nv.next_order_amount) && (
                    <p className="mt-1 text-slate-700 tabular-nums">
                      {nv.payment_collected ? `Collected: ${formatINR(nv.payment_collected, false)}` : ''}
                      {nv.payment_collected && nv.next_order_amount ? ' · ' : ''}
                      {nv.next_order_amount ? `Next Order: ${formatINR(nv.next_order_amount, false)}` : ''}
                    </p>
                  )}
                  {nv.next_action && <p className="mt-1 text-blue-700"><strong>Next:</strong> {nv.next_action}</p>}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
              <CalendarClock className="w-4 h-4 text-slate-500" /> Legacy Visit Log ({data.historical_visit_total})
            </h3>
            <span className="text-[11px] text-slate-500">{data.visit_frequency_per_month}/mo avg</span>
          </div>
          {data.historical_visits.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center border border-dashed border-slate-200 rounded-xl">
              No visits recorded in historical CSV.
            </p>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {data.historical_visits.map((hv) => (
                <div key={hv.visit_id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-800">{formatDate(hv.visit_date)} · {hv.check_in_time || 'No time'}</span>
                    <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-slate-200 text-slate-600">
                      {hv.purpose}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 mt-1 text-[11px] text-slate-500 flex-wrap">
                    <span>{hv.duration_mins ? `${hv.duration_mins} min` : 'Duration blank'}</span>
                    <span>•</span>
                    <span>{hv.remarks || 'No remarks'}</span>
                    {hv.is_cross_territory && (
                      <span className="text-amber-700 font-semibold">Cross-territory ({hv.bdm_code})</span>
                    )}
                    {hv.is_same_day_repeat && (
                      <span className="text-rose-600 font-semibold">Same-day repeat</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* QR Confirmation Code Modal */}
      {showQr && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl text-center relative">
            <button
              onClick={() => setShowQr(false)}
              className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
            >
              <X className="w-5 h-5" />
            </button>
            <div className="w-14 h-14 rounded-2xl bg-blue-50 flex items-center justify-center mx-auto mb-3">
              <QrCode className="w-8 h-8 text-blue-600" />
            </div>
            <h3 className="text-lg font-extrabold text-slate-900">{o.name}</h3>
            <p className="text-xs text-slate-500 mt-0.5">{o.code} · {o.territory}</p>
            <div className="mt-4 p-4 rounded-2xl bg-slate-50 border-2 border-dashed border-slate-300">
              <p className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Outlet Confirmation Code</p>
              <p className="text-xl font-mono font-extrabold text-navy-900 tracking-wider mt-1 select-all">
                {o.qr_token}
              </p>
            </div>
            <p className="text-[11px] text-slate-500 mt-3 leading-relaxed">
              In production, print and affix this QR code inside the retail counter. BDMs scan or enter it when GPS is ambiguous or unavailable.
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
