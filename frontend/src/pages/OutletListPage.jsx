import { useEffect, useState } from 'react'
import { Search, SlidersHorizontal, Store } from 'lucide-react'
import { api } from '../api/client'
import { useApp } from '../context/AppContext'
import { LoadingState, ErrorState, EmptyState } from '../components/ErrorState'
import PriorityCard from '../components/PriorityCard'

export default function OutletListPage({ onOpenOutlet, onStartVisit }) {
  const { selectedBdm, showToast } = useApp()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  const [search, setSearch] = useState('')
  const [health, setHealth] = useState('all')
  const [priority, setPriority] = useState('all')
  const [type, setType] = useState('all')
  const [trend, setTrend] = useState('all')
  const [coords, setCoords] = useState('all')
  const [sort, setSort] = useState('priority')
  const [showFilters, setShowFilters] = useState(false)

  const load = async () => {
    if (!selectedBdm) return
    setLoading(true)
    setError(null)
    try {
      const res = await api.getOutlets({
        bdm_code: selectedBdm.code,
        search,
        health,
        priority,
        type,
        trend,
        coords: coords === 'all' ? '' : coords,
        sort,
        limit: 120,
      })
      setData(res)
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    const t = setTimeout(load, 180)
    return () => clearTimeout(t)
  }, [selectedBdm?.code, search, health, priority, type, trend, coords, sort])

  const handleAddBeat = async (outletCode) => {
    try {
      const res = await api.addBeatOutlet(selectedBdm.code, outletCode)
      showToast(res.duplicate ? `${outletCode} already in beat` : `Added ${outletCode} to today's beat`)
    } catch (e) {
      showToast(e.message, 'error')
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between gap-2">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">Assigned Outlets</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {selectedBdm?.territory} Territory · {data ? `${data.total} matching` : 'Loading...'}
          </p>
        </div>
        <button
          onClick={() => setShowFilters((s) => !s)}
          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition ${
            showFilters ? 'bg-navy-900 text-white border-navy-900' : 'bg-white text-slate-700 border-slate-200'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" /> Filters
        </button>
      </div>

      {/* Search bar */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by outlet name, code, owner, or town alias..."
          className="w-full pl-10 pr-4 py-3 rounded-2xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 shadow-sm"
        />
      </div>

      {/* Quick health chips */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {['all', 'Inactive', 'At Risk', 'Healthy', 'New or Insufficient Data'].map((h) => (
          <button
            key={h}
            onClick={() => setHealth(h)}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border transition ${
              health === h
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-white text-slate-600 border-slate-200'
            }`}
          >
            {h === 'all' ? 'All Health' : h}
          </button>
        ))}
      </div>

      {/* Expanded Filters */}
      {showFilters && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 shadow-sm">
          <label className="block">
            <span className="text-[11px] font-semibold text-slate-500">Priority Band</span>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs bg-white"
            >
              <option value="all">All</option>
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
            </select>
          </label>
          <label className="block">
            <span className="text-[11px] font-semibold text-slate-500">Outlet Type</span>
            <select
              value={type}
              onChange={(e) => setType(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs bg-white"
            >
              <option value="all">All Types</option>
              <option value="General Trade">General Trade</option>
              <option value="Mobile Specialist">Mobile Specialist</option>
              <option value="Premium Reseller">Premium Reseller</option>
              <option value="Multi-Yard">Multi-Yard</option>
            </select>
          </label>
          <label className="block">
            <span className="text-[11px] font-semibold text-slate-500">Billing Trend</span>
            <select
              value={trend}
              onChange={(e) => setTrend(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs bg-white"
            >
              <option value="all">All</option>
              <option value="declining">Declining / Stopped</option>
              <option value="up">Growing</option>
              <option value="inactive">Inactive</option>
              <option value="no_data">No Data</option>
            </select>
          </label>
          <label className="block">
            <span className="text-[11px] font-semibold text-slate-500">Sort By</span>
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs bg-white"
            >
              <option value="priority">Priority Score</option>
              <option value="billing_desc">Highest Billing</option>
              <option value="visit_gap">Longest Visit Gap</option>
              <option value="name">Outlet Name</option>
            </select>
          </label>
          <label className="block col-span-2 sm:col-span-2">
            <span className="text-[11px] font-semibold text-slate-500">Location / Data Quality</span>
            <select
              value={coords}
              onChange={(e) => setCoords(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs bg-white"
            >
              <option value="all">All Outlets</option>
              <option value="colocated">Co-located (&lt;= 50m from another outlet)</option>
              <option value="missing">Missing GPS coordinates</option>
            </select>
          </label>
          <div className="col-span-2 flex items-end justify-end">
            <button
              onClick={() => {
                setHealth('all')
                setPriority('all')
                setType('all')
                setTrend('all')
                setCoords('all')
                setSort('priority')
                setSearch('')
              }}
              className="text-xs font-semibold text-blue-600 hover:underline py-2"
            >
              Reset all filters
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <LoadingState message="Loading outlets..." />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : data.outlets.length === 0 ? (
        <EmptyState
          icon={Store}
          title="No outlets found"
          subtitle="Try adjusting your search or filter selections."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {data.outlets.map((o) => (
            <PriorityCard
              key={o.code}
              outlet={o}
              onOpen={onOpenOutlet}
              onStartVisit={onStartVisit}
              onAddBeat={handleAddBeat}
              showBeatButton
            />
          ))}
        </div>
      )}
    </div>
  )
}
