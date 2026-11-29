import { useCallback, useEffect, useState } from 'react'
import { api, getApiErrorMessage } from '@/lib/api'

type LangInfo = { LanguageCode: string; Name: string; NativeName: string }
type CategoryOption = { CategoryID: number; Name: string; Emoji: string | null }
type IngredientOption = { IngredientID: number; Name: string; Unit: string; AvgCostPerUnit: number }

type VariantRow = {
  VariantID: number
  ItemID: number
  Price: number
  PortionMultiplier: number
  SortOrder: number
  IsActive: 0 | 1
  Label: string
  Translations: Record<string, string>
}

type RecipeRow = {
  ItemIngredientID: number
  VariantID: number | null
  IngredientID: number
  IngredientName: string
  Unit: string
  QuantityRequired: number
  ShowOnMenu: 0 | 1
  AvgCostPerUnit: number
}

type ItemRow = {
  ItemID: number
  CategoryID: number
  CategoryName: string
  Price: number
  PrepTime: string | null
  IsJain: 0 | 1
  IsBestseller: 0 | 1
  IsSpicy: 0 | 1
  ImgURL: string | null
  IsAvailable: 0 | 1
  IsActive: 0 | 1
  SortOrder: number
  Name: string
  ShortDesc: string | null
  Translations: Record<string, { Name: string; ShortDesc: string; FullDesc: string }>
  Variants: VariantRow[]
  Recipes: RecipeRow[]
  EstimatedRecipeCost: number
}

