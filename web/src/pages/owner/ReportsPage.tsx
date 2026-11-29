import { useCallback, useEffect, useState } from 'react'
import { api, getApiErrorMessage } from '@/lib/api'

type ReportsData = {
  from: string
  to: string
  currencySymbol: string
  dailySales: Array<{ OrderDate: string; OrdersCount: number; CompletedCount: number; Revenue: number; Discounts: number; RepeatCount: number }>
  topDishes: Array<{ ItemID: number; ItemName: string; UnitsSold: number; GrossRevenue: number }>
  stockConsumption: Array<{ IngredientID: number; IngredientName: string; Unit: string; OrderUsedQty: number; RestockedQty: number; WastageQty: number; ConsumedCost: number }>
  expenseByCategory: Array<{ Category: string; Entries: number; TotalAmount: number; OperatingAmount: number }>
}

export default function ReportsPage() {
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [tab, setTab] = useState<'sales' | 'stock' | 'expenses'>('sales')
  const [data, setData] = useState<ReportsData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await api.get<{ data: ReportsData }>('/owner/reports', {
        params: { from: from || undefined, to: to || undefined },
      })
      setData(res.data.data)
      if (!from) setFrom(res.data.data.from)
      if (!to) setTo(res.data.data.to)
      setError(null)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load reports'))
    } finally {
      setLoading(false)
    }
  }, [from, to])

  useEffect(() => {
    load()
  }, [load])

  const exportCsv = () => {
    if (!data) return
    let rows: string[][] = []
    if (tab === 'sales') {
      rows = [
        ['Date', 'Orders', 'Completed', 'Revenue', 'Discounts', 'RepeatOrders'],
        ...data.dailySales.map((d) => [d.OrderDate, String(d.OrdersCount), String(d.CompletedCount), String(d.Revenue), String(d.Discounts), String(d.RepeatCount)]),
      ]
    } else if (tab === 'stock') {
      rows = [
        ['Ingredient', 'Unit', 'OrderUsed', 'Restocked', 'Wastage', 'Cost'],
        ...data.stockConsumption.map((s) => [s.IngredientName, s.Unit, String(s.OrderUsedQty), String(s.RestockedQty), String(s.WastageQty), String(s.ConsumedCost)]),
      ]
    } else {
      rows = [
        ['Category', 'Entries', 'TotalAmount', 'OperatingAmount'],
        ...data.expenseByCategory.map((e) => [e.Category, String(e.Entries), String(e.TotalAmount), String(e.OperatingAmount)]),
      ]
    }
    const csv = rows.map((r) => r.map((v) => `"${v.replace(/"/g, '""')}"`).join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `report_${tab}_${data.from}_${data.to}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  if (loading && !data) return <div className="text-sm text-slate-500">Loading reports...</div>
  if (error || !data) return <div className="text-sm text-rose-600">{error || 'No report data'}</div>
  const cur = data.currencySymbol

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900">All-in-One Business Reports</h1>
          <p className="text-xs text-slate-500">Analyze sales velocity, top dishes, stock consumption, and category expenses.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs" />
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs" />
          <button type="button" onClick={exportCsv} className="px-3.5 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold">
            Export CSV
          </button>
        </div>
      </div>

      <div className="flex gap-2">
        {(['sales', 'stock', 'expenses'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`px-4 py-2 rounded-xl text-xs font-bold capitalize border ${
              tab === t ? 'bg-rose-600 text-white border-rose-600' : 'bg-white text-slate-600 border-slate-200'
            }`}
          >
            {t} Report
          </button>
        ))}
      </div>

      {tab === 'sales' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4">
            <h2 className="text-sm font-bold mb-3">Daily Sales</h2>
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 font-bold text-slate-500">
                <tr><th className="p-2">Date</th><th className="p-2">Completed</th><th className="p-2">Revenue</th><th className="p-2">Discounts</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.dailySales.map((d) => (
                  <tr key={d.OrderDate}><td className="p-2">{d.OrderDate}</td><td className="p-2">{d.CompletedCount}</td><td className="p-2 font-bold">{cur}{d.Revenue}</td><td className="p-2">{cur}{d.Discounts}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4">
            <h2 className="text-sm font-bold mb-3">Top Performing Dishes</h2>
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 font-bold text-slate-500">
                <tr><th className="p-2">Dish</th><th className="p-2">Units</th><th className="p-2">Revenue</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.topDishes.map((d) => (
                  <tr key={d.ItemID}><td className="p-2 font-semibold">{d.ItemName}</td><td className="p-2">{d.UnitsSold}</td><td className="p-2 font-bold">{cur}{d.GrossRevenue}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'stock' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 font-bold text-slate-500">
              <tr><th className="p-2">Ingredient</th><th className="p-2">Used in Orders</th><th className="p-2">Restocked</th><th className="p-2">Wastage</th><th className="p-2">Consumed Cost</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.stockConsumption.map((s) => (
                <tr key={s.IngredientID}>
                  <td className="p-2 font-bold">{s.IngredientName}</td>
                  <td className="p-2">{Math.round(s.OrderUsedQty * 100) / 100} {s.Unit}</td>
                  <td className="p-2 text-emerald-700">{Math.round(s.RestockedQty * 100) / 100} {s.Unit}</td>
                  <td className="p-2 text-rose-700">{Math.round(s.WastageQty * 100) / 100} {s.Unit}</td>
                  <td className="p-2 font-bold">{cur}{Math.round(s.ConsumedCost * 100) / 100}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'expenses' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 font-bold text-slate-500">
              <tr><th className="p-2">Category</th><th className="p-2">Entries</th><th className="p-2">Total Cash Out</th><th className="p-2">Non-Stock Operating</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.expenseByCategory.map((e) => (
                <tr key={e.Category}>
                  <td className="p-2 font-bold capitalize">{e.Category.replace('_', ' ')}</td>
                  <td className="p-2">{e.Entries}</td>
                  <td className="p-2 font-bold">{cur}{e.TotalAmount}</td>
                  <td className="p-2">{cur}{e.OperatingAmount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
