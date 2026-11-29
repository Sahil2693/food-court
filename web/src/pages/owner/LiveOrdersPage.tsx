import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, getApiErrorMessage } from '@/lib/api'
import { useAuthStore } from '@/stores/authStore'

type OrderLine = {
  OrderItemID: number
  ItemName: string
  VariantLabel: string | null
  Quantity: number
  UnitPrice: number
  LineTotal: number
}

type OrderRow = {
  OrderID: number
  OrderDate: string
  OrderNumber: string
  OrderStatus: 'pending' | 'preparing' | 'completed' | 'cancelled'
  PaymentMode: 'cash' | 'upi' | 'card' | 'unpaid'
  Subtotal: number
  DiscountSource: string
  DiscountAmount: number
  TotalAmount: number
  IsRepeatCustomer: number
  StockDeducted: number
  TableOrNote: string | null
  CompletedByName: string | null
  Created: string
  Items: OrderLine[]
}

type LowStockRow = {
  IngredientID: number
  Name: string
  Unit: string
  CurrentStock: number
  MinThreshold: number
}

export default function LiveOrdersPage() {
  const { hasPermission } = useAuthStore()
  const [statusTab, setStatusTab] = useState<'all' | 'pending' | 'preparing' | 'completed' | 'cancelled'>('all')
  const [date, setDate] = useState('')
  const [orders, setOrders] = useState<OrderRow[]>([])
  const [lowStock, setLowStock] = useState<LowStockRow[]>([])
  const [currency, setCurrency] = useState('₹')
  const [loading, setLoading] = useState(true)
  const [toast, setToast] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const canUpdate = hasPermission('Live_Orders', 'UpdateOrderStatus')

  const load = useCallback(async () => {
    try {
      const res = await api.get<{
        data: { date: string; currencySymbol: string; orders: OrderRow[]; lowStock: LowStockRow[] }
      }>('/owner/orders', {
        params: {
          date: date || undefined,
          status: statusTab,
        },
      })
      setOrders(res.data.data.orders)
      setLowStock(res.data.data.lowStock)
      setCurrency(res.data.data.currencySymbol)
      if (!date) setDate(res.data.data.date)
      setError(null)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load orders'))
    } finally {
      setLoading(false)
    }
  }, [date, statusTab])

  useEffect(() => {
    load()
    const id = window.setInterval(load, 8000)
    return () => window.clearInterval(id)
  }, [load])

  const showToast = (msg: string) => {
    setToast(msg)
    window.setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 3500)
  }

  const updateOrderStatus = async (
    order: OrderRow,
    nextStatus: OrderRow['OrderStatus'],
    paymentMode?: OrderRow['PaymentMode']
  ) => {
    try {
      const res = await api.patch<{ message: string }>(`/owner/orders/${order.OrderID}/status`, {
        OrderStatus: nextStatus,
        PaymentMode: paymentMode ?? order.PaymentMode,
      })
      showToast(res.data.message)
      await load()
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to update order status'))
    }
  }

  const updatePayment = async (orderId: number, mode: OrderRow['PaymentMode']) => {
    try {
      await api.patch(`/owner/orders/${orderId}/payment`, { PaymentMode: mode })
      showToast('Payment mode updated')
      await load()
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to update payment'))
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900">Live Orders Queue</h1>
          <p className="text-xs text-slate-500">
            Completing an order automatically deducts recipe ingredients; cancelling restores them.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold"
          />
          <button
            type="button"
            onClick={load}
            className="px-3 py-1.5 rounded-xl bg-white border border-slate-300 text-xs font-semibold hover:bg-slate-100"
          >
            Refresh
          </button>
        </div>
      </div>

      {/* Non-blocking Low-Stock Banner */}
      {lowStock.length > 0 && (
        <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="text-amber-900">
            <strong>Low Stock Alert ({lowStock.length}):</strong>{' '}
            {lowStock.map((l) => `${l.Name} (${l.CurrentStock} ${l.Unit})`).join(', ')}
          </div>
          <Link to="/owner/ingredients" className="font-bold text-amber-800 underline">
            Go to Stock →
          </Link>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
          {error}
        </div>
      )}

      {/* Status Filter Pills */}
      <div className="flex flex-wrap gap-1.5">
        {(['all', 'pending', 'preparing', 'completed', 'cancelled'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setStatusTab(tab)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold capitalize border ${
              statusTab === tab
                ? 'bg-rose-600 text-white border-rose-600'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="text-sm text-slate-500">Loading orders...</div>
      ) : orders.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
          No orders found for this filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {orders.map((order) => (
            <div key={order.OrderID} className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col justify-between gap-3 shadow-sm">
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-lg font-black text-slate-900">{order.OrderNumber}</span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${
                          order.OrderStatus === 'pending'
                            ? 'bg-amber-100 text-amber-800'
                            : order.OrderStatus === 'preparing'
                              ? 'bg-blue-100 text-blue-800'
                              : order.OrderStatus === 'completed'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {order.OrderStatus}
                      </span>
                    </div>
                    {order.TableOrNote && (
                      <div className="text-xs font-semibold text-amber-800 mt-0.5">📌 {order.TableOrNote}</div>
                    )}
                  </div>

                  <div className="text-right">
                    <div className="text-base font-extrabold text-slate-900">
                      {currency}{order.TotalAmount}
                    </div>
                    {order.StockDeducted === 1 && (
                      <span className="text-[10px] font-semibold text-emerald-700">Stock Deducted</span>
                    )}
                  </div>
                </div>

                <div className="border-y border-slate-100 py-2 space-y-1">
                  {order.Items.map((it) => (
                    <div key={it.OrderItemID} className="flex justify-between text-xs text-slate-700">
                      <span>
                        <strong>{it.Quantity}×</strong> {it.ItemName}
                        {it.VariantLabel ? ` (${it.VariantLabel})` : ''}
                      </span>
                      <span>{currency}{it.LineTotal}</span>
                    </div>
                  ))}
                  {order.DiscountAmount > 0 && (
                    <div className="flex justify-between text-[11px] font-semibold text-emerald-700 pt-1">
                      <span>Discount ({order.DiscountSource})</span>
                      <span>-{currency}{order.DiscountAmount}</span>
                    </div>
                  )}
                </div>

                {/* Payment Mode */}
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500 font-medium">Payment:</span>
                  <select
                    value={order.PaymentMode}
                    disabled={!canUpdate}
                    onChange={(e) => updatePayment(order.OrderID, e.target.value as OrderRow['PaymentMode'])}
                    className="px-2 py-1 rounded-lg border border-slate-200 text-xs font-bold uppercase bg-slate-50"
                  >
                    <option value="unpaid">Unpaid</option>
                    <option value="upi">UPI</option>
                    <option value="cash">Cash</option>
                    <option value="card">Card</option>
                  </select>
                </div>
              </div>

              {canUpdate && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {order.OrderStatus === 'pending' && (
                    <button
                      type="button"
                      onClick={() => updateOrderStatus(order, 'preparing')}
                      className="flex-1 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700"
                    >
                      Start Preparing
                    </button>
                  )}
                  {(order.OrderStatus === 'pending' || order.OrderStatus === 'preparing') && (
                    <button
                      type="button"
                      onClick={() =>
                        updateOrderStatus(
                          order,
                          'completed',
                          order.PaymentMode === 'unpaid' ? 'cash' : order.PaymentMode
                        )
                      }
                      className="flex-1 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700"
                    >
                      ✓ Complete &amp; Deduct Stock
                    </button>
                  )}
                  {order.OrderStatus !== 'cancelled' && (
                    <button
                      type="button"
                      onClick={() => updateOrderStatus(order, 'cancelled')}
                      className="px-3 py-2 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-xs font-bold hover:bg-rose-100"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {toast && (
        <div className="fixed bottom-4 right-4 z-50 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-semibold shadow-lg">
          {toast}
        </div>
      )}
    </div>
  )
}
