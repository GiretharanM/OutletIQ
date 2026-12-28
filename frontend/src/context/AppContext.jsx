import { createContext, useContext, useState, useCallback, useEffect } from 'react'

const AppContext = createContext(null)

export function AppProvider({ children }) {
  const [selectedBdm, setSelectedBdmState] = useState(() => {
    try {
      const saved = localStorage.getItem('outletiq_bdm')
      return saved ? JSON.parse(saved) : null
    } catch {
      return null
    }
  })

  const [role, setRoleState] = useState(() => {
    return localStorage.getItem('outletiq_role') || 'bdm'
  })

  const [activeVisitId, setActiveVisitId] = useState(null)
  const [toast, setToast] = useState(null)

  const setSelectedBdm = useCallback((bdm) => {
    setSelectedBdmState(bdm)
    if (bdm) {
      localStorage.setItem('outletiq_bdm', JSON.stringify(bdm))
    } else {
      localStorage.removeItem('outletiq_bdm')
    }
  }, [])

  const setRole = useCallback((r) => {
    setRoleState(r)
    localStorage.setItem('outletiq_role', r)
  }, [])

  const showToast = useCallback((message, type = 'success') => {
    setToast({ message, type, id: Date.now() })
  }, [])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 3500)
    return () => clearTimeout(t)
  }, [toast])

  return (
    <AppContext.Provider
      value={{
        selectedBdm,
        setSelectedBdm,
        role,
        setRole,
        activeVisitId,
        setActiveVisitId,
        toast,
        showToast,
      }}
    >
      {children}
      {toast && (
        <div className="fixed top-4 right-4 left-4 sm:left-auto sm:w-96 z-50 pointer-events-none">
          <div
            className={`px-4 py-3 rounded-xl shadow-lg border text-sm font-medium pointer-events-auto transition-all ${
              toast.type === 'error'
                ? 'bg-rose-600 text-white border-rose-700'
                : toast.type === 'warning'
                ? 'bg-amber-500 text-white border-amber-600'
                : 'bg-navy-900 text-white border-navy-700'
            }`}
          >
            {toast.message}
          </div>
        </div>
      )}
    </AppContext.Provider>
  )
}

export function useApp() {
  return useContext(AppContext)
}
