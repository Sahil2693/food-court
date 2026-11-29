import { useCallback, useEffect, useState } from 'react'
import { api, getApiErrorMessage } from '@/lib/api'

type ExpenseRow = {
  ExpenseID: number
  Title: string
  Category: 'raw_material' | 'utilities' | 'packaging' | 'staff' | 'other'
  PaymentMode: 'cash' | 'upi' | 'card' | 'bank'
  Amount: number
  ExpenseDate: string
  StockTransactionID: number | null
  Notes: string | null
}

export default function ExpensesPage() {
  const [expenses, setExpenses] = useState<ExpenseRow[]>([])
  const [currency, setCurrency] = useState('₹')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<ExpenseRow | null>(null)
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState<ExpenseRow['Category']>('raw_material')
  const [paymentMode, setPaymentMode] = useState<ExpenseRow['PaymentMode']>('cash')
  const [amount, setAmount] = useState('')
  const [expenseDate, setExpenseDate] = useState('')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await api.get<{
        data: { from: string; to: string; currencySymbol: string; expenses: ExpenseRow[] }
      }>('/owner/expenses', {
        params: { from: from || undefined, to: to || undefined, category: categoryFilter },
      })
      setExpenses(res.data.data.expenses)
      setCurrency(res.data.data.currencySymbol)
      if (!from) setFrom(res.data.data.from)
      if (!to) setTo(res.data.data.to)
      setError(null)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load expenses'))
    } finally {
      setLoading(false)
    }
  }, [from, to, categoryFilter])

  useEffect(() => {
    load()
  }, [load])

  const openAdd = () => {
    setEditing(null)
    setTitle('')
    setCategory('raw_material')
    setPaymentMode('cash')
    setAmount('')
    setExpenseDate(to || '')
    setNotes('')
    setFormOpen(true)
  }

  const openEdit = (row: ExpenseRow) => {
    setEditing(row)
    setTitle(row.Title)
    setCategory(row.Category)
    setPaymentMode(row.PaymentMode)
    setAmount(String(row.Amount))
    setExpenseDate(row.ExpenseDate)
    setNotes(row.Notes ?? '')
    setFormOpen(true)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try {
      const payload = {
        Title: title.trim(),
        Category: category,
        PaymentMode: paymentMode,
        Amount: Number(amount),
        ExpenseDate: expenseDate || undefined,
        Notes: notes.trim() || null,
      }
      if (editing) {
        await api.put(`/owner/expenses/${editing.ExpenseID}`, payload)
      } else {
        await api.post('/owner/expenses', payload)
      }
      setFormOpen(false)
      await load()
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to save expense'))
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (id: number) => {
    if (!window.confirm('Delete this expense entry?')) return
    try {
      await api.delete(`/owner/expenses/${id}`)
      await load()
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to delete expense'))
    }
  }

  const total = expenses.reduce((s, e) => s + e.Amount, 0)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900">Daily Expenses</h1>
          <p className="text-xs text-slate-500">
            Track raw materials, utilities, packaging, and staff costs. Restock-linked entries prevent COGS double-counting.
          </p>
        </div>
        <button type="button" onClick={openAdd} className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold">
          + Add Expense
        </button>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs" />
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs" />
          <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-semibold">
            <option value="all">All Categories</option>
            <option value="raw_material">Raw Material</option>
            <option value="utilities">Utilities</option>
            <option value="packaging">Packaging</option>
            <option value="staff">Staff</option>
            <option value="other">Other</option>
          </select>
        </div>
        <div className="text-sm font-extrabold text-slate-900">
          Period Total: {currency}{Math.round(total * 100) / 100}
        </div>
      </div>

      {error && <div className="p-3 rounded-xl bg-rose-50 text-xs text-rose-700">{error}</div>}

      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs font-bold uppercase text-slate-500 border-b border-slate-200">
            <tr>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Title</th>
              <th className="px-4 py-3">Category</th>
              <th className="px-4 py-3">Mode</th>
              <th className="px-4 py-3">Amount</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">Loading...</td></tr>
            ) : expenses.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">No expenses in this range.</td></tr>
            ) : (
              expenses.map((e) => (
                <tr key={e.ExpenseID} className="hover:bg-slate-50">
                  <td className="px-4 py-3 text-xs text-slate-500">{e.ExpenseDate}</td>
                  <td className="px-4 py-3 font-semibold text-slate-900">
                    {e.Title}
                    {e.StockTransactionID && (
                      <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 font-bold">
                        Stock-Linked
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs capitalize">{e.Category.replace('_', ' ')}</td>
                  <td className="px-4 py-3 text-xs uppercase font-bold text-slate-600">{e.PaymentMode}</td>
                  <td className="px-4 py-3 font-extrabold text-slate-900">{currency}{e.Amount}</td>
                  <td className="px-4 py-3 text-right space-x-2">
                    <button type="button" onClick={() => openEdit(e)} className="text-xs font-semibold text-slate-700 hover:underline">
                      Edit
                    </button>
                    <button type="button" onClick={() => handleDelete(e.ExpenseID)} className="text-xs font-semibold text-rose-600 hover:underline">
                      Delete
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {formOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleSave} className="max-w-md w-full bg-white rounded-2xl p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">{editing ? 'Edit Expense' : 'Record Expense'}</h3>
              <button type="button" onClick={() => setFormOpen(false)}>✕</button>
            </div>
            <input type="text" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title (e.g. LPG Cylinder, Paper Cups)" className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            <div className="grid grid-cols-2 gap-3">
              <select value={category} onChange={(e) => setCategory(e.target.value as ExpenseRow['Category'])} className="px-3 py-2 rounded-lg border border-slate-300 text-sm">
                <option value="raw_material">Raw Material</option>
                <option value="utilities">Utilities</option>
                <option value="packaging">Packaging</option>
                <option value="staff">Staff</option>
                <option value="other">Other</option>
              </select>
              <select value={paymentMode} onChange={(e) => setPaymentMode(e.target.value as ExpenseRow['PaymentMode'])} className="px-3 py-2 rounded-lg border border-slate-300 text-sm">
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="card">Card</option>
                <option value="bank">Bank</option>
              </select>
              <input type="number" step="0.01" min="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={`Amount (${currency})`} className="px-3 py-2 rounded-lg border border-slate-300 text-sm" />
              <input type="date" value={expenseDate} onChange={(e) => setExpenseDate(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional notes" className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            <button type="submit" disabled={saving} className="w-full py-2.5 rounded-xl bg-rose-600 text-white text-sm font-bold">
              {saving ? 'Saving...' : 'Save Expense'}
            </button>
          </form>
        </div>
      )}
    </div>
  )
}
