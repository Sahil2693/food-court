import { useCallback, useEffect, useState } from 'react'
import { api, getApiErrorMessage } from '@/lib/api'

type LangInfo = { LanguageCode: string; Name: string; NativeName: string }
type CategoryRow = {
  CategoryID: number
  Emoji: string | null
  SortOrder: number
  IsActive: 0 | 1
  Name: string
  ItemCount: number
  Translations: Record<string, string>
}

export default function CategoriesPage() {
  const [categories, setCategories] = useState<CategoryRow[]>([])
  const [languages, setLanguages] = useState<LangInfo[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<CategoryRow | null>(null)
  const [emoji, setEmoji] = useState('')
  const [sortOrder, setSortOrder] = useState('0')
  const [isActive, setIsActive] = useState(true)
  const [translations, setTranslations] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await api.get<{ data: { languages: LangInfo[]; categories: CategoryRow[] } }>(
        '/owner/menu/categories'
      )
      setLanguages(res.data.data.languages)
      setCategories(res.data.data.categories)
      setError(null)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load categories'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const openAdd = () => {
    setEditing(null)
    setEmoji('🍽️')
    setSortOrder(String(categories.length + 1))
    setIsActive(true)
    const tr: Record<string, string> = {}
    languages.forEach((l) => {
      tr[l.LanguageCode] = ''
    })
    setTranslations(tr)
    setFormOpen(true)
  }

  const openEdit = (cat: CategoryRow) => {
    setEditing(cat)
    setEmoji(cat.Emoji ?? '')
    setSortOrder(String(cat.SortOrder))
    setIsActive(cat.IsActive === 1)
    const tr: Record<string, string> = {}
    languages.forEach((l) => {
      tr[l.LanguageCode] = cat.Translations[l.LanguageCode] ?? ''
    })
    setTranslations(tr)
    setFormOpen(true)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    const cleanTr: Record<string, string> = {}
    for (const [k, v] of Object.entries(translations)) {
      if (v.trim()) cleanTr[k] = v.trim()
    }
    if (Object.keys(cleanTr).length === 0) return

    setSaving(true)
    try {
      const payload = {
        Emoji: emoji.trim() || null,
        SortOrder: Number(sortOrder) || 0,
        IsActive: isActive ? 1 : 0,
        Translations: cleanTr,
      }
      if (editing) {
        await api.put(`/owner/menu/categories/${editing.CategoryID}`, payload)
        setToast('Category updated')
      } else {
        await api.post('/owner/menu/categories', payload)
        setToast('Category created')
      }
      setFormOpen(false)
      await load()
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to save category'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900">Menu Categories</h1>
          <p className="text-xs text-slate-500">Multilingual category tabs shown on your QR menu.</p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700"
        >
          + Add Category
        </button>
      </div>

      {error && <div className="p-3 rounded-xl bg-rose-50 text-xs text-rose-700">{error}</div>}
      {toast && <div className="p-3 rounded-xl bg-emerald-50 text-xs text-emerald-700 font-semibold">{toast}</div>}

      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs font-bold uppercase text-slate-500 border-b border-slate-200">
            <tr>
              <th className="px-4 py-3">Order</th>
              <th className="px-4 py-3">Category</th>
              <th className="px-4 py-3">Items</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-500">Loading...</td></tr>
            ) : (
              categories.map((c) => (
                <tr key={c.CategoryID} className="hover:bg-slate-50">
                  <td className="px-4 py-3 text-slate-500">{c.SortOrder}</td>
                  <td className="px-4 py-3 font-bold text-slate-900">
                    {c.Emoji ? `${c.Emoji} ` : ''}{c.Name}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{c.ItemCount}</td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${c.IsActive === 1 ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                      {c.IsActive === 1 ? 'Active' : 'Hidden'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => openEdit(c)}
                      className="px-3 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold"
                    >
                      Edit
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
              <h3 className="text-base font-bold">{editing ? 'Edit Category' : 'Add Category'}</h3>
              <button type="button" onClick={() => setFormOpen(false)}>✕</button>
            </div>
            {languages.map((l) => (
              <div key={l.LanguageCode}>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Category Name ({l.NativeName})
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
                <label className="block text-xs font-semibold text-slate-600 mb-1">Emoji</label>
                <input
                  type="text"
                  value={emoji}
                  onChange={(e) => setEmoji(e.target.value)}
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
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
              Active (visible on customer menu)
            </label>
            <button type="submit" disabled={saving} className="w-full py-2.5 rounded-xl bg-rose-600 text-white text-sm font-bold">
              {saving ? 'Saving...' : 'Save Category'}
            </button>
          </form>
        </div>
      )}
    </div>
  )
}
