import { useEffect, useMemo, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { api, getApiErrorMessage } from '@/lib/api'
import { useAuthStore, type DynamicMenuItem } from '@/stores/authStore'

export default function OwnerLayout() {
  const { user, shop, menus, fetchMe, logout } = useAuthStore()
  const navigate = useNavigate()
  const location = useLocation()
  const [sidebarOpen, setSidebarOpen] = useState(false)

  // Refresh dynamic SEC_Menu on route navigation so 1-click stop/show applies live
  useEffect(() => {
    fetchMe()
  }, [location.pathname, fetchMe])

  // Change password modal
  const [pwOpen, setPwOpen] = useState(false)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [pwMsg, setPwMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
  const [pwSaving, setPwSaving] = useState(false)

  // Group dynamic SEC_Menu rows by ModuleLabel (strictly role-filtered!)
  const groupedMenus = useMemo(() => {
    const groups = new Map<string, DynamicMenuItem[]>()
    for (const m of menus) {
      if (!m.PageURL) continue
      const groupName = m.ModuleLabel || 'General'
      const list = groups.get(groupName) ?? []
      list.push(m)
      groups.set(groupName, list)
    }
    return Array.from(groups.entries())
  }, [menus])

  const handleLogout = async () => {
    await logout()
    navigate('/', { replace: true })
  }

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault()
    setPwSaving(true)
    setPwMsg(null)
    try {
      await api.post('/auth/change-password', { currentPassword, newPassword })
      setPwMsg({ type: 'ok', text: 'Password updated successfully' })
      setCurrentPassword('')
      setNewPassword('')
      window.setTimeout(() => setPwOpen(false), 1200)
    } catch (err) {
      setPwMsg({ type: 'err', text: getApiErrorMessage(err, 'Failed to change password') })
    } finally {
      setPwSaving(false)
    }
  }

  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900 flex">
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Dynamic RBAC Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-white border-r border-slate-200 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-4 border-b border-slate-200 flex items-center justify-between">
          <Link to="/owner/orders" className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-9 h-9 rounded-xl text-white font-extrabold text-sm flex items-center justify-center shrink-0"
              style={{ backgroundColor: shop?.AccentColor || '#D97706' }}
            >
              {shop?.Monogram || 'QR'}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900 truncate">
                {shop?.BusinessName || 'Shop Console'}
              </div>
              <div className="text-[11px] text-slate-500">
                {user?.roles.join(', ') || 'Portal'} • {shop?.PlanType?.toUpperCase()}
              </div>
            </div>
          </Link>
          <button
            type="button"
            className="lg:hidden p-1.5 rounded-lg text-slate-500"
            onClick={() => setSidebarOpen(false)}
          >
            ✕
          </button>
        </div>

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
                          ? 'bg-amber-50 text-amber-800 border border-amber-200/80 font-semibold'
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

        <div className="p-3 border-t border-slate-200 space-y-2 text-xs">
          {shop?.Slug && (
            <Link
              to={`/s/${shop.Slug}`}
              target="_blank"
              className="block w-full text-center py-2 rounded-lg bg-amber-50 text-amber-800 font-bold border border-amber-200 hover:bg-amber-100"
            >
              Open Customer Menu ↗
            </Link>
          )}
          <div className="flex items-center justify-between text-slate-500 pt-1">
            <button type="button" onClick={() => setPwOpen(true)} className="hover:text-slate-900 font-medium">
              Password
            </button>
            <button type="button" onClick={handleLogout} className="text-rose-600 hover:underline font-semibold">
              Sign Out
            </button>
          </div>
        </div>
      </aside>

      {/* Main */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between sticky top-0 z-20">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-600"
            >
              ☰
            </button>
            <span className="text-sm font-semibold text-slate-700">
              {user?.fullName} ({user?.roles.join(', ')})
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs font-medium text-slate-500">
              {shop?.Slug ? `/s/${shop.Slug}` : ''}
            </span>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>

      {/* Change Password Modal */}
      {pwOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleChangePassword}
            className="max-w-sm w-full bg-white rounded-2xl border border-slate-200 p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Change Password</h3>
              <button type="button" onClick={() => setPwOpen(false)} className="text-slate-400">
                ✕
              </button>
            </div>
            {pwMsg && (
              <div
                className={`p-2.5 rounded-lg text-xs font-medium ${
                  pwMsg.type === 'ok' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                }`}
              >
                {pwMsg.text}
              </div>
            )}
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Current password"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="New password (8+ chars)"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
            <button
              type="submit"
              disabled={pwSaving}
              className="w-full py-2.5 rounded-lg bg-rose-600 text-white text-sm font-bold"
            >
              {pwSaving ? 'Updating...' : 'Update Password'}
            </button>
          </form>
        </div>
      )}
    </div>
  )
}
