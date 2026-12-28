import { useState, useCallback, useRef } from 'react'
import { AppProvider, useApp } from './context/AppContext'
import { api } from './api/client'
import { getBrowserLocation } from './utils/format'
import Layout from './components/Layout'
import LoginPage from './pages/LoginPage'
import DashboardPage from './pages/DashboardPage'
import OutletListPage from './pages/OutletListPage'
import OutletDetailPage from './pages/OutletDetailPage'
import BeatPlannerPage from './pages/BeatPlannerPage'
import GuidedVisitPage from './pages/GuidedVisitPage'
import VisitHistoryPage from './pages/VisitHistoryPage'
import FollowupsPage from './pages/FollowupsPage'
import ManagementPage from './pages/ManagementPage'

function AppShell() {
  const { selectedBdm, role, activeVisitId, setActiveVisitId, showToast } = useApp()
  const [page, setPage] = useState(() => {
    if (role === 'management') return 'management'
    if (selectedBdm) return 'dashboard'
    return 'login'
  })
  const [selectedOutletCode, setSelectedOutletCode] = useState(null)
  const [prevPage, setPrevPage] = useState('dashboard')
  const startingRef = useRef(false)

  const navigate = useCallback((target) => {
    setPage(target)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [])

  const openOutlet = useCallback((code) => {
    setPrevPage(page === 'outlet-detail' ? 'outlets' : page)
    setSelectedOutletCode(code)
    setPage('outlet-detail')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [page])

  const startVisit = useCallback(async (outletCode) => {
    if (!selectedBdm || startingRef.current) return
    startingRef.current = true
    showToast('Capturing GPS & starting visit...', 'success')
    try {
      const loc = await getBrowserLocation(6000)
      const clientRequestId = `${selectedBdm.code}-${outletCode}-${Date.now()}`
      const { visit, resumed } = await api.startVisit({
        bdm_code: selectedBdm.code,
        outlet_code: outletCode,
        client_request_id: clientRequestId,
        ...loc,
      })
      setActiveVisitId(visit.id)
      if (resumed) {
        showToast(`Resumed active visit at ${outletCode}`)
      } else if (visit.verification_status === 'Location Ambiguous') {
        showToast('Location Ambiguous — confirm outlet QR inside', 'warning')
      } else {
        showToast(`Checked in at ${outletCode} (${visit.verification_status})`)
      }
      setPage('visit')
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (e) {
      showToast(e.message || 'Could not start visit', 'error')
    } finally {
      startingRef.current = false
    }
  }, [selectedBdm, setActiveVisitId, showToast])

  if (page === 'login' || (!selectedBdm && role === 'bdm')) {
    return <LoginPage onNavigate={navigate} />
  }

  return (
    <Layout page={page} onNavigate={navigate}>
      {page === 'dashboard' && (
        <DashboardPage onNavigate={navigate} onOpenOutlet={openOutlet} onStartVisit={startVisit} />
      )}
      {page === 'outlets' && (
        <OutletListPage onOpenOutlet={openOutlet} onStartVisit={startVisit} />
      )}
      {page === 'outlet-detail' && selectedOutletCode && (
        <OutletDetailPage
          outletCode={selectedOutletCode}
          onBack={() => navigate(prevPage || 'outlets')}
          onStartVisit={startVisit}
        />
      )}
      {page === 'beat' && (
        <BeatPlannerPage onOpenOutlet={openOutlet} onStartVisit={startVisit} />
      )}
      {page === 'visit' && activeVisitId && (
        <GuidedVisitPage
          visitId={activeVisitId}
          onFinish={() => navigate('dashboard')}
          onNavigate={navigate}
        />
      )}
      {page === 'history' && <VisitHistoryPage onOpenOutlet={openOutlet} />}
      {page === 'followups' && <FollowupsPage onOpenOutlet={openOutlet} />}
      {page === 'management' && <ManagementPage />}
    </Layout>
  )
}

export default function App() {
  return (
    <AppProvider>
      <AppShell />
    </AppProvider>
  )
}
