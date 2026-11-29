import { useCallback, useEffect, useState } from 'react'
import { api, getApiErrorMessage } from '@/lib/api'

type LanguageRow = {
  LanguageCode: string
  Name: string
  NativeName: string
  Direction: 'ltr' | 'rtl'
  IsActive: 0 | 1
  ClientUses: number
}

export default function LanguagesPage() {
  const [rows, setRows] = useState<LanguageRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<LanguageRow | null>(null)
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [nativeName, setNativeName] = useState('')
  const [direction, setDirection] = useState<'ltr' | 'rtl'>('ltr')
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await api.get<{ data: LanguageRow[] }>('/super-admin/languages')
      setRows(res.data.data)
      setError(null)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load languages'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const openAdd = () => {
    setEditing(null)
    setCode('')
    setName('')
    setNativeName('')
    setDirection('ltr')
    setFormOpen(true)
  }

  const openEdit = (r: LanguageRow) => {
    setEditing(r)
    setCode(r.LanguageCode)
    setName(r.Name)
    setNativeName(r.NativeName)
    setDirection(r.Direction)
    setFormOpen(true)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try {
      if (editing) {
        await api.put(`/super-admin/languages/${editing.LanguageCode}`, {
          Name: name.trim(),
          NativeName: nativeName.trim(),
          Direction: direction,
          IsActive: editing.IsActive,
        })
      } else {
        await api.post('/super-admin/languages', {
          LanguageCode: code.trim().toLowerCase(),
          Name: name.trim(),
          NativeName: nativeName.trim(),
          Direction: direction,
          IsActive: 1,
        })
      }
      setFormOpen(false)
      await load()
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to save language'))
    } finally {
      setSaving(false)
    }
  }

  const handleToggle = async (r: LanguageRow) => {
    try {
      await api.patch(`/super-admin/languages/${r.LanguageCode}/status`, { IsActive: r.IsActive === 1 ? 0 : 1 })
      await load()
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to toggle language'))
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-xs text-slate-400 font-medium">Home &gt; Platform Admin &gt; Languages</div>
          <h1 className="text-xl font-extrabold text-slate-900">Language Master (LOC_Language)</h1>
        </div>
        <button type="button" onClick={openAdd} className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold">
          + Add Language
        </button>
      </div>

      {error && <div className="p-3 rounded-xl bg-rose-50 text-xs text-rose-700">{error}</div>}

      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs font-bold uppercase text-slate-500 border-b border-slate-200">
            <tr>
              <th className="px-4 py-3">Code</th>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Native Script</th>
              <th className="px-4 py-3">Direction</th>
              <th className="px-4 py-3">Shops</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-500">Loading...</td></tr>
            ) : (
              rows.map((r) => (
                <tr key={r.LanguageCode} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono font-bold">{r.LanguageCode}</td>
                  <td className="px-4 py-3 font-semibold">{r.Name}</td>
                  <td className="px-4 py-3">{r.NativeName}</td>
                  <td className="px-4 py-3 uppercase text-xs font-bold text-slate-500">{r.Direction}</td>
                  <td className="px-4 py-3 text-xs">{r.ClientUses}</td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => handleToggle(r)}
                      className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${r.IsActive === 1 ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}
                    >
                      {r.IsActive === 1 ? 'Active' : 'Inactive'}
                    </button>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button type="button" onClick={() => openEdit(r)} className="text-xs font-semibold text-slate-700 hover:underline">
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
              <h3 className="text-base font-bold">{editing ? `Edit ${editing.LanguageCode}` : 'Add Language'}</h3>
              <button type="button" onClick={() => setFormOpen(false)}>✕</button>
            </div>
            {!editing && (
              <input type="text" required value={code} onChange={(e) => setCode(e.target.value)} placeholder="ISO Code (e.g. ar, es, mr)" className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono" />
            )}
            <input type="text" required value={name} onChange={(e) => setName(e.target.value)} placeholder="English Name (e.g. Arabic)" className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            <input type="text" required value={nativeName} onChange={(e) => setNativeName(e.target.value)} placeholder="Native Name (e.g. العربية)" className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            <select value={direction} onChange={(e) => setDirection(e.target.value as 'ltr' | 'rtl')} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm">
              <option value="ltr">LTR (Left-to-Right)</option>
              <option value="rtl">RTL (Right-to-Left)</option>
            </select>
            <button type="submit" disabled={saving} className="w-full py-2.5 rounded-xl bg-rose-600 text-white text-sm font-bold">
              {saving ? 'Saving...' : 'Save Language'}
            </button>
          </form>
        </div>
      )}
    </div>
  )
}
