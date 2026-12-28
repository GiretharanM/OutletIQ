import { useEffect, useState } from 'react'
import { MapPin, Smartphone, ArrowRight, ShieldCheck, Store, AlertCircle } from 'lucide-react'
import { api } from '../api/client'
import { useApp } from '../context/AppContext'
import { LoadingState, ErrorState } from '../components/ErrorState'
import { formatMonth } from '../utils/format'

export default function LoginPage({ onNavigate }) {
  const { setSelectedBdm, setRole } = useApp()
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(true)

  const load = async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await api.getBdms()
      setData(res)
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  const pickBdm = (bdm) => {
    setRole('bdm')
    setSelectedBdm(bdm)
    onNavigate('dashboard')
  }

  const openManagement = () => {
    setRole('management')
    onNavigate('management')
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-navy-900 via-navy-800 to-slate-50 flex flex-col">
      {/* Hero header */}
      <div className="max-w-5xl w-full mx-auto px-4 sm:px-6 pt-10 pb-8 text-white">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-blue-600 flex items-center justify-center shadow-lg shadow-blue-900/40">
              <Smartphone className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight leading-none">OutletIQ</h1>
              <p className="text-xs text-blue-200 mt-1">BDM Field Sales Copilot · Tamil Nadu</p>
            </div>
          </div>
          <button
            onClick={openManagement}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-xs sm:text-sm font-semibold text-white transition"
          >
            <ShieldCheck className="w-4 h-4 text-blue-300" />
            <span>Management View</span>
          </button>
        </div>

        <div className="mt-8 max-w-2xl">
          <h2 className="text-2xl sm:text-3xl font-extrabold leading-tight">
            Know which outlet to visit next — and why.
          </h2>
          <p className="text-sm text-slate-300 mt-2 leading-relaxed">
            Built for field BDMs managing Apple iPhone retail outlets across Tamil Nadu.
            Select your profile to open today's prioritized beat, outlet health intelligence, and verified visit workflow.
          </p>
          {data?.dataset_context?.latest_month && (
            <div className="inline-flex items-center gap-2 mt-4 px-3 py-1.5 rounded-full bg-navy-950/60 border border-white/10 text-[11px] text-blue-200 font-medium">
              <Store className="w-3.5 h-3.5" />
              <span>
                Dataset billing window: {formatMonth(data.dataset_context.months[0])} –{' '}
                {formatMonth(data.dataset_context.latest_month)} · 820 outlets loaded
              </span>
            </div>
          )}
        </div>
      </div>

      {/* BDM Selection grid */}
      <div className="max-w-5xl w-full mx-auto px-4 sm:px-6 pb-12 flex-1">
        <div className="bg-white rounded-3xl shadow-xl border border-slate-200 p-5 sm:p-7">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-bold text-slate-900">Select BDM Profile</h3>
            <span className="text-xs text-slate-500">12 Territories · No password required (MVP)</span>
          </div>

          {loading ? (
            <LoadingState message="Loading BDM territories..." />
          ) : error ? (
            <ErrorState message={error} onRetry={load} />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {data.bdms.map((b) => (
                <button
                  key={b.code}
                  onClick={() => pickBdm(b)}
                  className="group text-left p-4 rounded-2xl border border-slate-200 hover:border-blue-500 hover:bg-blue-50/40 transition-all active:scale-[0.99] flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-slate-900 group-hover:text-blue-700">
                          {b.name}
                        </p>
                        <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                          <MapPin className="w-3 h-3 text-blue-500" />
                          <span>{b.territory}</span>
                          <span className="text-slate-300">·</span>
                          <span className="font-mono text-[11px]">{b.code}</span>
                        </p>
                      </div>
                      <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-blue-600 group-hover:translate-x-0.5 transition shrink-0 mt-1" />
                    </div>
                  </div>
                  <div className="flex items-center gap-3 mt-3 pt-3 border-t border-slate-100 text-[11px] tabular-nums">
                    <span className="text-slate-600">
                      <strong className="text-slate-900">{b.total_outlets}</strong> outlets
                    </span>
                    <span className="text-emerald-700">
                      <strong>{b.active_billing_outlets}</strong> billing
                    </span>
                    {b.high_priority_outlets > 0 && (
                      <span className="ml-auto inline-flex items-center gap-0.5 font-semibold text-rose-600">
                        <AlertCircle className="w-3 h-3" /> {b.high_priority_outlets} high
                      </span>
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
