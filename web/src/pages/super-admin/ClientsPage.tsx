import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, getApiErrorMessage } from '@/lib/api'
import ShopQrModal from '@/components/ShopQrModal'

type ClientRow = {
  ClientID: number
  Slug: string
  DefaultLanguageCode: string
  PlanType: 'free' | 'pro' | 'enterprise'
  IsActive: 0 | 1
  ExpiresAt: string | null
  BusinessName: string
  LocationShort: string | null
  CurrencySymbol: string | null
  AccentColor: string | null
  Monogram: string | null
  UserCount: number
  ItemCount: number
  TotalOrders: number
}

type LangOption = { LanguageCode: string; Name: string; NativeName: string }

export default function ClientsPage() {
  const [clients, setClients] = useState<ClientRow[]>([])
  const [languages, setLanguages] = useState<LangOption[]>([])
  const [search, setSearch] = useState('')
  const [planFilter, setPlanFilter] = useState('all')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [secretBanner, setSecretBanner] = useState<{ title: string; value: string; whatsappUrl?: string } | null>(null)
  const [qrTarget, setQrTarget] = useState<ClientRow | null>(null)

  // Onboarding Wizard Modal
  const [wizardOpen, setWizardOpen] = useState(false)
  const [preset, setPreset] = useState<'SoloStall' | 'Cafe' | 'Hotel'>('SoloStall')
  const [slug, setSlug] = useState('')
  const [businessName, setBusinessName] = useState('')
  const [tagline, setTagline] = useState('')
  const [defaultLang, setDefaultLang] = useState('en')
  const [enabledLangs, setEnabledLangs] = useState<string[]>(['en', 'gu'])
  const [planType, setPlanType] = useState<'free' | 'pro' | 'enterprise'>('pro')
  const [monogram, setMonogram] = useState('HS')
  const [accentColor, setAccentColor] = useState('#D97706')
  const [whatsappNumber, setWhatsappNumber] = useState('')
  const [orderStart, setOrderStart] = useState('09:00')
  const [orderEnd, setOrderEnd] = useState('23:00')
  const [ownerUsername, setOwnerUsername] = useState('')
  const [ownerFullName, setOwnerFullName] = useState('')
  const [ownerPassword, setOwnerPassword] = useState('')
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [cRes, lRes] = await Promise.all([
        api.get<{ data: ClientRow[] }>('/super-admin/clients', {
          params: { search: search.trim() || undefined, plan: planFilter },
        }),
        api.get<{ data: LangOption[] }>('/super-admin/languages/combo'),
      ])
      setClients(cRes.data.data)
      setLanguages(lRes.data.data)
      setError(null)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load clients'))
    } finally {
      setLoading(false)
    }
  }, [search, planFilter])

  useEffect(() => {
    load()
  }, [load])

  const handleToggleStatus = async (row: ClientRow) => {
    try {
      await api.patch(`/super-admin/clients/${row.ClientID}/status`, { IsActive: row.IsActive === 1 ? 0 : 1 })
      await load()
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to toggle shop status'))
    }
  }

  const handlePlanChange = async (row: ClientRow, nextPlan: ClientRow['PlanType']) => {
    try {
      await api.patch(`/super-admin/clients/${row.ClientID}/plan`, { PlanType: nextPlan, ExpiresAt: row.ExpiresAt })
      await load()
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to change plan'))
    }
  }

  const handleOwnerResetToken = async (row: ClientRow) => {
    try {
      const res = await api.post<{ data: { username: string; resetPath: string } }>(
        `/super-admin/clients/${row.ClientID}/reset-owner-token`
      )
      const fullUrl = `${window.location.origin}${res.data.data.resetPath}`
      setSecretBanner({
        title: `24-Hour WhatsApp Password Reset Link for ${res.data.data.username} (${row.BusinessName}):`,
        value: fullUrl,
        whatsappUrl: `https://wa.me/?text=${encodeURIComponent(`Reset your shop owner password (valid 24h): ${fullUrl}`)}`,
      })
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to generate reset link'))
    }
  }

  const handleOnboardSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const res = await api.post<{
        data: { Slug: string; OwnerUsername: string; OwnerRecoveryCode: string }
      }>('/super-admin/clients/onboard', {
        Preset: preset,
        Slug: slug.trim().toLowerCase(),
        BusinessName: businessName.trim(),
        Tagline: tagline.trim() || null,
        DefaultLanguageCode: defaultLang,
        EnabledLanguages: enabledLangs,
        PlanType: planType,
        Monogram: monogram.trim(),
        AccentColor: accentColor,
        WhatsAppNumber: whatsappNumber.trim() || null,
        OrderStartTime: orderStart,
        OrderEndTime: orderEnd,
        OwnerUsername: ownerUsername.trim(),
        OwnerFullName: ownerFullName.trim(),
        OwnerPassword: ownerPassword,
      })
      setSecretBanner({
        title: `Shop "/s/${res.data.data.Slug}" onboarded! Owner "${res.data.data.OwnerUsername}" Offline Recovery Code:`,
        value: res.data.data.OwnerRecoveryCode,
      })
      setWizardOpen(false)
      setSlug('')
      setBusinessName('')
      setOwnerUsername('')
      setOwnerFullName('')
      setOwnerPassword('')
      await load()
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to onboard shop'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs text-slate-400 font-medium">Home &gt; Platform Admin &gt; Client Shops</div>
          <h1 className="text-xl font-extrabold text-slate-900">Multi-Tenant Shops &amp; Onboarding</h1>
        </div>
        <button
          type="button"
          onClick={() => setWizardOpen(true)}
          className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700"
        >
          + Onboard New Shop
        </button>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search slug or shop name..."
          className="flex-1 min-w-[200px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
        />
        <select
          value={planFilter}
          onChange={(e) => setPlanFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold"
        >
          <option value="all">All Plans</option>
          <option value="free">Free (View-Only)</option>
          <option value="pro">Pro</option>
          <option value="enterprise">Enterprise</option>
        </select>
      </div>

      {error && <div className="p-3 rounded-xl bg-rose-50 text-xs text-rose-700">{error}</div>}

      {secretBanner && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300 space-y-2">
          <div className="flex items-center justify-between">
            <div className="text-xs font-bold text-amber-900">{secretBanner.title}</div>
            <button type="button" onClick={() => setSecretBanner(null)} className="text-xs font-bold">✕</button>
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
              <th className="px-4 py-3">Shop</th>
              <th className="px-4 py-3">Plan</th>
              <th className="px-4 py-3">Stats</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-500">Loading shops...</td></tr>
            ) : (
              clients.map((c) => (
                <tr key={c.ClientID} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <div
                        className="w-9 h-9 rounded-xl text-white font-extrabold text-xs flex items-center justify-center shrink-0"
                        style={{ backgroundColor: c.AccentColor || '#D97706' }}
                      >
                        {c.Monogram || 'QR'}
                      </div>
                      <div>
                        <div className="font-bold text-slate-900">{c.BusinessName}</div>
                        <div className="text-xs text-slate-500 font-mono">/s/{c.Slug}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <select
                      value={c.PlanType}
                      onChange={(e) => handlePlanChange(c, e.target.value as ClientRow['PlanType'])}
                      className="px-2 py-1 rounded-lg border border-slate-200 text-xs font-bold uppercase bg-slate-50"
                    >
                      <option value="free">Free (View-Only)</option>
                      <option value="pro">Pro</option>
                      <option value="enterprise">Enterprise</option>
                    </select>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {c.ItemCount} items • {c.TotalOrders} orders • {c.UserCount} users
                  </td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => handleToggleStatus(c)}
                      className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${c.IsActive === 1 ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}
                    >
                      {c.IsActive === 1 ? 'Active' : 'Paused'}
                    </button>
                  </td>
                  <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => setQrTarget(c)}
                      className="text-xs font-bold text-rose-600 hover:underline"
                    >
                      QR Code
                    </button>
                    <Link to={`/s/${c.Slug}`} target="_blank" className="text-xs font-bold text-amber-700 hover:underline">
                      Open Menu ↗
                    </Link>
                    <button
                      type="button"
                      onClick={() => handleOwnerResetToken(c)}
                      className="text-xs font-semibold text-emerald-700 hover:underline"
                    >
                      Owner Reset Link
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Onboarding Wizard Modal with SoloStall / Cafe / Hotel Presets */}
      {wizardOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleOnboardSubmit} className="max-w-lg w-full bg-white rounded-2xl p-5 space-y-3.5 max-h-[90dvh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold">Onboard New Stall / Hotel</h3>
              <button type="button" onClick={() => setWizardOpen(false)}>✕</button>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Business Type Preset</label>
              <div className="grid grid-cols-3 gap-2">
                {(['SoloStall', 'Cafe', 'Hotel'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPreset(p)}
                    className={`py-2 px-2 rounded-xl text-xs font-bold border ${preset === p ? 'bg-rose-600 text-white border-rose-600' : 'bg-slate-50 text-slate-700 border-slate-200'}`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <input type="text" required value={businessName} onChange={(e) => setBusinessName(e.target.value)} placeholder="Business Name" className="px-3 py-2 rounded-lg border border-slate-300 text-sm" />
              <input type="text" required value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))} placeholder="url-slug (e.g. royal-hotel)" className="px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono" />
              <input type="text" value={tagline} onChange={(e) => setTagline(e.target.value)} placeholder="Short tagline" className="px-3 py-2 rounded-lg border border-slate-300 text-sm col-span-2" />
              <input type="text" required maxLength={4} value={monogram} onChange={(e) => setMonogram(e.target.value)} placeholder="Monogram (RH)" className="px-3 py-2 rounded-lg border border-slate-300 text-sm" />
              <input type="color" value={accentColor} onChange={(e) => setAccentColor(e.target.value)} className="w-full h-9 rounded-lg border border-slate-300 p-1" />
              <select value={planType} onChange={(e) => setPlanType(e.target.value as 'free' | 'pro' | 'enterprise')} className="px-3 py-2 rounded-lg border border-slate-300 text-sm">
                <option value="free">Free (View-Only Menu)</option>
                <option value="pro">Pro (Orders + Stock)</option>
                <option value="enterprise">Enterprise</option>
              </select>
              <input type="text" value={whatsappNumber} onChange={(e) => setWhatsappNumber(e.target.value)} placeholder="WhatsApp #" className="px-3 py-2 rounded-lg border border-slate-300 text-sm" />
              <input type="time" value={orderStart} onChange={(e) => setOrderStart(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300 text-sm" />
              <input type="time" value={orderEnd} onChange={(e) => setOrderEnd(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="font-bold text-slate-600">Languages:</span>
              {languages.map((l) => (
                <label key={l.LanguageCode} className="inline-flex items-center gap-1">
                  <input
                    type="checkbox"
                    checked={enabledLangs.includes(l.LanguageCode)}
                    onChange={() =>
                      setEnabledLangs((prev) =>
                        prev.includes(l.LanguageCode)
                          ? prev.length > 1
                            ? prev.filter((x) => x !== l.LanguageCode)
                            : prev
                          : [...prev, l.LanguageCode]
                      )
                    }
                  />
                  {l.NativeName}
                </label>
              ))}
              <select value={defaultLang} onChange={(e) => setDefaultLang(e.target.value)} className="ml-auto px-2 py-1 rounded border border-slate-300">
                {languages.map((l) => <option key={l.LanguageCode} value={l.LanguageCode}>Default: {l.LanguageCode}</option>)}
              </select>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="text-xs font-bold text-slate-700">Initial Shop Owner Account</div>
              <div className="grid grid-cols-2 gap-2">
                <input type="text" required value={ownerFullName} onChange={(e) => setOwnerFullName(e.target.value)} placeholder="Owner Full Name" className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white" />
                <input type="text" required value={ownerUsername} onChange={(e) => setOwnerUsername(e.target.value)} placeholder="Owner Username" className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white" />
                <input type="password" required minLength={8} value={ownerPassword} onChange={(e) => setOwnerPassword(e.target.value)} placeholder="Initial Password (8+ chars)" className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white col-span-2" />
              </div>
            </div>

            <button type="submit" disabled={saving} className="w-full py-2.5 rounded-xl bg-rose-600 text-white text-sm font-bold">
              {saving ? 'Provisioning Shop...' : 'Create Shop & Owner Account'}
            </button>
          </form>
        </div>
      )}

      <ShopQrModal
        open={Boolean(qrTarget)}
        onClose={() => setQrTarget(null)}
        slug={qrTarget?.Slug ?? ''}
        businessName={qrTarget?.BusinessName ?? ''}
        monogram={qrTarget?.Monogram}
        accentColor={qrTarget?.AccentColor}
      />
    </div>
  )
}
