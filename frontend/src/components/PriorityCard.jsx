import {
  TrendingDown,
  TrendingUp,
  Minus,
  MapPinOff,
  AlertTriangle,
  CalendarClock,
  ChevronRight,
  Navigation,
} from 'lucide-react'
import { formatINR, formatMonth, formatDate } from '../utils/format'
import { HealthBadge, PriorityBadge } from './StatusBadge'

export default function PriorityCard({ outlet, onOpen, onStartVisit, onAddBeat, showBeatButton = false }) {
  const trendIcon =
    outlet.billing_trend === 'up' ? (
      <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
    ) : outlet.billing_trend === 'down' || outlet.billing_trend === 'dropped' ? (
      <TrendingDown className="w-3.5 h-3.5 text-rose-600" />
    ) : (
      <Minus className="w-3.5 h-3.5 text-slate-400" />
    )

  const trendText =
    outlet.mom_pct !== null && outlet.mom_pct !== undefined
      ? `${outlet.mom_pct > 0 ? '+' : ''}${outlet.mom_pct}%`
      : outlet.billing_trend === 'dropped'
      ? 'Stopped'
      : outlet.billing_trend === 'inactive'
      ? 'Inactive'
      : 'No data'

  const trendColor =
    outlet.billing_trend === 'up'
      ? 'text-emerald-700'
      : outlet.billing_trend === 'down' || outlet.billing_trend === 'dropped'
      ? 'text-rose-700'
      : 'text-slate-500'

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm hover:border-blue-300 hover:shadow-md transition-all">
      <div className="flex items-start justify-between gap-3">
        <button onClick={() => onOpen(outlet.code)} className="text-left flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-[15px] font-bold text-slate-900 truncate">{outlet.name}</h3>
            <span className="text-[11px] font-mono text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
              {outlet.code}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5 flex-wrap">
            <span>{outlet.territory}</span>
            {outlet.outlet_type && (
              <>
                <span className="text-slate-300">•</span>
                <span>{outlet.outlet_type}</span>
              </>
            )}
          </p>
        </button>
        <PriorityBadge score={outlet.priority_score} band={outlet.priority_band} />
      </div>

      {/* Status & data quality chips */}
      <div className="flex items-center gap-1.5 flex-wrap mt-2.5">
        <HealthBadge health={outlet.health} size="xs" />
        {outlet.nearby_outlet_count > 0 && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-50 text-amber-800 border border-amber-200">
            <AlertTriangle className="w-3 h-3" /> Co-located
          </span>
        )}
        {!outlet.has_coordinates && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-600 border border-slate-200">
            <MapPinOff className="w-3 h-3" /> No GPS
          </span>
        )}
      </div>

      {/* Key numbers row */}
      <div className="grid grid-cols-3 gap-2 mt-3 pt-3 border-t border-slate-100">
        <div>
          <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
            {outlet.last_available_month ? `Last (${formatMonth(outlet.last_available_month)})` : 'Billing'}
          </p>
          <p className="text-sm font-bold text-slate-900 tabular-nums mt-0.5">
            {outlet.last_available_value !== null && outlet.last_available_value !== undefined
              ? formatINR(outlet.last_available_value)
              : 'No data'}
          </p>
        </div>
        <div>
          <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">Trend</p>
          <p className={`text-sm font-bold tabular-nums mt-0.5 flex items-center gap-1 ${trendColor}`}>
            {trendIcon}
            <span>{trendText}</span>
          </p>
        </div>
        <div>
          <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">Last Visit</p>
          <p className="text-xs font-semibold text-slate-700 mt-1 flex items-center gap-1">
            <CalendarClock className="w-3 h-3 text-slate-400 shrink-0" />
            <span className="truncate">
              {outlet.last_visit_date ? formatDate(outlet.last_visit_date) : 'Never'}
            </span>
          </p>
        </div>
      </div>

      {/* Recommended Action */}
      <div className="mt-3 bg-blue-50/70 border border-blue-100 rounded-xl px-3 py-2">
        <p className="text-[11px] text-blue-900 leading-snug">
          <span className="font-semibold">Next: </span>
          {outlet.recommended_action}
        </p>
      </div>

      {/* Actions */}
      <div className="flex items-center gap-2 mt-3">
        <button
          onClick={() => onOpen(outlet.code)}
          className="flex-1 inline-flex items-center justify-center gap-1 py-2.5 px-3 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 active:scale-[0.99] transition"
        >
          Review <ChevronRight className="w-3.5 h-3.5" />
        </button>
        {showBeatButton && onAddBeat && (
          <button
            onClick={() => onAddBeat(outlet.code)}
            className="py-2.5 px-3 rounded-xl border border-blue-200 bg-blue-50 text-blue-700 text-xs font-semibold hover:bg-blue-100 active:scale-[0.99] transition"
          >
            + Beat
          </button>
        )}
        {onStartVisit && (
          <button
            onClick={() => onStartVisit(outlet.code)}
            className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-navy-900 text-white text-xs font-semibold hover:bg-navy-800 active:scale-[0.99] transition"
          >
            <Navigation className="w-3.5 h-3.5" /> Visit
          </button>
        )}
      </div>
    </div>
  )
}
