import { useEffect, useMemo, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useAuthStore, type DynamicMenuItem } from '@/stores/authStore'

export default function AdminLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const { user, menus, fetchMe, logout } = useAuthStore()
  const navigate = useNavigate()
  const location = useLocation()

  // Keep dynamic SEC_Menu synced on navigation so 1-click menu toggles appear live
  useEffect(() => {
    fetchMe()
  }, [location.pathname, fetchMe])

  const groupedMenus = useMemo(() => {
    const groups = new Map<string, DynamicMenuItem[]>()
    for (const m of menus) {
      if (!m.PageURL) continue
      if (user?.clientId === null && m.PageURL.startsWith('/owner/')) continue
      const groupName = m.ModuleLabel || 'General'
      const list = groups.get(groupName) ?? []
      list.push(m)
      groups.set(groupName, list)
    }
    return Array.from(groups.entries())
  }, [menus, user?.clientId])

  const handleLogout = async () => {
    await logout()
    navigate('/', { replace: true })
  }

  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900 flex">
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-white border-r border-slate-200 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between">
          <Link to="/super-admin/clients" className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-rose-600 text-white font-extrabold text-sm flex items-center justify-center shadow-sm">
              QR
            </div>
            <div>
              <div className="text-sm font-bold text-slate-900 leading-tight">Stall OS</div>
              <div className="text-[11px] font-medium text-slate-500">SuperAdmin Console</div>
            </div>
          </Link>
          <button
            type="button"
            className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close sidebar"
          >
            ✕
          </button>
        </div>

        {/* 100% Dynamic Sidebar from SEC_Menu + SEC_RolePage */}
        <nav className="flex-1 overflow-y-auto p-3 space-y-5">
          {groupedMenus.map(([groupLabel, items]) => (
            <div key={groupLabel}>
              <div className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {groupLabel}
              </div>
              <div className="space-y-1">
                {items.map((item) => (
                  <NavLink
                    key={item.MenuID}
                    to={item.PageURL!}
                    onClick={() => setSidebarOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium transition ${
                        isActive
                          ? 'bg-rose-50 text-rose-700 border border-rose-200/80'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      }`
                    }
                  >
                    <span>{item.DisplayName}</span>
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>

        <div className="p-3 border-t border-slate-200 text-xs text-slate-500 flex items-center justify-between">
          <span>{user?.username || 'SuperAdmin'}</span>
          <button type="button" onClick={handleLogout} className="text-rose-600 hover:underline font-semibold">
            Sign Out
          </button>
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between sticky top-0 z-20">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
              aria-label="Open menu"
            >
              ☰
            </button>
            <span className="text-sm font-semibold text-slate-700">
              Enterprise RBAC &amp; Multi-Tenant Platform
            </span>
          </div>
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-rose-600 text-white text-xs font-bold flex items-center justify-center">
              SA
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
