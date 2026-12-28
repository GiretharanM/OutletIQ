import { AlertCircle, Loader2, RefreshCw } from 'lucide-react'

export function LoadingState({ message = 'Loading data...' }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-slate-500">
      <Loader2 className="w-7 h-7 animate-spin text-blue-600 mb-3" />
      <p className="text-sm font-medium">{message}</p>
    </div>
  )
}

export function ErrorState({ message = 'Could not load data.', onRetry }) {
  return (
    <div className="bg-white border border-rose-200 rounded-2xl p-6 text-center max-w-md mx-auto my-8">
      <AlertCircle className="w-8 h-8 text-rose-500 mx-auto mb-2" />
      <p className="text-sm font-semibold text-slate-900 mb-1">Something went wrong</p>
      <p className="text-xs text-slate-500 mb-4">{message}</p>
      {onRetry && (
        <button
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-navy-900 text-white text-xs font-semibold hover:bg-navy-800"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Try again
        </button>
      )}
    </div>
  )
}

export function EmptyState({ icon: Icon, title, subtitle, action }) {
  return (
    <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-8 text-center">
      {Icon && <Icon className="w-9 h-9 text-slate-400 mx-auto mb-2.5" />}
      <p className="text-sm font-semibold text-slate-900">{title}</p>
      {subtitle && <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">{subtitle}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}
