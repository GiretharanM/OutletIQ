export function formatINR(val, compact = true) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return 'No data'
  const num = Number(val)
  const abs = Math.abs(num)
  const sign = num < 0 ? '-' : ''
  if (compact) {
    if (abs >= 10000000) return `${sign}₹${(abs / 10000000).toFixed(2)}Cr`
    if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(2)}L`
    if (abs >= 1000) return `${sign}₹${(abs / 1000).toFixed(1)}K`
  }
  return `${sign}₹${abs.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
}

export function formatMonth(ym) {
  if (!ym || typeof ym !== 'string') return '—'
  const [y, m] = ym.split('-')
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  const idx = parseInt(m, 10) - 1
  if (idx < 0 || idx > 11) return ym
  return `${months[idx]} '${y.slice(2)}`
}

export function formatDate(iso) {
  if (!iso) return '—'
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

export function formatTime(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
}

export function healthBadgeStyle(health) {
  switch (health) {
    case 'Healthy':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200'
    case 'At Risk':
      return 'bg-amber-50 text-amber-800 border-amber-200'
    case 'Inactive':
      return 'bg-rose-50 text-rose-700 border-rose-200'
    default:
      return 'bg-slate-100 text-slate-600 border-slate-200'
  }
}

export function priorityBadgeStyle(band) {
  switch (band) {
    case 'High':
      return 'bg-rose-600 text-white'
    case 'Medium':
      return 'bg-amber-500 text-white'
    default:
      return 'bg-slate-200 text-slate-700'
  }
}

export function verificationBadgeStyle(status) {
  switch (status) {
    case 'Verified':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200'
    case 'Location Ambiguous':
      return 'bg-amber-50 text-amber-800 border-amber-300'
    case 'Outside Expected Location':
      return 'bg-rose-50 text-rose-700 border-rose-200'
    case 'GPS Unavailable':
      return 'bg-slate-100 text-slate-700 border-slate-300'
    case 'Pending Verification':
      return 'bg-blue-50 text-blue-700 border-blue-200'
    default:
      return 'bg-slate-100 text-slate-500 border-slate-200'
  }
}

export function getBrowserLocation(timeoutMs = 8000) {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve({ gps_status: 'unavailable', latitude: null, longitude: null, accuracy_m: null })
      return
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          gps_status: 'captured',
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy_m: Math.round(pos.coords.accuracy || 25),
        })
      },
      (err) => {
        let status = 'unavailable'
        if (err.code === 1) status = 'denied'
        else if (err.code === 3) status = 'timeout'
        resolve({ gps_status: status, latitude: null, longitude: null, accuracy_m: null })
      },
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 0 }
    )
  })
}
