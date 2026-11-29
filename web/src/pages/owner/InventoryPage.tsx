import { useCallback, useEffect, useState } from 'react'
import { api, getApiErrorMessage } from '@/lib/api'
import { useAuthStore } from '@/stores/authStore'

type LangInfo = { LanguageCode: string; Name: string; NativeName: string }

type IngredientRow = {
  IngredientID: number
  Unit: 'g' | 'kg' | 'ml' | 'L' | 'pcs'
  CurrentStock: number
  MinThreshold: number
  AvgCostPerUnit: number
  IsActive: 0 | 1
  IsLowStock: boolean
  Name: string
  Translations: Record<string, string>
}

export default function InventoryPage() {
  const { hasPermission } = useAuthStore()
  const canCreate = hasPermission('Ingredient_List', 'Insert')
  const canUpdate = hasPermission('Ingredient_List', 'Update')
  const canRestock = hasPermission('Ingredient_List', 'RestockInventory')

  const [ingredients, setIngredients] = useState<IngredientRow[]>([])
  const [languages, setLanguages] = useState<LangInfo[]>([])
  const [currency, setCurrency] = useState('₹')
  const [search, setSearch] = useState('')
  const [onlyLow, setOnlyLow] = useState(false)
  const [loading, setLoading] = useState(true)
  const [toast, setToast] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Add/Edit Modal
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<IngredientRow | null>(null)
  const [unit, setUnit] = useState<IngredientRow['Unit']>('g')
  const [currentStock, setCurrentStock] = useState('0')
  const [minThreshold, setMinThreshold] = useState('0')
  const [avgCost, setAvgCost] = useState('0')
  const [translations, setTranslations] = useState<Record<string, string>>({ en: '' })
  const [saving, setSaving] = useState(false)

  // Stock Action Modal (Restock / Wastage / Adjust)
  const [actionMode, setActionMode] = useState<'restock' | 'wastage' | 'adjust' | null>(null)
  const [actionTarget, setActionTarget] = useState<IngredientRow | null>(null)
  const [actionQty, setActionQty] = useState('')
  const [actionCost, setActionCost] = useState('')
  const [actionNotes, setActionNotes] = useState('')
  const [logExpense, setLogExpense] = useState(true)
  const [expensePayMode, setExpensePayMode] = useState<'cash' | 'upi' | 'card' | 'bank'>('cash')

  const showToast = (msg: string) => {
    setToast(msg)
    window.setTimeout(() => setToast((p) => (p === msg ? null : p)), 3500)
  }

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await api.get<{
        data: { currencySymbol: string; languages: LangInfo[]; ingredients: IngredientRow[] }
      }>('/owner/inventory', {
        params: {
          search: search.trim() || undefined,
          lowStock: onlyLow ? '1' : undefined,
        },
      })
      setIngredients(res.data.data.ingredients)
      setLanguages(res.data.data.languages)
      setCurrency(res.data.data.currencySymbol)
      setError(null)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load inventory'))
    } finally {
      setLoading(false)
    }
  }, [search, onlyLow])

  useEffect(() => {
    load()
  }, [load])

  const openAdd = () => {
    setEditing(null)
    setUnit('g')
    setCurrentStock('0')
    setMinThreshold('100')
    setAvgCost('0')
    const initTr: Record<string, string> = {}
    languages.forEach((l) => {
      initTr[l.LanguageCode] = ''
    })
    setTranslations(initTr)
    setFormOpen(true)
  }

  const openEdit = (row: IngredientRow) => {
    setEditing(row)
    setUnit(row.Unit)
    setCurrentStock(String(row.CurrentStock))
    setMinThreshold(String(row.MinThreshold))
    setAvgCost(String(row.AvgCostPerUnit))
    const initTr: Record<string, string> = {}
    languages.forEach((l) => {
      initTr[l.LanguageCode] = row.Translations[l.LanguageCode] ?? ''
    })
    setTranslations(initTr)
    setFormOpen(true)
  }

  const handleSaveIngredient = async (e: React.FormEvent) => {
    e.preventDefault()
    const cleanedTr: Record<string, string> = {}
    for (const [k, v] of Object.entries(translations)) {
      if (v.trim()) cleanedTr[k] = v.trim()
    }
    if (Object.keys(cleanedTr).length === 0) {
      setError('Enter at least one language name')
      return
    }
    setSaving(true)
    try {
      const payload = {
        Unit: unit,
        CurrentStock: Number(currentStock) || 0,
        MinThreshold: Number(minThreshold) || 0,
        AvgCostPerUnit: Number(avgCost) || 0,
        IsActive: 1,
        Translations: cleanedTr,
      }
      if (editing) {
        await api.put(`/owner/inventory/${editing.IngredientID}`, payload)
        showToast('Ingredient updated')
      } else {
        await api.post('/owner/inventory', payload)
        showToast('Ingredient added')
      }
      setFormOpen(false)
      await load()
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to save ingredient'))
    } finally {
      setSaving(false)
    }
  }

  const openAction = (row: IngredientRow, mode: 'restock' | 'wastage' | 'adjust') => {
    setActionTarget(row)
    setActionMode(mode)
    setActionQty(mode === 'adjust' ? String(row.CurrentStock) : '')
    setActionCost(String(row.AvgCostPerUnit))
    setActionNotes('')
    setLogExpense(true)
  }

  const handleActionSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!actionTarget || !actionMode) return
    setSaving(true)
    try {
      if (actionMode === 'restock') {
        const res = await api.post<{ message: string }>(`/owner/inventory/${actionTarget.IngredientID}/restock`, {
          Quantity: Number(actionQty),
          UnitCost: Number(actionCost),
          Notes: actionNotes || null,
          LogExpense: logExpense,
          ExpensePaymentMode: expensePayMode,
        })
        showToast(res.data.message)
      } else if (actionMode === 'wastage') {
        const res = await api.post<{ message: string }>(`/owner/inventory/${actionTarget.IngredientID}/wastage`, {
          Quantity: Number(actionQty),
          Notes: actionNotes || null,
        })
        showToast(res.data.message)
      } else {
        const res = await api.post<{ message: string }>(`/owner/inventory/${actionTarget.IngredientID}/adjust`, {
          NewStock: Number(actionQty),
          Notes: actionNotes || null,
        })
        showToast(res.data.message)
      }
      setActionMode(null)
      await load()
    } catch (err) {
      setError(getApiErrorMessage(err, 'Stock action failed'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900">Stock &amp; Inventory</h1>
          <p className="text-xs text-slate-500">
            Real-time raw material quantities, low-stock alerts, restocking, and wastage control.
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={openAdd}
            className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700"
          >
            + Add Ingredient
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search ingredient..."
          className="flex-1 min-w-[200px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
        />
        <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={onlyLow}
            onChange={(e) => setOnlyLow(e.target.checked)}
            className="rounded text-rose-600"
          />
          Show Low-Stock Only
        </label>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
          {error}
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs font-bold uppercase text-slate-500 border-b border-slate-200">
            <tr>
              <th className="px-4 py-3">Ingredient</th>
              <th className="px-4 py-3">Current Stock</th>
              <th className="px-4 py-3">Min Threshold</th>
              <th className="px-4 py-3">Avg Cost / Unit</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                  Loading ingredients...
                </td>
              </tr>
            ) : ingredients.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                  No ingredients found.
                </td>
              </tr>
            ) : (
              ingredients.map((row) => (
                <tr key={row.IngredientID} className={row.IsLowStock ? 'bg-rose-50/40' : 'hover:bg-slate-50'}>
                  <td className="px-4 py-3">
                    <div className="font-bold text-slate-900">{row.Name}</div>
                    {row.IsLowStock && (
                      <span className="inline-block text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 mt-0.5">
                        LOW STOCK
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 font-extrabold text-slate-900">
                    {row.CurrentStock} <span className="text-xs font-normal text-slate-500">{row.Unit}</span>
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {row.MinThreshold} {row.Unit}
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {currency}{row.AvgCostPerUnit} / {row.Unit}
                  </td>
                  <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                    {canRestock && (
                      <button
                        type="button"
                        onClick={() => openAction(row, 'restock')}
                        className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700"
                      >
                        + Restock
                      </button>
                    )}
                    {canUpdate && (
                      <>
                        <button
                          type="button"
                          onClick={() => openAction(row, 'wastage')}
                          className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 text-xs font-semibold"
                        >
                          Wastage
                        </button>
                        <button
                          type="button"
                          onClick={() => openAction(row, 'adjust')}
                          className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold"
                        >
                          Adjust
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(row)}
                          className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold"
                        >
                          Edit
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Add/Edit Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveIngredient} className="max-w-md w-full bg-white rounded-2xl p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">{editing ? 'Edit Ingredient' : 'Add Ingredient'}</h3>
              <button type="button" onClick={() => setFormOpen(false)}>✕</button>
            </div>

            {languages.map((l) => (
              <div key={l.LanguageCode}>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Name ({l.NativeName})
                </label>
                <input
                  type="text"
                  required={l.LanguageCode === languages[0]?.LanguageCode}
                  value={translations[l.LanguageCode] ?? ''}
                  onChange={(e) => setTranslations((p) => ({ ...p, [l.LanguageCode]: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
            ))}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Unit</label>
                <select
                  value={unit}
                  onChange={(e) => setUnit(e.target.value as IngredientRow['Unit'])}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                >
                  <option value="g">g (Grams)</option>
                  <option value="kg">kg (Kilograms)</option>
                  <option value="ml">ml (Milliliters)</option>
                  <option value="L">L (Liters)</option>
                  <option value="pcs">pcs (Pieces)</option>
                </select>
              </div>
              {!editing && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Opening Stock</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={currentStock}
                    onChange={(e) => setCurrentStock(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Min Alert Threshold</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={minThreshold}
                  onChange={(e) => setMinThreshold(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Cost per {unit} ({currency})</label>
                <input
                  type="number"
                  step="0.0001"
                  min="0"
                  value={avgCost}
                  onChange={(e) => setAvgCost(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 rounded-xl bg-rose-600 text-white text-sm font-bold"
            >
              {saving ? 'Saving...' : 'Save Ingredient'}
            </button>
          </form>
        </div>
      )}

      {/* Restock / Wastage / Adjust Modal */}
      {actionMode && actionTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleActionSubmit} className="max-w-sm w-full bg-white rounded-2xl p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold capitalize">
                {actionMode}: {actionTarget.Name}
              </h3>
              <button type="button" onClick={() => setActionMode(null)}>✕</button>
            </div>
            <p className="text-xs text-slate-500">
              Current Stock: <strong>{actionTarget.CurrentStock} {actionTarget.Unit}</strong>
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                {actionMode === 'adjust' ? `New Physical Count (${actionTarget.Unit})` : `Quantity (${actionTarget.Unit})`}
              </label>
              <input
                type="number"
                step="0.01"
                min={actionMode === 'adjust' ? '0' : '0.01'}
                required
                value={actionQty}
                onChange={(e) => setActionQty(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>

            {actionMode === 'restock' && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Purchase Unit Cost ({currency}/{actionTarget.Unit})
                  </label>
                  <input
                    type="number"
                    step="0.0001"
                    min="0"
                    value={actionCost}
                    onChange={(e) => setActionCost(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={logExpense}
                    onChange={(e) => setLogExpense(e.target.checked)}
                  />
                  Auto-log purchase into Expenses (linked so Day-End doesn&apos;t double-count COGS)
                </label>
                {logExpense && (
                  <select
                    value={expensePayMode}
                    onChange={(e) => setExpensePayMode(e.target.value as 'cash' | 'upi' | 'card' | 'bank')}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  >
                    <option value="cash">Paid by Cash</option>
                    <option value="upi">Paid by UPI</option>
                    <option value="card">Paid by Card</option>
                    <option value="bank">Paid by Bank</option>
                  </select>
                )}
              </>
            )}

            <input
              type="text"
              value={actionNotes}
              onChange={(e) => setActionNotes(e.target.value)}
              placeholder="Optional note / vendor bill #"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />

            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 rounded-xl bg-rose-600 text-white text-sm font-bold"
            >
              {saving ? 'Applying...' : 'Confirm'}
            </button>
          </form>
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
