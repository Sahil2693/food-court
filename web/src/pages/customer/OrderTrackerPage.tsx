import { useCallback, useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { api, getApiErrorMessage } from '@/lib/api'

type TrackedOrder = {
  OrderID: number
  OrderDate: string
  OrderNumber: string
  OrderStatus: 'pending' | 'preparing' | 'completed' | 'cancelled'
  PaymentMode: string
  Subtotal: number
  DiscountSource: string
  DiscountAmount: number
  TotalAmount: number
  TableOrNote: string | null
  CurrencySymbol: string
  GoogleReviewURL: string | null
  InstagramURL: string | null
  InstagramHandle: string | null
  WhatsAppNumber: string | null
  Items: Array<{
    OrderItemID: number
    ItemName: string
    VariantLabel: string | null
    Quantity: number
    UnitPrice: number
    LineTotal: number
  }>
}

const ISSUE_TAGS = ['Delayed Order', 'Food Cold', 'Wrong Item', 'Taste / Spice Issue']

export default function OrderTrackerPage() {
  const { slug = 'twister-potato', orderNumber = '' } = useParams()
  const [searchParams] = useSearchParams()
  const dateParam = searchParams.get('date') || undefined

  const [order, setOrder] = useState<TrackedOrder | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // 1-5 Star Zero-Table CSAT Gate
  const [rating, setRating] = useState<number>(0)
  const [selectedTags, setSelectedTags] = useState<string[]>([])
  const [issueComment, setIssueComment] = useState('')

  const fetchOrder = useCallback(async () => {
    try {
      const res = await api.get<{ data: TrackedOrder }>(`/public/${slug}/orders/${orderNumber}`, {
        params: dateParam ? { date: dateParam } : undefined,
      })
      setOrder(res.data.data)
      setError(null)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Order not found'))
    } finally {
      setLoading(false)
    }
  }, [slug, orderNumber, dateParam])

  useEffect(() => {
    fetchOrder()
    const id = window.setInterval(fetchOrder, 6000)
    return () => window.clearInterval(id)
  }, [fetchOrder])

  if (loading) {
    return (
      <div className="min-h-dvh bg-slate-50 flex items-center justify-center p-6 text-slate-600 text-sm">
        Loading live token status...
      </div>
    )
  }

  if (error || !order) {
    return (
      <div className="min-h-dvh bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-sm w-full bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-3">
          <p className="text-sm text-rose-600 font-semibold">{error || 'Order not found'}</p>
          <Link
            to={`/s/${slug}`}
            className="inline-block px-4 py-2 rounded-xl bg-amber-600 text-white text-sm font-bold"
          >
            Back to Menu
          </Link>
        </div>
      </div>
    )
  }

  const steps = ['pending', 'preparing', 'completed'] as const
  const activeStepIdx = steps.indexOf(order.OrderStatus === 'cancelled' ? 'pending' : order.OrderStatus)

  const toggleTag = (t: string) => {
    setSelectedTags((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]))
  }

  const buildWhatsAppRescueUrl = () => {
    const num = (order.WhatsAppNumber || '').replace(/\D/g, '')
    const msg = `Hi! Order ${order.OrderNumber} (${order.TableOrNote || 'Counter'}) rated ${rating}★. Issue: ${
      selectedTags.join(', ') || 'General feedback'
    }. ${issueComment}`.trim()
    return `https://wa.me/${num}?text=${encodeURIComponent(msg)}`
  }

  return (
    <div className="min-h-dvh bg-slate-50 py-4 px-3">
      <div className="mobile-frame bg-white rounded-3xl border border-slate-200 shadow-sm p-5 space-y-5">
        <div className="flex items-center justify-between">
          <Link to={`/s/${slug}`} className="text-xs font-bold text-amber-700 hover:underline">
            ← Back to Menu
          </Link>
          <span className="text-xs text-slate-400">{order.OrderDate}</span>
        </div>

        {/* Big Counter Token */}
        <div className="text-center py-4 rounded-2xl bg-amber-50 border border-amber-200 space-y-1">
          <div className="text-xs font-bold uppercase tracking-wider text-amber-700">Your Token Number</div>
          <div className="text-4xl font-black tracking-tight text-slate-900">{order.OrderNumber}</div>
          {order.TableOrNote && (
            <div className="text-xs font-semibold text-slate-600">📌 {order.TableOrNote}</div>
          )}
        </div>

        {/* Live 3-Stage Status */}
        {order.OrderStatus === 'cancelled' ? (
          <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-center text-sm font-bold text-rose-700">
            This order was cancelled. Please check with the counter.
          </div>
        ) : (
          <div className="space-y-2">
            <div className="grid grid-cols-3 gap-2 text-center text-xs font-bold">
              {steps.map((s, idx) => {
                const done = idx <= activeStepIdx
                return (
                  <div
                    key={s}
                    className={`py-2.5 px-2 rounded-xl border ${
                      done
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-slate-50 text-slate-400 border-slate-200'
                    }`}
                  >
                    {s === 'pending' ? '1. Placed' : s === 'preparing' ? '2. Preparing' : '3. Ready!'}
                  </div>
                )
              })}
            </div>
            <p className="text-center text-xs text-slate-500">
              {order.OrderStatus === 'completed'
                ? '🎉 Your order is ready / served — enjoy!'
                : 'Auto-refreshing every 6 seconds...'}
            </p>
          </div>
        )}

        {/* 1-5 Star CSAT Gate (shows when completed) */}
        {order.OrderStatus === 'completed' && (
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3">
            <div className="text-center">
              <div className="text-sm font-bold text-slate-900">How was your order?</div>
              <p className="text-xs text-slate-500">Tap a star to share quick feedback</p>
              <div className="flex justify-center gap-2 mt-2">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRating(star)}
                    className={`text-2xl transition transform hover:scale-110 ${
                      star <= rating ? 'opacity-100' : 'opacity-30'
                    }`}
                  >
                    ⭐
                  </button>
                ))}
              </div>
            </div>

            {rating >= 4 && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-center space-y-2">
                <p className="text-xs font-semibold text-emerald-800">
                  Thank you for the {rating}★ love! Help our stall grow with a quick review:
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  {order.GoogleReviewURL && (
                    <a
                      href={order.GoogleReviewURL}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold"
                    >
                      ⭐ Post on Google Reviews
                    </a>
                  )}
                  {order.InstagramURL && (
                    <a
                      href={order.InstagramURL}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold"
                    >
                      📸 Share on Instagram
                    </a>
                  )}
                </div>
              </div>
            )}

            {rating >= 1 && rating <= 3 && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-2.5">
                <p className="text-xs font-bold text-amber-900">
                  Sorry it wasn&apos;t 5★! Tell us immediately so we can fix it right now:
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {ISSUE_TAGS.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleTag(tag)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                        selectedTags.includes(tag)
                          ? 'bg-amber-600 text-white border-amber-600'
                          : 'bg-white text-slate-700 border-slate-200'
                      }`}
                    >
                      {tag}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={issueComment}
                  onChange={(e) => setIssueComment(e.target.value)}
                  placeholder="Optional details for the owner..."
                  className="w-full px-3 py-1.5 rounded-lg border border-amber-200 bg-white text-xs"
                />
                {order.WhatsAppNumber && (
                  <a
                    href={buildWhatsAppRescueUrl()}
                    target="_blank"
                    rel="noreferrer"
                    className="block w-full text-center py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold"
                  >
                    💬 Alert Owner Immediately on WhatsApp
                  </a>
                )}
              </div>
            )}
          </div>
        )}

        {/* Itemized Receipt */}
        <div className="space-y-2 border-t border-slate-100 pt-3">
          <div className="text-xs font-bold uppercase text-slate-400">Order Summary</div>
          {order.Items.map((it) => (
            <div key={it.OrderItemID} className="flex justify-between text-sm">
              <span className="text-slate-700">
                {it.Quantity}× {it.ItemName}
                {it.VariantLabel ? ` (${it.VariantLabel})` : ''}
              </span>
              <span className="font-semibold text-slate-900">
                {order.CurrencySymbol}{it.LineTotal}
              </span>
            </div>
          ))}
          {order.DiscountAmount > 0 && (
            <div className="flex justify-between text-xs font-semibold text-emerald-700">
              <span>Discount ({order.DiscountSource})</span>
              <span>-{order.CurrencySymbol}{order.DiscountAmount}</span>
            </div>
          )}
          <div className="flex justify-between text-base font-extrabold text-slate-900 pt-2 border-t border-slate-100">
            <span>Total ({order.PaymentMode.toUpperCase()})</span>
            <span>{order.CurrencySymbol}{order.TotalAmount}</span>
          </div>
        </div>

        {/* Arcade Shortcut */}
        {order.OrderStatus !== 'completed' && order.OrderStatus !== 'cancelled' && (
          <Link
            to={`/s/${slug}`}
            className="block w-full text-center py-3 rounded-xl bg-slate-900 text-white text-xs font-bold"
          >
            🎮 Play Wait-Time Arcade While Waiting
          </Link>
        )}
      </div>
    </div>
  )
}
