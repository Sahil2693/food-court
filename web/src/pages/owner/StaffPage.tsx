import { useCallback, useEffect, useState } from 'react'
import { api, getApiErrorMessage } from '@/lib/api'

type StaffRow = {
  UserID: number
  Username: string
  Email: string | null
  FullName: string
  PreferredLanguageCode: string
  IsActive: 0 | 1
  RoleNames: string | null
}

export default function StaffPage() {
  const [rows, setRows] = useState<StaffRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [secretBanner, setSecretBanner] = useState<{ title: string; value: string; whatsappUrl?: string } | null>(null)

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<StaffRow | null>(null)
  const [username, setUsername] = useState('')
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [lang, setLang] = useState('en')
  const [password, setPassword] = useState('')
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await api.get<{ data: StaffRow[] }>('/owner/staff')
      setRows(res.data.data)
      setError(null)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load shop users'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const openAdd = () => {
    setEditing(null)
    setUsername('')
    setFullName('')
    setEmail('')
    setLang('en')
    setPassword('')
    setFormOpen(true)
  }

  const openEdit = (r: StaffRow) => {
    setEditing(r)
    setUsername(r.Username)
    setFullName(r.FullName)
    setEmail(r.Email ?? '')
    setLang(r.PreferredLanguageCode)
    setPassword('')
    setFormOpen(true)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try {
      if (editing) {
        await api.put(`/owner/staff/${editing.UserID}`, {
          FullName: fullName.trim(),
          Email: email.trim() || null,
          PreferredLanguageCode: lang,
          Password: password.trim() || null,
          IsActive: editing.IsActive,
        })
      } else {
        const res = await api.post<{ data: { recoveryCode: string } }>('/owner/staff', {
          Username: username.trim(),
          FullName: fullName.trim(),
          Email: email.trim() || null,
          PreferredLanguageCode: lang,
          Password: password,
          IsActive: 1,
        })
        setSecretBanner({
          title: `Staff "${username}" created! Save their offline Recovery Code:`,
          value: res.data.data.recoveryCode,
        })
      }
      setFormOpen(false)
      await load()
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to save staff account'))
    } finally {
      setSaving(false)
    }
  }

  const handleToggleStatus = async (r: StaffRow) => {
    try {
      await api.patch(`/owner/staff/${r.UserID}/status`, { IsActive: r.IsActive === 1 ? 0 : 1 })
      await load()
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to update status'))
    }
  }

  const handleResetLink = async (r: StaffRow) => {
    try {
      const res = await api.post<{ data: { resetPath: string; username: string } }>(`/owner/staff/${r.UserID}/reset-token`)
      const fullUrl = `${window.location.origin}${res.data.data.resetPath}`
      setSecretBanner({
        title: `24-Hour WhatsApp Password Reset Link for ${res.data.data.username}:`,
        value: fullUrl,
        whatsappUrl: `https://wa.me/?text=${encodeURIComponent(`Reset your Stall OS password here (valid 24h): ${fullUrl}`)}`,
      })
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to generate reset link'))
    }
  }

  const handleRotateRecovery = async (r: StaffRow) => {
    try {
      const res = await api.post<{ data: { plainCode: string } }>(`/owner/staff/${r.UserID}/reset-recovery`)
      setSecretBanner({
        title: `New Offline Recovery Code for ${r.Username}:`,
        value: res.data.data.plainCode,
      })
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to rotate recovery code'))
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900">Shop Staff &amp; Password Resets</h1>
          <p className="text-xs text-slate-500">Create staff logins (Live Orders + Stock view) and generate zero-email WhatsApp reset links.</p>
        </div>
        <button type="button" onClick={openAdd} className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold">
          + Add Staff Login
        </button>
      </div>

      {error && <div className="p-3 rounded-xl bg-rose-50 text-xs text-rose-700">{error}</div>}

      {secretBanner && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300 space-y-2">
          <div className="flex items-center justify-between">
            <div className="text-xs font-bold text-amber-900">{secretBanner.title}</div>
            <button type="button" onClick={() => setSecretBanner(null)} className="text-xs font-bold text-amber-800">✕</button>
          </div>
          <div className="p-2.5 rounded-xl bg-white border border-amber-200 font-mono text-xs break-all select-all">
            {secretBanner.value}
          </div>
          {secretBanner.whatsappUrl && (
            <a href={secretBanner.whatsappUrl} target="_blank" rel="noreferrer" className="inline-block px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold">
              Share via WhatsApp
            </a>
          )}
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs font-bold uppercase text-slate-500 border-b border-slate-200">
            <tr>
              <th className="px-4 py-3">User</th>
              <th className="px-4 py-3">Roles</th>
              <th className="px-4 py-3">Language</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-500">Loading...</td></tr>
            ) : (
              rows.map((r) => (
                <tr key={r.UserID} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <div className="font-bold text-slate-900">{r.FullName}</div>
                    <div className="text-xs text-slate-500">@{r.Username}</div>
                  </td>
                  <td className="px-4 py-3 text-xs font-semibold">{r.RoleNames || 'Staff'}</td>
                  <td className="px-4 py-3 text-xs uppercase">{r.PreferredLanguageCode}</td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => handleToggleStatus(r)}
                      className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${r.IsActive === 1 ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}
                    >
                      {r.IsActive === 1 ? 'Active' : 'Inactive'}
                    </button>
                  </td>
                  <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                    <button type="button" onClick={() => handleResetLink(r)} className="text-xs font-semibold text-emerald-700 hover:underline">
                      WhatsApp Reset
                    </button>
                    <button type="button" onClick={() => handleRotateRecovery(r)} className="text-xs font-semibold text-amber-700 hover:underline">
                      Recovery Code
                    </button>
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
              <h3 className="text-base font-bold">{editing ? `Edit ${editing.Username}` : 'New Staff Login'}</h3>
              <button type="button" onClick={() => setFormOpen(false)}>✕</button>
            </div>
            {!editing && (
              <input type="text" required value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Username (e.g. counter_staff)" className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            )}
            <input type="text" required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Full Name" className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email (optional)" className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            <select value={lang} onChange={(e) => setLang(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm">
              <option value="en">English (en)</option>
              <option value="gu">Gujarati (gu)</option>
              <option value="hi">Hindi (hi)</option>
            </select>
            <input
              type="password"
              required={!editing}
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={editing ? 'New password (optional)' : 'Password (min 8 chars)'}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
            <button type="submit" disabled={saving} className="w-full py-2.5 rounded-xl bg-rose-600 text-white text-sm font-bold">
              {saving ? 'Saving...' : 'Save User'}
            </button>
          </form>
        </div>
      )}
    </div>
  )
}
