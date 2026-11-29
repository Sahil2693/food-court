import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, getApiErrorMessage } from '@/lib/api'
import { useAuthStore } from '@/stores/authStore'
import ShopQrModal from '@/components/ShopQrModal'

type DashboardData = {
  localDate: string
  localTime: string
  shop: {
    Slug: string
    BusinessName?: string | null
    Tagline?: string | null
    Monogram?: string | null
    AccentColor?: string | null
    CurrencySymbol: string
    IsOrdersPaused: number
    OrderStartTime: string
    OrderEndTime: string
    PlanType: string
  }
  summary: {
    TotalOrders: number
    PendingOrders: number
    PreparingOrders: number
    CompletedOrders: number
    TodaySales: number
    CompletedRevenue: number
    TodayExpenses: number
    LowStockCount: number
  }
  lowStockItems: Array<{
    IngredientID: number
    Name: string
    Unit: string
    CurrentStock: number
    MinThreshold: number
  }>
  recentOrders: Array<{
    OrderID: number
    OrderNumber: string
    OrderStatus: string
    PaymentMode: string
    TotalAmount: number
    TableOrNote: string | null
  }>
}

export default function OwnerDashboardPage() {
  const { hasPermission, shop: authShop } = useAuthStore()
  const [data, setData] = useState<DashboardData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [qrOpen, setQrOpen] = useState(false)

  const load = useCallback(async () => {
    try {
      const res = await api.get<{ data: DashboardData }>('/owner/dashboard')
      setData(res.data.data)
      setError(null)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load dashboard'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const handleTogglePause = async () => {
    if (!data) return
    const next = data.shop.IsOrdersPaused === 1 ? 0 : 1
    try {
      await api.patch('/owner/dashboard/pause-orders', { IsOrdersPaused: next })
      await load()
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to toggle order pause'))
    }
  }

  if (loading) return <div className="text-sm text-slate-500">Loading dashboard...</div>
  if (error || !data) return <div className="text-sm text-rose-600">{error || 'No data'}</div>

  const cur = data.shop.CurrencySymbol

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900">Shop Operations Overview</h1>
          <p className="text-xs text-slate-500">
            Shop Local Date: {data.localDate} ({data.localTime}) • Hours {data.shop.OrderStartTime}–{data.shop.OrderEndTime}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setQrOpen(true)}
            className="px-3.5 py-2 rounded-xl bg-white text-slate-800 border border-slate-300 text-xs font-bold hover:bg-slate-50"
          >
            Shop QR Code
          </button>
          {hasPermission('Live_Orders', 'UpdateOrderStatus') && (
            <button
              type="button"
              onClick={handleTogglePause}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition ${
                data.shop.IsOrdersPaused === 1
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100'
              }`}
            >
              {data.shop.IsOrdersPaused === 1 ? '▶ Resume Incoming Orders' : '⏸ Pause Incoming Orders'}
            </button>
          )}
          <Link
            to="/owner/orders"
            className="px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700"
          >
            Open Live Orders →
          </Link>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs font-semibold text-slate-500">Active Queue</div>
          <div className="text-2xl font-extrabold text-amber-600 mt-1">
            {(data.summary.PendingOrders ?? 0) + (data.summary.PreparingOrders ?? 0)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            {data.summary.PendingOrders ?? 0} pending • {data.summary.PreparingOrders ?? 0} preparing
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs font-semibold text-slate-500">Today&apos;s Completed Sales</div>
          <div className="text-2xl font-extrabold text-emerald-700 mt-1">
            {cur}{data.summary.CompletedRevenue}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            {data.summary.CompletedOrders ?? 0} completed orders
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs font-semibold text-slate-500">Low Stock Alerts</div>
          <div className={`text-2xl font-extrabold mt-1 ${data.summary.LowStockCount > 0 ? 'text-rose-600' : 'text-slate-900'}`}>
            {data.summary.LowStockCount}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">Ingredients at or below threshold</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs font-semibold text-slate-500">Today&apos;s Expenses</div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1">
            {cur}{data.summary.TodayExpenses}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">Recorded for {data.localDate}</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Low Stock Panel */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">Low-Stock Ingredients</h2>
            <Link to="/owner/ingredients" className="text-xs font-semibold text-rose-600 hover:underline">
              View Stock →
            </Link>
          </div>
          {data.lowStockItems.length === 0 ? (
            <p className="text-xs text-emerald-700 bg-emerald-50 p-3 rounded-xl">
              All active ingredients are safely above minimum thresholds.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.lowStockItems.map((ing) => (
                <div key={ing.IngredientID} className="py-2.5 flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800">{ing.Name}</span>
                  <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 font-bold">
                    {ing.CurrentStock} / {ing.MinThreshold} {ing.Unit}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Orders */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">Recent Tokens Today</h2>
            <Link to="/owner/orders" className="text-xs font-semibold text-rose-600 hover:underline">
              Manage Queue →
            </Link>
          </div>
          {data.recentOrders.length === 0 ? (
            <p className="text-xs text-slate-500">No orders placed yet today.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.recentOrders.map((o) => (
                <div key={o.OrderID} className="py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-bold text-slate-900">{o.OrderNumber}</span>
                    {o.TableOrNote && <span className="ml-2 text-slate-500">({o.TableOrNote})</span>}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold">{cur}{o.TotalAmount}</span>
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 capitalize font-semibold">
                      {o.OrderStatus}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <ShopQrModal
        open={qrOpen}
        onClose={() => setQrOpen(false)}
        slug={data.shop.Slug || authShop?.Slug || ''}
        businessName={data.shop.BusinessName || authShop?.BusinessName || data.shop.Slug || 'Shop'}
        tagline={data.shop.Tagline ?? null}
        monogram={data.shop.Monogram || authShop?.Monogram}
        accentColor={data.shop.AccentColor || authShop?.AccentColor}
      />
    </div>
  )
}
