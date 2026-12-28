import {
  LayoutDashboard,
  Store,
  Route,
  CheckSquare,
  History,
  BarChart3,
  LogOut,
  Smartphone,
  ShieldCheck,
} from 'lucide-react'
import { useApp } from '../context/AppContext'

const BDM_NAV = [
  { id: 'dashboard', label: 'Home', icon: LayoutDashboard },
  { id: 'outlets', label: 'Outlets', icon: Store },
  { id: 'beat', label: 'Beat Plan', icon: Route },
  { id: 'followups', label: 'Follow-ups', icon: CheckSquare },
  { id: 'history', label: 'History', icon: History },
]

export default function Layout({ page, onNavigate, children }) {
  const { selectedBdm, setSelectedBdm, role, setRole, activeVisitId } = useApp()

  const handleSwitchUser = () => {
    setSelectedBdm(null)
    setRole('bdm')
    onNavigate('login')
  }

  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-navy-900 text-white border-r border-navy-800 z-30">
        <div className="px-5 py-5 flex items-center gap-3 border-b border-navy-800">
          <div className="w-9 h-9 rounded-xl bg-blue-600 flex items-center justify-center shadow-inner">
            <Smartphone className="w-5 h-5 text-white" />
          </div>
          <div>
            <p className="font-extrabold tracking-tight text-base leading-none">OutletIQ</p>
            <p className="text-[11px] text-slate-400 mt-1">BDM Field Copilot</p>
          </div>
        </div>

        {selectedBdm && role === 'bdm' && (
          <div className="mx-3 mt-4 p-3 rounded-xl bg-navy-800/80 border border-navy-700">
            <p className="text-[11px] uppercase tracking-wider text-blue-300 font-semibold">
              {selectedBdm.territory}
            </p>
            <p className="text-sm font-bold text-white truncate mt-0.5">{selectedBdm.name}</p>
            <p className="text-[11px] text-slate-400 font-mono">{selectedBdm.code}</p>
          </div>
        )}

        {role === 'management' && (
          <div className="mx-3 mt-4 p-3 rounded-xl bg-blue-600/20 border border-blue-500/30">
            <p className="text-[11px] uppercase tracking-wider text-blue-300 font-semibold flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5" /> Management View
            </p>
            <p className="text-xs text-slate-200 mt-0.5">All 12 Tamil Nadu territories</p>
          </div>
        )}

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {role === 'bdm' &&
            BDM_NAV.map((item) => {
              const Icon = item.icon
              const active = page === item.id || (item.id === 'outlets' && page === 'outlet-detail')
              return (
                <button
                  key={item.id}
                  onClick={() => onNavigate(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition ${
                    active
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-slate-300 hover:bg-navy-800 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              )
            })}

          {activeVisitId && role === 'bdm' && (
            <button
              onClick={() => onNavigate('visit')}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold bg-emerald-600 text-white mt-2 animate-pulse"
            >
              <Route className="w-4 h-4 shrink-0" />
              <span>Resume Active Visit</span>
            </button>
          )}

          <div className="pt-4 mt-4 border-t border-navy-800">
            <button
              onClick={() => {
                if (role === 'bdm') {
                  setRole('management')
                  onNavigate('management')
                } else {
                  setRole('bdm')
                  onNavigate(selectedBdm ? 'dashboard' : 'login')
                }
              }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition ${
                page === 'management'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-300 hover:bg-navy-800 hover:text-white'
              }`}
            >
              <BarChart3 className="w-4 h-4 shrink-0" />
              <span>{role === 'bdm' ? 'Management View' : 'Back to BDM App'}</span>
            </button>
          </div>
        </nav>

        <div className="p-3 border-t border-navy-800">
          <button
            onClick={handleSwitchUser}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium text-slate-300 hover:bg-navy-800 hover:text-white transition"
          >
            <LogOut className="w-4 h-4" />
            <span>Switch BDM / Profile</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Mobile Top Bar */}
        <header className="lg:hidden sticky top-0 z-20 bg-navy-900 text-white px-4 py-3 flex items-center justify-between shadow-sm">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center shrink-0">
              <Smartphone className="w-4 h-4 text-white" />
            </div>
            <div className="min-w-0">
              <p className="font-bold text-sm leading-none truncate">
                {role === 'management' ? 'OutletIQ · Management' : selectedBdm?.name || 'OutletIQ'}
              </p>
              <p className="text-[11px] text-blue-300 truncate mt-0.5">
                {role === 'management' ? 'Tamil Nadu Overview' : selectedBdm?.territory || 'Field Copilot'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={() => {
                if (role === 'bdm') {
                  setRole('management')
                  onNavigate('management')
                } else {
                  setRole('bdm')
                  onNavigate(selectedBdm ? 'dashboard' : 'login')
                }
              }}
              className="p-2 rounded-lg bg-navy-800 text-slate-200 hover:text-white"
              title={role === 'bdm' ? 'Management View' : 'BDM View'}
            >
              <BarChart3 className="w-4 h-4" />
            </button>
            <button
              onClick={handleSwitchUser}
              className="p-2 rounded-lg bg-navy-800 text-slate-200 hover:text-white"
              title="Switch BDM"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        <main className={`flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-5 ${page === 'visit' ? 'pb-28' : 'pb-24 lg:pb-8'}`}>
          {children}
        </main>

        {/* Mobile Bottom Navigation */}
        {role === 'bdm' && page !== 'visit' && (
          <nav className="lg:hidden fixed bottom-0 inset-x-0 bg-white border-t border-slate-200 z-20 pb-safe shadow-[0_-2px_10px_rgba(15,23,42,0.06)]">
            <div className="grid grid-cols-5">
              {BDM_NAV.map((item) => {
                const Icon = item.icon
                const active = page === item.id || (item.id === 'outlets' && page === 'outlet-detail')
                return (
                  <button
                    key={item.id}
                    onClick={() => onNavigate(item.id)}
                    className={`flex flex-col items-center justify-center py-2.5 px-1 gap-0.5 text-[10px] font-semibold transition ${
                      active ? 'text-blue-600' : 'text-slate-500'
                    }`}
                  >
                    <Icon className={`w-5 h-5 ${active ? 'stroke-[2.5]' : 'stroke-[1.75]'}`} />
                    <span className="truncate">{item.label}</span>
                  </button>
                )
              })}
            </div>
          </nav>
        )}
      </div>
    </div>
  )
}