export default function MenuItemsPage() {
  const [items, setItems] = useState<ItemRow[]>([])
  const [categories, setCategories] = useState<CategoryOption[]>([])
  const [ingredients, setIngredients] = useState<IngredientOption[]>([])
  const [languages, setLanguages] = useState<LangInfo[]>([])
  const [currency, setCurrency] = useState('₹')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  // Item Modal
  const [itemOpen, setItemOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<ItemRow | null>(null)
  const [categoryId, setCategoryId] = useState<number>(0)
  const [price, setPrice] = useState('0')
  const [prepTime, setPrepTime] = useState('5 mins')
  const [sortOrder, setSortOrder] = useState('0')
  const [isJain, setIsJain] = useState(false)
  const [isBestseller, setIsBestseller] = useState(false)
  const [isSpicy, setIsSpicy] = useState(false)
  const [isAvailable, setIsAvailable] = useState(true)
  const [itemTr, setItemTr] = useState<Record<string, { Name: string; ShortDesc: string; FullDesc: string }>>({})
  const [saving, setSaving] = useState(false)

  // Recipe Modal
  const [recipeItem, setRecipeItem] = useState<ItemRow | null>(null)
  const [recipeRows, setRecipeRows] = useState<
    Array<{ VariantID: number | null; IngredientID: number; QuantityRequired: string; ShowOnMenu: boolean }>
  >([])

  // Variant Modal
  const [varItem, setVarItem] = useState<ItemRow | null>(null)
  const [editingVar, setEditingVar] = useState<VariantRow | null>(null)
  const [varPrice, setVarPrice] = useState('')
  const [varMult, setVarMult] = useState('1')
  const [varSort, setVarSort] = useState('1')
  const [varTr, setVarTr] = useState<Record<string, string>>({})

  const showToast = (msg: string) => {
    setToast(msg)
    window.setTimeout(() => setToast((p) => (p === msg ? null : p)), 3500)
  }

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [itemsRes, catsRes, invRes] = await Promise.all([
        api.get<{ data: { currencySymbol: string; items: ItemRow[] } }>('/owner/menu/items'),
        api.get<{ data: { languages: LangInfo[]; categories: CategoryOption[] } }>('/owner/menu/categories'),
        api.get<{ data: { ingredients: IngredientOption[] } }>('/owner/inventory'),
      ])
      setItems(itemsRes.data.data.items)
      setCurrency(itemsRes.data.data.currencySymbol)
      setCategories(catsRes.data.data.categories)
      setLanguages(catsRes.data.data.languages)
      setIngredients(invRes.data.data.ingredients)
      setError(null)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load menu catalog'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const openAddItem = () => {
    setEditingItem(null)
    setCategoryId(categories[0]?.CategoryID ?? 0)
    setPrice('80')
    setPrepTime('5 mins')
    setSortOrder(String(items.length + 1))
    setIsJain(false)
    setIsBestseller(false)
    setIsSpicy(false)
    setIsAvailable(true)
    const tr: Record<string, { Name: string; ShortDesc: string; FullDesc: string }> = {}
    languages.forEach((l) => {
      tr[l.LanguageCode] = { Name: '', ShortDesc: '', FullDesc: '' }
    })
    setItemTr(tr)
    setItemOpen(true)
  }

  const openEditItem = (item: ItemRow) => {
    setEditingItem(item)
    setCategoryId(item.CategoryID)
    setPrice(String(item.Price))
    setPrepTime(item.PrepTime ?? '')
    setSortOrder(String(item.SortOrder))
    setIsJain(item.IsJain === 1)
    setIsBestseller(item.IsBestseller === 1)
    setIsSpicy(item.IsSpicy === 1)
    setIsAvailable(item.IsAvailable === 1)
    const tr: Record<string, { Name: string; ShortDesc: string; FullDesc: string }> = {}
    languages.forEach((l) => {
      tr[l.LanguageCode] = item.Translations[l.LanguageCode] ?? { Name: '', ShortDesc: '', FullDesc: '' }
    })
    setItemTr(tr)
    setItemOpen(true)
  }

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault()
    const cleaned: typeof itemTr = {}
    for (const [k, v] of Object.entries(itemTr)) {
      if (v.Name.trim()) cleaned[k] = v
    }
    if (Object.keys(cleaned).length === 0) return

    setSaving(true)
    try {
      const payload = {
        CategoryID: Number(categoryId),
        Price: Number(price) || 0,
        PrepTime: prepTime.trim() || null,
        SortOrder: Number(sortOrder) || 0,
        IsJain: isJain ? 1 : 0,
        IsBestseller: isBestseller ? 1 : 0,
        IsSpicy: isSpicy ? 1 : 0,
        IsAvailable: isAvailable ? 1 : 0,
        IsActive: 1,
        Translations: cleaned,
      }
      if (editingItem) {
        await api.put(`/owner/menu/items/${editingItem.ItemID}`, payload)
        showToast('Dish updated')
      } else {
        await api.post('/owner/menu/items', payload)
        showToast('Dish created')
      }
      setItemOpen(false)
      await load()
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to save dish'))
    } finally {
      setSaving(false)
    }
  }

  const toggleAvailability = async (item: ItemRow) => {
    const next = item.IsAvailable === 1 ? 0 : 1
    try {
      await api.patch(`/owner/menu/items/${item.ItemID}/availability`, { IsAvailable: next })
      showToast(`${item.Name}: ${next === 1 ? 'Available' : 'Sold Out'}`)
      await load()
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to toggle availability'))
    }
  }

  const openRecipeModal = (item: ItemRow) => {
    setRecipeItem(item)
    setRecipeRows(
      item.Recipes.map((r) => ({
        VariantID: r.VariantID,
        IngredientID: r.IngredientID,
        QuantityRequired: String(r.QuantityRequired),
        ShowOnMenu: r.ShowOnMenu === 1,
      }))
    )
  }

  const handleSaveRecipes = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!recipeItem) return
    setSaving(true)
    try {
      await api.put(`/owner/menu/items/${recipeItem.ItemID}/recipes`, {
        recipes: recipeRows
          .filter((r) => Number(r.QuantityRequired) > 0 && r.IngredientID > 0)
          .map((r) => ({
            VariantID: r.VariantID,
            IngredientID: r.IngredientID,
            QuantityRequired: Number(r.QuantityRequired),
            ShowOnMenu: r.ShowOnMenu ? 1 : 0,
          })),
      })
      showToast(`Recipe saved for ${recipeItem.Name}`)
      setRecipeItem(null)
      await load()
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to save recipe'))
    } finally {
      setSaving(false)
    }
  }

  const openVariantModal = (item: ItemRow, v: VariantRow | null) => {
    setVarItem(item)
    setEditingVar(v)
    setVarPrice(v ? String(v.Price) : String(item.Price))
    setVarMult(v ? String(v.PortionMultiplier) : '1.0')
    setVarSort(v ? String(v.SortOrder) : String(item.Variants.length + 1))
    const tr: Record<string, string> = {}
    languages.forEach((l) => {
      tr[l.LanguageCode] = v?.Translations[l.LanguageCode] ?? ''
    })
    setVarTr(tr)
  }

  const handleSaveVariant = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!varItem) return
    const cleaned: Record<string, string> = {}
    for (const [k, v] of Object.entries(varTr)) {
      if (v.trim()) cleaned[k] = v.trim()
    }
    if (Object.keys(cleaned).length === 0) return

    setSaving(true)
    try {
      const payload = {
        ItemID: varItem.ItemID,
        Price: Number(varPrice) || 0,
        PortionMultiplier: Number(varMult) || 1,
        SortOrder: Number(varSort) || 1,
        IsActive: 1,
        Translations: cleaned,
      }
      if (editingVar) {
        await api.put(`/owner/menu/variants/${editingVar.VariantID}`, payload)
        showToast('Variant updated')
      } else {
        await api.post('/owner/menu/variants', payload)
        showToast('Variant added')
      }
      setVarItem(null)
      await load()
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to save variant'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900">Menu Items, Variants &amp; Recipes</h1>
          <p className="text-xs text-slate-500">
            Configure bilingual dishes, portion multipliers, recipe deductions, and 1-tap Sold-Out toggles.
          </p>
        </div>
        <button
          type="button"
          onClick={openAddItem}
          className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700"
        >
          + Add Dish
        </button>
      </div>

      {error && <div className="p-3 rounded-xl bg-rose-50 text-xs text-rose-700">{error}</div>}
      {toast && <div className="p-3 rounded-xl bg-emerald-50 text-xs text-emerald-700 font-semibold">{toast}</div>}

      {loading ? (
        <div className="text-sm text-slate-500">Loading menu items...</div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const margin = Math.round((item.Price - item.EstimatedRecipeCost) * 100) / 100
            return (
              <div key={item.ItemID} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-extrabold text-slate-900">{item.Name}</h2>
                      <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-semibold">
                        {item.CategoryName}
                      </span>
                      {item.IsJain === 1 && (
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold">
                          Jain
                        </span>
                      )}
                      {item.IsBestseller === 1 && (
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 font-bold">
                          Bestseller
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 mt-1">
                      Base Price: <strong className="text-slate-900">{currency}{item.Price}</strong>
                      {' • '}
                      Est. Recipe Cost: <strong>{currency}{item.EstimatedRecipeCost}</strong>
                      {' • '}
                      Est. Margin: <strong className="text-emerald-700">{currency}{margin}</strong>
                      {item.Recipes.length === 0 && (
                        <span className="ml-2 text-amber-700 font-semibold">(No recipe mapped — manual availability)</span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => toggleAvailability(item)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${
                        item.IsAvailable === 1
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-rose-50 text-rose-700 border-rose-200'
                      }`}
                    >
                      {item.IsAvailable === 1 ? '✓ Available' : '✕ Sold Out'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openRecipeModal(item)}
                      className="px-3 py-1.5 rounded-lg bg-amber-50 text-amber-900 border border-amber-200 text-xs font-bold"
                    >
                      Recipe ({item.Recipes.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => openVariantModal(item, null)}
                      className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold"
                    >
                      + Variant
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditItem(item)}
                      className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold"
                    >
                      Edit Dish
                    </button>
                  </div>
                </div>

                {item.Variants.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
                    {item.Variants.map((v) => (
                      <button
                        key={v.VariantID}
                        type="button"
                        onClick={() => openVariantModal(item, v)}
                        className="px-3 py-1 rounded-xl bg-slate-50 border border-slate-200 text-xs hover:border-slate-400"
                      >
                        <strong>{v.Label}</strong>: {currency}{v.Price} ({v.PortionMultiplier}×)
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Dish Modal */}
      {itemOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveItem} className="max-w-lg w-full bg-white rounded-2xl p-5 space-y-3.5 max-h-[90dvh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">{editingItem ? 'Edit Dish' : 'Add Dish'}</h3>
              <button type="button" onClick={() => setItemOpen(false)}>✕</button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Category</label>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                >
                  {categories.map((c) => (
                    <option key={c.CategoryID} value={c.CategoryID}>
                      {c.Emoji ? `${c.Emoji} ` : ''}{c.Name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Base Price ({currency})</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Prep Time</label>
                <input
                  type="text"
                  value={prepTime}
                  onChange={(e) => setPrepTime(e.target.value)}
                  placeholder="4-5 mins"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Sort Order</label>
                <input
                  type="number"
                  value={sortOrder}
                  onChange={(e) => setSortOrder(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-4 text-xs font-semibold text-slate-700 pt-1">
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={isJain} onChange={(e) => setIsJain(e.target.checked)} /> Jain
              </label>
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={isBestseller} onChange={(e) => setIsBestseller(e.target.checked)} /> Bestseller
              </label>
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={isSpicy} onChange={(e) => setIsSpicy(e.target.checked)} /> Spicy
              </label>
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={isAvailable} onChange={(e) => setIsAvailable(e.target.checked)} /> Available
              </label>
            </div>

            {languages.map((l) => (
              <div key={l.LanguageCode} className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="text-xs font-bold text-slate-700">{l.NativeName} ({l.LanguageCode})</div>
                <input
                  type="text"
                  required={l.LanguageCode === languages[0]?.LanguageCode}
                  placeholder="Dish Name"
                  value={itemTr[l.LanguageCode]?.Name ?? ''}
                  onChange={(e) =>
                    setItemTr((p) => ({
                      ...p,
                      [l.LanguageCode]: { ...(p[l.LanguageCode] || { Name: '', ShortDesc: '', FullDesc: '' }), Name: e.target.value },
                    }))
                  }
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-sm bg-white"
                />
                <input
                  type="text"
                  placeholder="Short description"
                  value={itemTr[l.LanguageCode]?.ShortDesc ?? ''}
                  onChange={(e) =>
                    setItemTr((p) => ({
                      ...p,
                      [l.LanguageCode]: { ...(p[l.LanguageCode] || { Name: '', ShortDesc: '', FullDesc: '' }), ShortDesc: e.target.value },
                    }))
                  }
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                />
              </div>
            ))}

            <button type="submit" disabled={saving} className="w-full py-2.5 rounded-xl bg-rose-600 text-white text-sm font-bold">
              {saving ? 'Saving...' : 'Save Dish'}
            </button>
          </form>
        </div>
      )}

      {/* Recipe Builder Modal */}
      {recipeItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveRecipes} className="max-w-lg w-full bg-white rounded-2xl p-5 space-y-4 max-h-[90dvh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Recipe Mapping: {recipeItem.Name}</h3>
              <button type="button" onClick={() => setRecipeItem(null)}>✕</button>
            </div>
            <p className="text-xs text-slate-500">
              Base recipe rows auto-scale by Variant PortionMultiplier on order completion.
            </p>

            <div className="space-y-2">
              {recipeRows.map((row, idx) => {
                const ing = ingredients.find((i) => i.IngredientID === row.IngredientID)
                return (
                  <div key={idx} className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                    <select
                      value={row.IngredientID}
                      onChange={(e) =>
                        setRecipeRows((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, IngredientID: Number(e.target.value) } : r))
                        )
                      }
                      className="flex-1 min-w-[140px] px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                    >
                      {ingredients.map((opt) => (
                        <option key={opt.IngredientID} value={opt.IngredientID}>
                          {opt.Name} ({opt.Unit})
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={row.QuantityRequired}
                      onChange={(e) =>
                        setRecipeRows((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, QuantityRequired: e.target.value } : r))
                        )
                      }
                      className="w-24 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                      placeholder="Qty"
                    />
                    <span className="text-xs text-slate-500 w-8">{ing?.Unit || ''}</span>
                    <label className="text-[11px] flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={row.ShowOnMenu}
                        onChange={(e) =>
                          setRecipeRows((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, ShowOnMenu: e.target.checked } : r))
                          )
                        }
                      />
                      Show
                    </label>
                    <button
                      type="button"
                      onClick={() => setRecipeRows((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-xs text-rose-600 font-bold px-1.5"
                    >
                      ✕
                    </button>
                  </div>
                )
              })}
            </div>

            <button
              type="button"
              onClick={() =>
                setRecipeRows((prev) => [
                  ...prev,
                  { VariantID: null, IngredientID: ingredients[0]?.IngredientID ?? 0, QuantityRequired: '1', ShowOnMenu: true },
                ])
              }
              className="w-full py-2 rounded-xl border border-dashed border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              + Add Ingredient to Recipe
            </button>

            <button type="submit" disabled={saving} className="w-full py-2.5 rounded-xl bg-rose-600 text-white text-sm font-bold">
              {saving ? 'Saving Recipe...' : 'Save Recipe'}
            </button>
          </form>
        </div>
      )}

      {/* Variant Modal */}
      {varItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveVariant} className="max-w-md w-full bg-white rounded-2xl p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">
                {editingVar ? 'Edit Variant' : 'Add Variant'} — {varItem.Name}
              </h3>
              <button type="button" onClick={() => setVarItem(null)}>✕</button>
            </div>
            {languages.map((l) => (
              <div key={l.LanguageCode}>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Portion Label ({l.NativeName})
                </label>
                <input
                  type="text"
                  required={l.LanguageCode === languages[0]?.LanguageCode}
                  value={varTr[l.LanguageCode] ?? ''}
                  onChange={(e) => setVarTr((p) => ({ ...p, [l.LanguageCode]: e.target.value }))}
                  placeholder="e.g. Regular Dish, Jumbo Family"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
            ))}
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Price ({currency})</label>
                <input type="number" step="0.01" min="0" required value={varPrice} onChange={(e) => setVarPrice(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Recipe Mult.</label>
                <input type="number" step="0.1" min="0.1" required value={varMult} onChange={(e) => setVarMult(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Order</label>
                <input type="number" value={varSort} onChange={(e) => setVarSort(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
              </div>
            </div>
            <button type="submit" disabled={saving} className="w-full py-2.5 rounded-xl bg-rose-600 text-white text-sm font-bold">
              {saving ? 'Saving...' : 'Save Variant'}
            </button>
          </form>
        </div>
      )}
    </div>
  )
}
