import { useEffect, useState } from 'react'
import {
  MapPin,
  RefreshCw,
  AlertTriangle,
  QrCode,
  UserCheck,
  Sparkles,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  ArrowLeft,
  ArrowRight,
  ShieldCheck,
  XCircle,
} from 'lucide-react'
import { api } from '../api/client'
import { useApp } from '../context/AppContext'
import { LoadingState, ErrorState } from '../components/ErrorState'
import { VerificationBadge } from '../components/StatusBadge'
import { formatDate, formatTime, getBrowserLocation } from '../utils/format'

const CHALLENGE_OPTIONS = [
  'Low walk-in demand',
  'Stock-out on key iPhone SKUs',
  'Competitor scheme / better margin',
  'Cash flow / payment delay',
  'Display / branding issue',
  'Owner unavailable / shop closed',
  'No major issue — routine growth',
]

export default function GuidedVisitPage({ visitId, onFinish, onNavigate }) {
  const { setActiveVisitId, showToast } = useApp()
  const [visit, setVisit] = useState(null)
  const [outletBundle, setOutletBundle] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [step, setStep] = useState(1) // 1: Verify, 2: Review, 3: Checklist, 4: Outcomes, 5: Summary
  const [busy, setBusy] = useState(false)

  // Verification extras
  const [qrInput, setQrInput] = useState('')
  const [ackName, setAckName] = useState('')
  const [showQrHint, setShowQrHint] = useState(false)

  // Checklist state (<= 5 items)
  const [checklist, setChecklist] = useState([])

  // Outcome fields
  const [challenge, setChallenge] = useState('')
  const [supportPromised, setSupportPromised] = useState('')
  const [paymentCollected, setPaymentCollected] = useState('')
  const [pendingCollection, setPendingCollection] = useState('')
  const [nextOrderAmount, setNextOrderAmount] = useState('')
  const [nextOrderUnits, setNextOrderUnits] = useState('')
  const [followUpDate, setFollowUpDate] = useState('')
  const [nextAction, setNextAction] = useState('')
  const [notes, setNotes] = useState('')

  const load = async () => {
    if (!visitId) return
    setLoading(true)
    setError(null)
    try {
      const { visit: v } = await api.getVisit(visitId)
      setVisit(v)
      setChecklist(v.checklist || [])
      if (v.status === 'completed') {
        setStep(5)
      }
      const bundle = await api.getOutletDetail(v.outlet_code)
      setOutletBundle(bundle)
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [visitId])

  const handleRecaptureGps = async () => {
    setBusy(true)
    try {
      const loc = await getBrowserLocation(8000)
      const { visit: updated } = await api.verifyVisit(visit.id, {
        action: 'recapture_gps',
        ...loc,
      })
      setVisit(updated)
      showToast(
        loc.gps_status === 'captured'
          ? `GPS captured (±${loc.accuracy_m}m) — ${updated.verification_status}`
          : `GPS ${loc.gps_status}`
      )
    } catch (e) {
      showToast(e.message, 'error')
    } finally {
      setBusy(false)
    }
  }

  const handleConfirmQr = async (e) => {
    e.preventDefault()
    setBusy(true)
    try {
      const { visit: updated } = await api.verifyVisit(visit.id, {
        action: 'confirm_qr',
        qr_code: qrInput,
      })
      setVisit(updated)
      setQrInput('')
      showToast('Outlet confirmed via QR code!')
    } catch (err) {
      showToast(err.message, 'error')
    } finally {
      setBusy(false)
    }
  }

  const handleRetailerAck = async (e) => {
    e.preventDefault()
    setBusy(true)
    try {
      const { visit: updated } = await api.verifyVisit(visit.id, {
        action: 'retailer_ack',
        retailer_name: ackName,
      })
      setVisit(updated)
      setAckName('')
      showToast('Retailer acknowledgement recorded')
    } catch (err) {
      showToast(err.message, 'error')
    } finally {
      setBusy(false)
    }
  }

  const updateChecklistItem = (key, field, value) => {
    setChecklist((prev) =>
      prev.map((item) => (item.question_key === key ? { ...item, [field]: value } : item))
    )
  }

  const handleSaveChecklistAndNext = async () => {
    setBusy(true)
    try {
      await api.saveChecklist(visit.id, checklist)
      setStep(4)
    } catch (e) {
      showToast(e.message, 'error')
    } finally {
      setBusy(false)
    }
  }

  const handleCompleteVisit = async () => {
    setBusy(true)
    try {
      const { visit: completed } = await api.completeVisit(visit.id, {
        business_challenge: challenge,
        support_promised: supportPromised,
        payment_collected: paymentCollected || null,
        pending_collection: pendingCollection || null,
        next_order_amount: nextOrderAmount || null,
        next_order_units: nextOrderUnits || null,
        follow_up_date: followUpDate || null,
        next_action: nextAction,
        notes,
        checklist,
      })
      setVisit(completed)
      setActiveVisitId(null)
      setStep(5)
      showToast('Visit completed and saved!')
    } catch (e) {
      showToast(e.message, 'error')
    } finally {
      setBusy(false)
    }
  }

  const handleCancelVisit = async () => {
    if (!window.confirm('Discard this in-progress visit?')) return
    try {
      await api.cancelVisit(visit.id)
      setActiveVisitId(null)
      showToast('Visit discarded')
      onFinish()
    } catch (e) {
      showToast(e.message, 'error')
    }
  }

  if (loading) return <LoadingState message="Starting guided visit..." />
  if (error) return <ErrorState message={error} onRetry={load} />
  if (!visit) return null

  const ev = visit.verification_evidence
  const rev = outletBundle?.business_review
  const answeredCount = checklist.filter((c) => c.answer).length

  const stepsMeta = [
    { n: 1, label: 'Verify' },
    { n: 2, label: 'Brief' },
    { n: 3, label: 'Check' },
    { n: 4, label: 'Outcome' },
  ]

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      {/* Header strip */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-blue-600">
              Guided Visit #{visit.id} · {visit.outlet_type || 'Retail Outlet'}
            </p>
            <h1 className="text-lg font-extrabold text-slate-900 mt-0.5">{visit.outlet_name}</h1>
            <p className="text-xs text-slate-500">
              {visit.outlet_code} · {visit.territory} · Checked in {formatTime(visit.started_at)}
            </p>
          </div>
          {step < 5 && (
            <button
              onClick={handleCancelVisit}
              className="text-xs text-slate-400 hover:text-rose-600 p-1"
              title="Discard visit"
            >
              <XCircle className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Stepper */}
        {step < 5 && (
          <div className="grid grid-cols-4 gap-1.5 mt-4">
            {stepsMeta.map((s) => (
              <button
                key={s.n}
                onClick={() => setStep(s.n)}
                className={`py-1.5 px-2 rounded-xl text-xs font-bold transition ${
                  step === s.n
                    ? 'bg-navy-900 text-white'
                    : step > s.n
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-slate-100 text-slate-500'
                }`}
              >
                {s.n}. {s.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* STEP 1: Honest Location Verification */}
      {step === 1 && ev && (
        <div className="space-y-3">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-blue-600" /> Visit Location Verification
              </h2>
              <VerificationBadge status={visit.verification_status} />
            </div>

            <p className="text-xs text-slate-700 leading-relaxed bg-slate-50 border border-slate-200 rounded-xl p-3">
              {ev.explanation}
            </p>

            {/* Evidence metrics */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                <p className="text-[10px] uppercase text-slate-400 font-semibold">GPS Status</p>
                <p className="font-bold text-slate-900 capitalize mt-0.5">{ev.gps_status}</p>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                <p className="text-[10px] uppercase text-slate-400 font-semibold">Distance</p>
                <p className="font-bold text-slate-900 tabular-nums mt-0.5">
                  {ev.distance_to_selected_m !== null ? `${ev.distance_to_selected_m}m` : 'N/A'}
                </p>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 col-span-2 sm:col-span-1">
                <p className="text-[10px] uppercase text-slate-400 font-semibold">Accuracy</p>
                <p className="font-bold text-slate-900 tabular-nums mt-0.5">
                  {ev.accuracy_m !== null ? `±${ev.accuracy_m}m` : 'N/A'}
                </p>
              </div>
            </div>

            {ev.ambiguous_outlets?.length > 0 && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-900">
                <p className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                  Adjacent / Co-located Outlets Detected
                </p>
                <p className="mt-1">
                  {ev.ambiguous_outlets.map((a) => `${a.outlet_code} (${a.outlet_name}, ${a.distance_m}m)`).join(', ')}.
                  GPS cannot prove which wall-sharing store you entered.
                </p>
              </div>
            )}

            <button
              onClick={handleRecaptureGps}
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
              Re-capture Device GPS
            </button>
          </div>

          {/* Additional Confirmation: QR Code & Retailer Acknowledgement */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                <QrCode className="w-4 h-4 text-blue-600" /> Confirm Outlet Identity (Recommended)
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Use the outlet-specific QR confirmation code when GPS is ambiguous, unavailable, or outside range.
              </p>
            </div>

            <form onSubmit={handleConfirmQr} className="flex gap-2">
              <input
                type="text"
                value={qrInput}
                onChange={(e) => setQrInput(e.target.value.toUpperCase())}
                placeholder={`e.g. ${visit.qr_token?.slice(0, 10) || 'OIQ-...'}`}
                className="flex-1 rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-mono uppercase focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
              <button
                disabled={busy || !qrInput.trim()}
                className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-50"
              >
                Verify
              </button>
            </form>

            <div className="flex items-center justify-between text-[11px]">
              <button
                type="button"
                onClick={() => setShowQrHint((s) => !s)}
                className="text-blue-600 font-semibold hover:underline"
              >
                {showQrHint ? 'Hide demo QR token' : 'Demo: view this outlet’s QR token'}
              </button>
              {showQrHint && (
                <button
                  type="button"
                  onClick={() => setQrInput(visit.qr_token || '')}
                  className="font-mono font-bold text-navy-900 bg-slate-100 px-2 py-0.5 rounded hover:bg-slate-200"
                >
                  {visit.qr_token} (tap to fill)
                </button>
              )}
            </div>

            <div className="border-t border-slate-100 pt-3">
              <form onSubmit={handleRetailerAck} className="flex gap-2">
                <div className="relative flex-1">
                  <UserCheck className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={ackName}
                    onChange={(e) => setAckName(e.target.value)}
                    placeholder="Or log retailer / staff name met"
                    className="w-full pl-8 pr-3 py-2.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                  />
                </div>
                <button
                  disabled={busy || !ackName.trim()}
                  className="px-3.5 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50"
                >
                  Record
                </button>
              </form>
              {visit.retailer_ack_name && (
                <p className="text-[11px] text-emerald-700 mt-1.5 font-medium">
                  Recorded acknowledgement: {visit.retailer_ack_name}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* STEP 2: Business Review Copilot (< 30s) */}
      {step === 2 && rev && (
        <div className="bg-navy-900 text-white rounded-2xl p-5 shadow-md space-y-3.5">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-blue-300" />
            <div>
              <h2 className="text-base font-extrabold">Pre-Visit Business Review</h2>
              <p className="text-[11px] text-blue-200">Quick talking points grounded in actual CSV data</p>
            </div>
          </div>

          <div className="bg-white/10 rounded-xl p-3.5 text-xs leading-relaxed border border-white/10">
            <p className="font-bold text-blue-200 uppercase text-[10px] tracking-wider mb-1">What Changed</p>
            <p>{rev.what_changed}</p>
          </div>

          <div className="bg-white/10 rounded-xl p-3.5 text-xs leading-relaxed border border-white/10">
            <p className="font-bold text-amber-300 uppercase text-[10px] tracking-wider mb-1.5">What to Investigate</p>
            <ul className="space-y-1">
              {rev.investigate.map((it, i) => (
                <li key={i} className="flex items-start gap-1.5">
                  <span className="text-amber-300">•</span> <span>{it}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="bg-white/10 rounded-xl p-3.5 text-xs leading-relaxed border border-white/10">
            <p className="font-bold text-emerald-300 uppercase text-[10px] tracking-wider mb-1.5">Questions to Ask</p>
            <ul className="space-y-1.5">
              {rev.questions_to_ask.map((q, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="font-bold text-emerald-300">{i + 1}.</span>
                  <span>{q}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* STEP 3: Guided Checklist (<= 5 questions) */}
      {step === 3 && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                <ClipboardCheck className="w-4 h-4 text-blue-600" />
                Discussion Checklist ({checklist.length}/5 max)
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Tailored for <strong>{visit.outlet_type || 'General'}</strong> outlets
              </p>
            </div>
            <span className="text-xs font-bold text-blue-600 tabular-nums">
              {answeredCount}/{checklist.length} done
            </span>
          </div>

          <div className="space-y-3">
            {checklist.slice(0, 5).map((item, idx) => (
              <div key={item.question_key} className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/50 space-y-2.5">
                <p className="text-sm font-semibold text-slate-900 leading-snug">
                  <span className="text-slate-400 mr-1.5">{idx + 1}.</span>
                  {item.question_text}
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { val: 'yes', label: 'Yes', active: 'bg-emerald-600 text-white border-emerald-600' },
                    { val: 'no', label: 'No', active: 'bg-rose-600 text-white border-rose-600' },
                    { val: 'na', label: 'N/A', active: 'bg-slate-600 text-white border-slate-600' },
                  ].map((opt) => (
                    <button
                      key={opt.val}
                      type="button"
                      onClick={() => updateChecklistItem(item.question_key, 'answer', opt.val)}
                      className={`py-2.5 rounded-xl text-xs font-bold border transition active:scale-[0.98] ${
                        item.answer === opt.val
                          ? opt.active
                          : 'bg-white text-slate-600 border-slate-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={item.note || ''}
                  onChange={(e) => updateChecklistItem(item.question_key, 'note', e.target.value)}
                  placeholder="Optional quick note..."
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* STEP 4: Visit Outcomes */}
      {step === 4 && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-blue-600" /> Record Visit Outcomes
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Keep it short — any action, order, or date creates a follow-up automatically.
            </p>
          </div>

          <label className="block">
            <span className="text-xs font-bold text-slate-700">Business challenge identified</span>
            <select
              value={challenge}
              onChange={(e) => setChallenge(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm bg-white"
            >
              <option value="">Select primary challenge...</option>
              {CHALLENGE_OPTIONS.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-bold text-slate-700">Payment collected (₹)</span>
              <input
                type="number"
                min="0"
                inputMode="numeric"
                value={paymentCollected}
                onChange={(e) => setPaymentCollected(e.target.value)}
                placeholder="e.g. 50000"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm tabular-nums"
              />
            </label>
            <label className="block">
              <span className="text-xs font-bold text-slate-700">Pending dues noted (₹)</span>
              <input
                type="number"
                min="0"
                inputMode="numeric"
                value={pendingCollection}
                onChange={(e) => setPendingCollection(e.target.value)}
                placeholder="Optional"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm tabular-nums"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-bold text-slate-700">Next order value (₹)</span>
              <input
                type="number"
                min="0"
                inputMode="numeric"
                value={nextOrderAmount}
                onChange={(e) => setNextOrderAmount(e.target.value)}
                placeholder="e.g. 240000"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm tabular-nums"
              />
            </label>
            <label className="block">
              <span className="text-xs font-bold text-slate-700">Next order units</span>
              <input
                type="number"
                min="0"
                inputMode="numeric"
                value={nextOrderUnits}
                onChange={(e) => setNextOrderUnits(e.target.value)}
                placeholder="e.g. 3"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm tabular-nums"
              />
            </label>
          </div>

          <label className="block">
            <span className="text-xs font-bold text-slate-700">Support promised</span>
            <input
              type="text"
              value={supportPromised}
              onChange={(e) => setSupportPromised(e.target.value)}
              placeholder="e.g. Share festive scheme sheet, arrange demo stand"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-bold text-slate-700">Follow-up date</span>
              <input
                type="date"
                value={followUpDate}
                onChange={(e) => setFollowUpDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm bg-white"
              />
            </label>
            <label className="block">
              <span className="text-xs font-bold text-slate-700">Agreed next action</span>
              <input
                type="text"
                value={nextAction}
                onChange={(e) => setNextAction(e.target.value)}
                placeholder="e.g. Confirm PO on Tuesday"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
              />
            </label>
          </div>

          <label className="block">
            <span className="text-xs font-bold text-slate-700">BDM notes</span>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Any extra context from your conversation..."
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
            />
          </label>
        </div>
      )}

      {/* STEP 5: Completed Summary */}
      {step === 5 && (
        <div className="bg-white border border-emerald-200 rounded-3xl p-6 text-center shadow-sm space-y-4">
          <div className="w-16 h-16 rounded-full bg-emerald-100 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-9 h-9 text-emerald-600" />
          </div>
          <div>
            <h2 className="text-xl font-extrabold text-slate-900">Visit Saved!</h2>
            <p className="text-xs text-slate-500 mt-1">
              {visit.outlet_name} ({visit.outlet_code}) · {formatDate(visit.completed_at)} · {visit.duration_mins || 1} min
            </p>
          </div>
          <div className="flex justify-center">
            <VerificationBadge status={visit.verification_status} />
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 text-left text-xs space-y-1.5">
            {visit.business_challenge && <p><strong>Challenge:</strong> {visit.business_challenge}</p>}
            {visit.payment_collected !== null && visit.payment_collected !== undefined && (
              <p><strong>Payment Collected:</strong> ₹{Number(visit.payment_collected).toLocaleString('en-IN')}</p>
            )}
            {visit.next_order_amount !== null && visit.next_order_amount !== undefined && (
              <p><strong>Next Order:</strong> ₹{Number(visit.next_order_amount).toLocaleString('en-IN')}{visit.next_order_units ? ` (${visit.next_order_units} units)` : ''}</p>
            )}
            {visit.next_action && <p><strong>Next Action:</strong> {visit.next_action}</p>}
            {visit.follow_up_date && <p><strong>Follow-up Date:</strong> {formatDate(visit.follow_up_date)}</p>}
          </div>
          <div className="grid grid-cols-2 gap-2.5 pt-2">
            <button
              onClick={() => onNavigate('followups')}
              className="py-3 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              Open Follow-ups
            </button>
            <button
              onClick={onFinish}
              className="py-3 rounded-xl bg-navy-900 text-white text-xs font-bold hover:bg-navy-800"
            >
              Back to Home
            </button>
          </div>
        </div>
      )}

      {/* Sticky One-Handed Bottom Action Bar */}
      {step < 5 && (
        <div className="fixed bottom-0 inset-x-0 lg:left-64 bg-white border-t border-slate-200 p-3 z-20 pb-safe shadow-[0_-4px_16px_rgba(15,23,42,0.08)]">
          <div className="max-w-2xl mx-auto flex items-center gap-2.5">
            {step > 1 && (
              <button
                onClick={() => setStep((s) => s - 1)}
                className="px-4 py-3.5 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1"
              >
                <ArrowLeft className="w-4 h-4" /> Back
              </button>
            )}
            {step === 1 && (
              <button
                onClick={() => setStep(2)}
                className="flex-1 py-3.5 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-sm font-bold inline-flex items-center justify-center gap-1.5"
              >
                Review Outlet Brief <ArrowRight className="w-4 h-4" />
              </button>
            )}
            {step === 2 && (
              <button
                onClick={() => setStep(3)}
                className="flex-1 py-3.5 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-sm font-bold inline-flex items-center justify-center gap-1.5"
              >
                Start 5-Point Checklist <ArrowRight className="w-4 h-4" />
              </button>
            )}
            {step === 3 && (
              <button
                disabled={busy}
                onClick={handleSaveChecklistAndNext}
                className="flex-1 py-3.5 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-sm font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
              >
                {busy ? 'Saving...' : 'Record Outcomes'} <ArrowRight className="w-4 h-4" />
              </button>
            )}
            {step === 4 && (
              <button
                disabled={busy}
                onClick={handleCompleteVisit}
                className="flex-1 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
              >
                <CheckCircle2 className="w-4 h-4" />
                {busy ? 'Saving visit...' : 'Complete & Save Visit'}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
