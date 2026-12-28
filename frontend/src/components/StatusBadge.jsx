import {
  healthBadgeStyle,
  priorityBadgeStyle,
  verificationBadgeStyle,
} from '../utils/format'

export function HealthBadge({ health, size = 'sm' }) {
  const pad = size === 'xs' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'
  return (
    <span className={`inline-flex items-center font-semibold rounded-full border ${pad} ${healthBadgeStyle(health)}`}>
      {health}
    </span>
  )
}

export function PriorityBadge({ score, band }) {
  return (
    <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold tabular-nums ${priorityBadgeStyle(band)}`}>
      <span>{score}</span>
      <span className="font-medium opacity-90 hidden sm:inline">· {band}</span>
    </span>
  )
}

export function VerificationBadge({ status, size = 'sm' }) {
  const pad = size === 'xs' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'
  return (
    <span className={`inline-flex items-center font-semibold rounded-full border ${pad} ${verificationBadgeStyle(status)}`}>
      {status}
    </span>
  )
}
