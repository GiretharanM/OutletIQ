const API_BASE = import.meta.env.VITE_API_BASE || ''

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`)
  }
  return data
}

export const api = {
  getBdms: () => request('/api/bdms'),
  getDashboard: (bdmCode) => request(`/api/dashboard?bdm_code=${encodeURIComponent(bdmCode)}`),
  getOutlets: (params = {}) => {
    const qs = new URLSearchParams()
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.set(k, v)
    })
    return request(`/api/outlets?${qs.toString()}`)
  },
  getOutletDetail: (code) => request(`/api/outlets/${encodeURIComponent(code)}`),
  getOutletReview: (code) => request(`/api/outlets/${encodeURIComponent(code)}/review`),
  updateOutletCoords: (code, latitude, longitude) =>
    request(`/api/outlets/${encodeURIComponent(code)}/coordinates`, {
      method: 'PUT',
      body: JSON.stringify({ latitude, longitude }),
    }),
  getBeatPlan: (bdmCode, planDate) =>
    request(
      `/api/beat-plan?bdm_code=${encodeURIComponent(bdmCode)}${
        planDate ? `&plan_date=${encodeURIComponent(planDate)}` : ''
      }`
    ),
  addBeatOutlet: (bdmCode, outletCode) =>
    request('/api/beat-plan', {
      method: 'POST',
      body: JSON.stringify({ bdm_code: bdmCode, outlet_code: outletCode }),
    }),
  autoFillBeat: (bdmCode, count = 6) =>
    request('/api/beat-plan/auto-fill', {
      method: 'POST',
      body: JSON.stringify({ bdm_code: bdmCode, count }),
    }),
  removeBeatOutlet: (beatId) =>
    request(`/api/beat-plan/${beatId}`, { method: 'DELETE' }),
  startVisit: (payload) =>
    request('/api/visits/start', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getVisit: (visitId) => request(`/api/visits/${visitId}`),
  verifyVisit: (visitId, payload) =>
    request(`/api/visits/${visitId}/verify`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  saveChecklist: (visitId, items) =>
    request(`/api/visits/${visitId}/checklist`, {
      method: 'PUT',
      body: JSON.stringify({ items }),
    }),
  completeVisit: (visitId, payload) =>
    request(`/api/visits/${visitId}/complete`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  cancelVisit: (visitId) =>
    request(`/api/visits/${visitId}/cancel`, { method: 'POST' }),
  getVisitHistory: (params = {}) => {
    const qs = new URLSearchParams()
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.set(k, v)
    })
    return request(`/api/visits/history?${qs.toString()}`)
  },
  getFollowups: (params = {}) => {
    const qs = new URLSearchParams()
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.set(k, v)
    })
    return request(`/api/followups?${qs.toString()}`)
  },
  updateFollowup: (id, payload) =>
    request(`/api/followups/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  getManagementOverview: () => request('/api/management/overview'),
  getDataQuality: () => request('/api/data-quality'),
  getWeights: () => request('/api/settings/weights'),
  updateWeights: (weights) =>
    request('/api/settings/weights', {
      method: 'PUT',
      body: JSON.stringify(weights),
    }),
}
