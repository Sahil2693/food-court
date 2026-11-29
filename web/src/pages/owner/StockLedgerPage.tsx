import { useCallback, useEffect, useState } from 'react'
import { api, getApiErrorMessage } from '@/lib/api'

type TxRow = {
  TransactionID: number
  TransactionDate: string
  IngredientName: string
  Unit: string
  ChangeQty: number
  Reason: string
  UnitCost: number
  OrderNumber: string | null
  Notes: string | null
  ActorName: string | null
  Created: string
}

export default function StockLedgerPage() {
  const [rows, setRows] = useState<TxRow[]>([])
  const [reason, setReason] = useState('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await api.get<{ data: TxRow[] }>('/owner/inventory/transactions', {
        params: {
          reason,
          from: from || undefined,
          to: to || undefined,
        },
      })
      setRows(res.data.data)
      setError(null)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load stock ledger'))
    } finally {
      setLoading(false)
    }
  }, [reason, from, to])

  useEffect(() => {
    load()
  }, [load])

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-extrabold text-slate-900">Stock Movement Ledger</h1>
        <p className="text-xs text-slate-500">
          Complete audit log of order deductions, cancellations, restocks, wastage, and adjustments.
        </p>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 flex flex-wrap items-center gap-3">
        <select
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
        >
          <option value="all">All Reasons</option>
          <option value="order_deduction">Order Deduction</option>
          <option value="order_restore">Order Restore</option>
          <option value="restock">Restock</option>
          <option value="wastage">Wastage</option>
          <option value="adjustment">Adjustment</option>
        </select>
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-300 text-xs" />
        <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-300 text-xs" />
      </div>

      {error && <div className="p-3 rounded-xl bg-rose-50 text-xs text-rose-700">{error}</div>}

      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 font-bold uppercase text-slate-500 border-b border-slate-200">
            <tr>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Ingredient</th>
              <th className="px-4 py-3">Reason</th>
              <th className="px-4 py-3">Change</th>
              <th className="px-4 py-3">Order / Notes</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-500">Loading ledger...</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-500">No stock movements recorded.</td></tr>
            ) : (
              rows.map((r) => (
                <tr key={r.TransactionID} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 text-slate-500">{r.TransactionDate}</td>
                  <td className="px-4 py-2.5 font-bold text-slate-900">{r.IngredientName}</td>
                  <td className="px-4 py-2.5">
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 font-semibold capitalize">
                      {r.Reason.replace('_', ' ')}
                    </span>
                  </td>
                  <td className={`px-4 py-2.5 font-extrabold ${r.ChangeQty > 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                    {r.ChangeQty > 0 ? `+${r.ChangeQty}` : r.ChangeQty} {r.Unit}
                  </td>
                  <td className="px-4 py-2.5 text-slate-600">
                    {r.OrderNumber ? <span className="font-bold mr-1.5">{r.OrderNumber}</span> : null}
                    {r.Notes || '-'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
