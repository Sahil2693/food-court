import { useCallback, useEffect, useState } from 'react'
import { api, getApiErrorMessage } from '@/lib/api'
import ShopQrModal from '@/components/ShopQrModal'

type LangOption = { LanguageCode: string; Name: string; NativeName: string }
type ShopTranslationForm = {
  BusinessName: string
  Tagline: string
  LocationShort: string
  Address: string
  TimingDisplay: string
  FestivalName: string
  HygieneBadges: string[]
}

export default function ShopSettingsPage() {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [qrOpen, setQrOpen] = useState(false)

  const [slug, setSlug] = useState('')
  const [allLanguages, setAllLanguages] = useState<LangOption[]>([])
  const [defaultLang, setDefaultLang] = useState('en')
  const [enabledLangs, setEnabledLangs] = useState<string[]>(['en'])

  const [currencyCode, setCurrencyCode] = useState('INR')
  const [currencySymbol, setCurrencySymbol] = useState('₹')
  const [timezone, setTimezone] = useState('Asia/Kolkata')
  const [monogram, setMonogram] = useState('SG')
  const [accentColor, setAccentColor] = useState('#D97706')
  const [paymentMethodsText, setPaymentMethodsText] = useState('UPI, GPay, Cash')

  const [orderStartTime, setOrderStartTime] = useState('17:00')
  const [orderEndTime, setOrderEndTime] = useState('23:30')
  const [openDays, setOpenDays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6])
  const [isOrdersPaused, setIsOrdersPaused] = useState(false)

  const [repeatActive, setRepeatActive] = useState(false)
  const [repeatType, setRepeatType] = useState<'percent' | 'flat'>('percent')
  const [repeatValue, setRepeatValue] = useState('5')
  const [repeatMinOrder, setRepeatMinOrder] = useState('100')

  const [festActive, setFestActive] = useState(false)
  const [festType, setFestType] = useState<'percent' | 'flat'>('percent')
  const [festValue, setFestValue] = useState('10')
  const [festStart, setFestStart] = useState('')
  const [festEnd, setFestEnd] = useState('')

  const [googleReviewUrl, setGoogleReviewUrl] = useState('')
  const [instagramUrl, setInstagramUrl] = useState('')
  const [instagramHandle, setInstagramHandle] = useState('')
  const [whatsappNumber, setWhatsappNumber] = useState('')
  const [mapsUrl, setMapsUrl] = useState('')

  const [translations, setTranslations] = useState<Record<string, ShopTranslationForm>>({})

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await api.get<{ data: any }>('/owner/settings')
      const d = res.data.data
      setSlug(d.Slug)
      setAllLanguages(d.AllLanguages)
      setDefaultLang(d.DefaultLanguageCode)
      setEnabledLangs(d.EnabledLanguages)
      setCurrencyCode(d.CurrencyCode)
      setCurrencySymbol(d.CurrencySymbol)
      setTimezone(d.Timezone)
      setMonogram(d.Monogram)
      setAccentColor(d.AccentColor)
      setPaymentMethodsText((d.PaymentMethods || []).join(', '))
      setOrderStartTime(d.OrderStartTime)
      setOrderEndTime(d.OrderEndTime)
      setOpenDays(d.OpenDays || [0, 1, 2, 3, 4, 5, 6])
      setIsOrdersPaused(d.IsOrdersPaused === 1)
      setRepeatActive(d.RepeatDiscountActive === 1)
      setRepeatType(d.RepeatDiscountType)
      setRepeatValue(String(d.RepeatDiscountValue))
      setRepeatMinOrder(String(d.RepeatMinOrder))
      setFestActive(d.FestivalActive === 1)
      setFestType(d.FestivalDiscountType)
      setFestValue(String(d.FestivalDiscountValue))
      setFestStart(d.FestivalStartDate || '')
      setFestEnd(d.FestivalEndDate || '')
      setGoogleReviewUrl(d.GoogleReviewURL || '')
      setInstagramUrl(d.InstagramURL || '')
      setInstagramHandle(d.InstagramHandle || '')
      setWhatsappNumber(d.WhatsAppNumber || '')
      setMapsUrl(d.MapsURL || '')
      setTranslations(d.Translations || {})
      setError(null)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load settings'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    setToast(null)
    try {
      const cleanTranslations: Record<string, ShopTranslationForm> = {}
      for (const code of enabledLangs) {
        const cur = translations[code]
        if (cur?.BusinessName?.trim()) {
          cleanTranslations[code] = cur
        }
      }
      if (Object.keys(cleanTranslations).length === 0 && translations[defaultLang]) {
        cleanTranslations[defaultLang] = translations[defaultLang]
      }

      await api.put('/owner/settings', {
        DefaultLanguageCode: defaultLang,
        EnabledLanguages: enabledLangs.length > 0 ? enabledLangs : [defaultLang],
        CurrencyCode: currencyCode.trim(),
        CurrencySymbol: currencySymbol.trim(),
        Timezone: timezone.trim(),
        Monogram: monogram.trim(),
        AccentColor: accentColor,
        PaymentMethods: paymentMethodsText.split(',').map((s) => s.trim()).filter(Boolean),
        MapsURL: mapsUrl.trim() || null,
        InstagramHandle: instagramHandle.trim() || null,
        InstagramURL: instagramUrl.trim() || null,
        WhatsAppNumber: whatsappNumber.trim() || null,
        GoogleReviewURL: googleReviewUrl.trim() || null,
        OrderStartTime: orderStartTime,
        OrderEndTime: orderEndTime,
        OpenDays: openDays,
        IsOrdersPaused: isOrdersPaused ? 1 : 0,
        RepeatDiscountActive: repeatActive ? 1 : 0,
        RepeatDiscountType: repeatType,
        RepeatDiscountValue: Number(repeatValue) || 0,
        RepeatMinOrder: Number(repeatMinOrder) || 0,
        FestivalActive: festActive ? 1 : 0,
        FestivalDiscountType: festType,
        FestivalDiscountValue: Number(festValue) || 0,
        FestivalStartDate: festStart || null,
        FestivalEndDate: festEnd || null,
        Translations: cleanTranslations,
      })
      setToast('Shop settings saved successfully!')
      await load()
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to save settings'))
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <div className="text-sm text-slate-500">Loading settings...</div>

  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  const primaryTranslation =
    translations[defaultLang] || Object.values(translations).find((t) => t.BusinessName?.trim())
  const shopBusinessName = primaryTranslation?.BusinessName?.trim() || slug || 'Shop'
  const shopTagline = primaryTranslation?.Tagline?.trim() || null

  return (
    <>
    <form onSubmit={handleSave} className="space-y-5 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900">Shop Settings, Hours &amp; Offers</h1>
          <p className="text-xs text-slate-500">Public QR URL: <code>/s/{slug}</code></p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setQrOpen(true)}
            className="px-4 py-2.5 rounded-xl bg-white text-slate-800 border border-slate-300 text-xs font-bold hover:bg-slate-50"
          >
            Download / Print Shop QR
          </button>
          <button type="submit" disabled={saving} className="px-5 py-2.5 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700">
            {saving ? 'Saving...' : 'Save All Settings'}
          </button>
        </div>
      </div>

      {error && <div className="p-3 rounded-xl bg-rose-50 text-xs text-rose-700">{error}</div>}
      {toast && <div className="p-3 rounded-xl bg-emerald-50 text-xs text-emerald-700 font-bold">{toast}</div>}

      {/* Time-Gated Ordering */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
        <h2 className="text-sm font-bold text-slate-900">Time-Based Ordering &amp; Pause Control</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Order Start Time</label>
            <input type="time" value={orderStartTime} onChange={(e) => setOrderStartTime(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Order End Time</label>
            <input type="time" value={orderEndTime} onChange={(e) => setOrderEndTime(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Shop Timezone</label>
            <input type="text" value={timezone} onChange={(e) => setTimezone(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
          </div>
        </div>
        <div className="flex flex-wrap gap-2 pt-1">
          {dayNames.map((d, idx) => (
            <button
              key={d}
              type="button"
              onClick={() => setOpenDays((prev) => (prev.includes(idx) ? prev.filter((x) => x !== idx) : [...prev, idx]))}
              className={`px-3 py-1 rounded-lg text-xs font-bold border ${openDays.includes(idx) ? 'bg-slate-900 text-white border-slate-900' : 'bg-slate-50 text-slate-500 border-slate-200'}`}
            >
              {d}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-xs font-bold text-amber-800 pt-1">
          <input type="checkbox" checked={isOrdersPaused} onChange={(e) => setIsOrdersPaused(e.target.checked)} />
          Pause Online Ordering Now (Switch customer menu to View-Only mode)
        </label>
      </div>

      {/* Discounts */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
          <label className="flex items-center justify-between text-sm font-bold text-slate-900">
            <span>Repeat Customer Reward</span>
            <input type="checkbox" checked={repeatActive} onChange={(e) => setRepeatActive(e.target.checked)} />
          </label>
          <div className="grid grid-cols-3 gap-2">
            <select value={repeatType} onChange={(e) => setRepeatType(e.target.value as 'percent' | 'flat')} className="px-2 py-2 rounded-lg border border-slate-300 text-xs">
              <option value="percent">% Off</option>
              <option value="flat">Flat Off</option>
            </select>
            <input type="number" step="0.01" min="0" value={repeatValue} onChange={(e) => setRepeatValue(e.target.value)} placeholder="Value" className="px-2 py-2 rounded-lg border border-slate-300 text-xs" />
            <input type="number" step="1" min="0" value={repeatMinOrder} onChange={(e) => setRepeatMinOrder(e.target.value)} placeholder="Min Order" className="px-2 py-2 rounded-lg border border-slate-300 text-xs" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
          <label className="flex items-center justify-between text-sm font-bold text-slate-900">
            <span>Festival All-Menu Discount</span>
            <input type="checkbox" checked={festActive} onChange={(e) => setFestActive(e.target.checked)} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <select value={festType} onChange={(e) => setFestType(e.target.value as 'percent' | 'flat')} className="px-2 py-2 rounded-lg border border-slate-300 text-xs">
              <option value="percent">% Off</option>
              <option value="flat">Flat Off</option>
            </select>
            <input type="number" step="0.01" min="0" value={festValue} onChange={(e) => setFestValue(e.target.value)} placeholder="Value" className="px-2 py-2 rounded-lg border border-slate-300 text-xs" />
            <input type="date" value={festStart} onChange={(e) => setFestStart(e.target.value)} className="px-2 py-2 rounded-lg border border-slate-300 text-xs" />
            <input type="date" value={festEnd} onChange={(e) => setFestEnd(e.target.value)} className="px-2 py-2 rounded-lg border border-slate-300 text-xs" />
          </div>
        </div>
      </div>

      {/* Branding, Languages & Social Links */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
        <h2 className="text-sm font-bold text-slate-900">Branding, Languages &amp; Growth Links</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <input type="text" value={monogram} onChange={(e) => setMonogram(e.target.value)} placeholder="Monogram (SG)" className="px-3 py-2 rounded-lg border border-slate-300 text-xs" />
          <input type="color" value={accentColor} onChange={(e) => setAccentColor(e.target.value)} className="w-full h-9 rounded-lg border border-slate-300 p-1" />
          <input type="text" value={currencyCode} onChange={(e) => setCurrencyCode(e.target.value)} placeholder="INR" className="px-3 py-2 rounded-lg border border-slate-300 text-xs" />
          <input type="text" value={currencySymbol} onChange={(e) => setCurrencySymbol(e.target.value)} placeholder="₹" className="px-3 py-2 rounded-lg border border-slate-300 text-xs" />
        </div>
        <input type="text" value={paymentMethodsText} onChange={(e) => setPaymentMethodsText(e.target.value)} placeholder="UPI, GPay, Cash" className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input type="url" value={googleReviewUrl} onChange={(e) => setGoogleReviewUrl(e.target.value)} placeholder="Google Review URL" className="px-3 py-2 rounded-lg border border-slate-300 text-xs" />
          <input type="text" value={whatsappNumber} onChange={(e) => setWhatsappNumber(e.target.value)} placeholder="WhatsApp Number (for 1-3★ rescue)" className="px-3 py-2 rounded-lg border border-slate-300 text-xs" />
          <input type="url" value={instagramUrl} onChange={(e) => setInstagramUrl(e.target.value)} placeholder="Instagram URL" className="px-3 py-2 rounded-lg border border-slate-300 text-xs" />
          <input type="url" value={mapsUrl} onChange={(e) => setMapsUrl(e.target.value)} placeholder="Google Maps URL" className="px-3 py-2 rounded-lg border border-slate-300 text-xs" />
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <span className="text-xs font-bold text-slate-600">Enabled Languages:</span>
          {allLanguages.map((l) => (
            <label key={l.LanguageCode} className="inline-flex items-center gap-1.5 text-xs font-semibold">
              <input
                type="checkbox"
                checked={enabledLangs.includes(l.LanguageCode)}
                onChange={() =>
                  setEnabledLangs((prev) =>
                    prev.includes(l.LanguageCode)
                      ? prev.length > 1
                        ? prev.filter((c) => c !== l.LanguageCode)
                        : prev
                      : [...prev, l.LanguageCode]
                  )
                }
              />
              {l.NativeName}
            </label>
          ))}
        </div>

        {enabledLangs.map((code) => {
          const cur = translations[code] ?? {
            BusinessName: '',
            Tagline: '',
            LocationShort: '',
            Address: '',
            TimingDisplay: '',
            FestivalName: '',
            HygieneBadges: [],
          }
          const update = (field: keyof ShopTranslationForm, val: string) =>
            setTranslations((p) => ({ ...p, [code]: { ...cur, [field]: val } }))
          return (
            <div key={code} className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="text-xs font-bold text-slate-700 uppercase">Storefront Text ({code})</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input type="text" value={cur.BusinessName} onChange={(e) => update('BusinessName', e.target.value)} placeholder="Business Name" className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white" />
                <input type="text" value={cur.Tagline} onChange={(e) => update('Tagline', e.target.value)} placeholder="Tagline" className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white" />
                <input type="text" value={cur.LocationShort} onChange={(e) => update('LocationShort', e.target.value)} placeholder="Short Location" className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white" />
                <input type="text" value={cur.TimingDisplay} onChange={(e) => update('TimingDisplay', e.target.value)} placeholder="Timing Display Text" className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white" />
              </div>
            </div>
          )
        })}
      </div>
    </form>

      <ShopQrModal
        open={qrOpen}
        onClose={() => setQrOpen(false)}
        slug={slug}
        businessName={shopBusinessName}
        tagline={shopTagline}
        monogram={monogram}
        accentColor={accentColor}
      />
    </>
  )
}
