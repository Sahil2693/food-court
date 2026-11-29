import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, getApiErrorMessage } from '@/lib/api'

type DayEndData = {
  date: string
  currencySymbol: string
  sales: {
    TotalOrders: number
    CompletedOrders: number
    CancelledOrders: number
    OpenOrders: number
    GrossSales: number
    TotalDiscounts: number
    NetSales: number
    CashSales: number
    UpiSales: number
    CardSales: number
    UnpaidSales: number
    RepeatOrders: number
  }
  costs: {
    ConsumedCOGS: number
    WastageCost: number
    OperatingExpenses: number
    LinkedRestockExpenses: number
    TotalCashOutExpenses: number
  }
  profit: {
    AccountingNetProfit: number
    CashflowNet: number
  }
  unmappedMenuItems: number
  tomorrowRestockList: Array<{
    IngredientID: number
    Name: string
    Unit: string
    CurrentStock: number
    MinThreshold: number
    AvgDailyUsage: number
    SuggestedBuyQty: number
    EstimatedBuyCost: number
  }>
}

export default function DayEndPage() {
  const [date, setDate] = useState('')
  const [data, setData] = useState<DayEndData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await api.get<{ data: DayEndData }>('/owner/day-end', {
        params: date ? { date } : undefined,
      })
      setData(res.data.data)
      if (!date) setDate(res.data.data.date)
      setError(null)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load day-end summary'))
    } finally {
      setLoading(false)
    }
  }, [date])

  useEffect(() => {
    load()
  }, [load])

  if (loading && !data) return <div className="text-sm text-slate-500">Calculating Day-End Close...</div>
  if (error || !data) return <div className="text-sm text-rose-600">{error || 'No summary'}</div>

  const cur = data.currencySymbol

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900">Day-End Summary &amp; Restock Forecast</h1>
          <p className="text-xs text-slate-500">
            Reconciles completed orders, consumed recipe COGS vs. operating expenses, and tomorrow&apos;s shopping list.
          </p>
        </div>
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold"
        />
      </div>

      {data.sales.OpenOrders > 0 && (
        <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-900">
          ⚠️ {data.sales.OpenOrders} order(s) are still pending/preparing for {data.date}. Complete or cancel them for final closeout.
        </div>
      )}

      {data.unmappedMenuItems > 0 && (
        <div className="p-3 rounded-2xl bg-blue-50 border border-blue-200 text-xs text-blue-900 flex items-center justify-between">
          <span>
            💡 <strong>{data.unmappedMenuItems}</strong> menu item(s) have no recipe mapped yet—map them in Menu &amp; Recipes for exact dish COGS.
          </span>
          <Link to="/owner/items" className="font-bold underline">Map Recipes →</Link>
        </div>
      )}

      {/* Headline Financial Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs font-semibold text-slate-500">Net Sales ({data.sales.CompletedOrders} orders)</div>
          <div className="text-2xl font-black text-slate-900 mt-1">{cur}{data.sales.NetSales}</div>
          <div className="text-[11px] text-slate-400 mt-1">
            Discounts: {cur}{data.sales.TotalDiscounts} • Repeat: {data.sales.RepeatOrders}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs font-semibold text-slate-500">Consumed Recipe COGS + Wastage</div>
          <div className="text-2xl font-black text-amber-700 mt-1">
            {cur}{Math.round((data.costs.ConsumedCOGS + data.costs.WastageCost) * 100) / 100}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            COGS {cur}{data.costs.ConsumedCOGS} • Waste {cur}{data.costs.WastageCost}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs font-semibold text-slate-500">Operating Expenses</div>
          <div className="text-2xl font-black text-rose-700 mt-1">{cur}{data.costs.OperatingExpenses}</div>
          <div className="text-[11px] text-slate-400 mt-1">
            (+ {cur}{data.costs.LinkedRestockExpenses} stock purchases excluded from COGS)
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs font-semibold text-slate-500">Accounting Net Profit</div>
          <div className={`text-2xl font-black mt-1 ${data.profit.AccountingNetProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
            {cur}{data.profit.AccountingNetProfit}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">Cashflow Net: {cur}{data.profit.CashflowNet}</div>
        </div>
      </div>

      {/* Payment Breakdown */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4">
        <h2 className="text-sm font-bold text-slate-900 mb-3">Payment Mode Breakdown</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
          <div className="p-3 rounded-xl bg-slate-50"><div className="text-xs text-slate-500">Cash</div><div className="font-extrabold">{cur}{data.sales.CashSales}</div></div>
          <div className="p-3 rounded-xl bg-slate-50"><div className="text-xs text-slate-500">UPI / GPay</div><div className="font-extrabold">{cur}{data.sales.UpiSales}</div></div>
          <div className="p-3 rounded-xl bg-slate-50"><div className="text-xs text-slate-500">Card</div><div className="font-extrabold">{cur}{data.sales.CardSales}</div></div>
          <div className="p-3 rounded-xl bg-slate-50"><div className="text-xs text-slate-500">Unpaid / Pending</div><div className="font-extrabold">{cur}{data.sales.UnpaidSales}</div></div>
        </div>
      </div>

      {/* Tomorrow's Restock Needed */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900">Tomorrow&apos;s Restock List (Based on Threshold + 7-Day Velocity)</h2>
          <Link to="/owner/ingredients" className="text-xs font-bold text-rose-600 hover:underline">Restock Now →</Link>
        </div>
        {data.tomorrowRestockList.length === 0 ? (
          <p className="text-xs text-emerald-700 bg-emerald-50 p-3 rounded-xl">All ingredients look healthy for tomorrow!</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 font-bold uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2">Ingredient</th>
                  <th className="px-3 py-2">Current</th>
                  <th className="px-3 py-2">7-Day Avg/Day</th>
                  <th className="px-3 py-2">Suggested Buy</th>
                  <th className="px-3 py-2">Est. Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.tomorrowRestockList.map((r) => (
                  <tr key={r.IngredientID}>
                    <td className="px-3 py-2 font-bold text-slate-900">{r.Name}</td>
                    <td className="px-3 py-2 text-rose-700 font-semibold">{r.CurrentStock} {r.Unit}</td>
                    <td className="px-3 py-2 text-slate-600">{r.AvgDailyUsage} {r.Unit}</td>
                    <td className="px-3 py-2 font-extrabold text-emerald-700">{r.SuggestedBuyQty} {r.Unit}</td>
                    <td className="px-3 py-2 font-semibold">{cur}{r.EstimatedBuyCost}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
