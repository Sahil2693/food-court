import { useEffect } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { useAuthStore } from '@/stores/authStore'

type Props = {
  children: React.ReactNode
  requireRole?: 'super-admin' | 'owner-portal'
  pageName?: string
}

export default function PortalAuthGuard({ children, requireRole, pageName }: Props) {
  const location = useLocation()
  const { user, initialized, loading, fetchMe, hasPermission } = useAuthStore()

  useEffect(() => {
    if (!initialized && !loading) {
      fetchMe()
    }
  }, [initialized, loading, fetchMe])

  if (!initialized || (loading && !user)) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-slate-50 text-slate-600">
        <div className="flex items-center gap-3 text-sm font-medium">
          <div className="w-5 h-5 border-2 border-rose-600 border-t-transparent rounded-full animate-spin" />
          Checking session &amp; permissions...
        </div>
      </div>
    )
  }

  if (!user) {
    return <Navigate to="/" state={{ from: location.pathname + location.search }} replace />
  }

  if (requireRole === 'super-admin' && !user.isSuperAdmin) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-slate-50 p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-4 shadow-sm">
          <div className="w-12 h-12 mx-auto rounded-full bg-rose-100 text-rose-600 flex items-center justify-center text-xl font-bold">
            !
          </div>
          <h1 className="text-lg font-bold text-slate-900">SuperAdmin Access Required</h1>
          <p className="text-sm text-slate-600">
            Security &amp; platform configuration screens are restricted to the <strong>SuperAdmin</strong> role.
            Shop owners and staff cannot access these menus.
          </p>
          <Link
            to="/owner/orders"
            className="inline-block px-4 py-2 rounded-lg bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700"
          >
            Go to Live Orders
          </Link>
        </div>
      </div>
    )
  }

  if (requireRole === 'owner-portal' && user.clientId === null) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-slate-50 p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-4 shadow-sm">
          <h1 className="text-lg font-bold text-slate-900">Shop Account Required</h1>
          <p className="text-sm text-slate-600">
            You are signed in as platform <strong>SuperAdmin</strong> (not bound to a shop). Use the SuperAdmin Console to manage tenants.
          </p>
          <Link
            to="/super-admin/clients"
            className="inline-block px-4 py-2 rounded-lg bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700"
          >
            Open SuperAdmin Console
          </Link>
        </div>
      </div>
    )
  }

  if (pageName && !hasPermission(pageName, 'SelectPage')) {
    return (
      <div className="bg-white border border-amber-200 rounded-2xl p-6 text-center space-y-3 max-w-lg mx-auto mt-10">
        <h2 className="text-base font-bold text-slate-900">Page Access Restricted</h2>
        <p className="text-sm text-slate-600">
          Your role ({user.roles.join(', ')}) does not have access to <code>{pageName}</code>.
        </p>
        <Link
          to="/owner/orders"
          className="inline-block px-4 py-2 rounded-lg bg-amber-600 text-white text-sm font-semibold"
        >
          Back to Live Orders
        </Link>
      </div>
    )
  }

  return <>{children}</>
}
