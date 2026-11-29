import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { api, getApiErrorMessage } from '@/lib/api'
import WaitTimeArcade from './WaitTimeArcade'

type VariantItem = {
  VariantID: number
  ItemID: number
  Price: number
  PortionMultiplier: number
  Label: string
}

type MenuItem = {
  ItemID: number
  CategoryID: number
  Price: number
  PrepTime: string | null
  IsJain: number
  IsBestseller: number
  IsSpicy: number
  ImgURL: string | null
  IsAvailable: number
  Name: string
  ShortDesc: string | null
  FullDesc: string | null
  Variants: VariantItem[]
  Ingredients: string[]
}

type MenuData = {
  client: {
    ClientID: number
    Slug: string
    DefaultLanguageCode: string
    ActiveLanguageCode: string
    Direction: 'ltr' | 'rtl'
    PlanType: string
  }
  languages: Array<{ LanguageCode: string; Name: string; NativeName: string; Direction: 'ltr' | 'rtl' }>
  branding: {
    BusinessName: string
    Tagline: string | null
    LocationShort: string | null
    Address: string | null
    TimingDisplay: string | null
    FestivalName: string | null
    HygieneBadges: string[]
    CurrencyCode: string
    CurrencySymbol: string
    Monogram: string
    LogoURL: string | null
    HeroImgURL: string | null
    AccentColor: string
    PaymentMethods: string[]
    MapsURL: string | null
    InstagramHandle: string | null
    InstagramURL: string | null
    WhatsAppNumber: string | null
    PhoneNumber: string | null
    GoogleReviewURL: string | null
  }
  categories: Array<{ CategoryID: number; Emoji: string | null; Name: string }>
  items: MenuItem[]
}

type StatusData = {
  isOrderOpen: boolean
  reason: string
  isOrdersPaused: boolean
  orderStartTime: string
  orderEndTime: string
  repeatCustomer: {
    isRepeat: boolean
    visitCount: number
    discountActive: boolean
    discountType: 'percent' | 'flat'
    discountValue: number
    minOrder: number
  }
  festivalOffer: {
    active: boolean
    discountType: 'percent' | 'flat'
    discountValue: number
  }
  availabilityByItem: Record<number, { isAvailable: boolean; servingsLeft: number | null }>
  availabilityByVariant: Record<number, { isAvailable: boolean; servingsLeft: number | null }>
}

type CartLine = {
  key: string
  itemId: number
  variantId: number | null
  name: string
  variantLabel: string | null
  unitPrice: number
  quantity: number
  itemNote: string
}

export default function CustomerMenuPage() {
  const { slug = 'twister-potato' } = useParams()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const qrContext = searchParams.get('ctx') ?? ''

  const [lang, setLang] = useState<string>('')
  const [menuData, setMenuData] = useState<MenuData | null>(null)
  const [statusData, setStatusData] = useState<StatusData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [activeTab, setActiveTab] = useState<'menu' | 'arcade'>('menu')
  const [selectedCategory, setSelectedCategory] = useState<number | 'all'>('all')
  const [search, setSearch] = useState('')
  const [quickFilter, setQuickFilter] = useState<'all' | 'jain' | 'under100' | 'bestseller'>('all')

  // Sheets & Modals
  const [detailItem, setDetailItem] = useState<MenuItem | null>(null)
  const [detailVariantId, setDetailVariantId] = useState<number | null>(null)
  const [detailNote, setDetailNote] = useState('')
  const [qrModalOpen, setQrModalOpen] = useState(false)

  // Cart & Checkout
  const [cart, setCart] = useState<CartLine[]>([])
  const [cartOpen, setCartOpen] = useState(false)
  const [tableOrNote, setTableOrNote] = useState(qrContext)
  const [paymentMode, setPaymentMode] = useState('UPI')
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)

  const loadStorefront = useCallback(
    async (requestedLang?: string) => {
      try {
        const [menuRes, statusRes] = await Promise.all([
          api.get<{ data: MenuData }>(`/public/${slug}/menu`, {
            params: requestedLang ? { lang: requestedLang } : undefined,
          }),
          api.get<{ data: StatusData }>(`/public/${slug}/status`),
        ])
        setMenuData(menuRes.data.data)
        setStatusData(statusRes.data.data)
        if (!requestedLang) setLang(menuRes.data.data.client.ActiveLanguageCode)
        if (menuRes.data.data.branding.PaymentMethods.length > 0) {
          setPaymentMode(menuRes.data.data.branding.PaymentMethods[0])
        }
        setError(null)
      } catch (err) {
        setError(getApiErrorMessage(err, 'Unable to load shop menu'))
      } finally {
        setLoading(false)
      }
    },
    [slug]
  )

  useEffect(() => {
    loadStorefront()
  }, [loadStorefront])

  useEffect(() => {
    if (qrContext) setTableOrNote(qrContext)
  }, [qrContext])

  // Refresh live status every 20 seconds so Sold-Out / Paused updates stay accurate
  useEffect(() => {
    const id = window.setInterval(() => {
      api
        .get<{ data: StatusData }>(`/public/${slug}/status`)
        .then((res) => setStatusData(res.data.data))
        .catch(() => {})
    }, 20000)
    return () => window.clearInterval(id)
  }, [slug])

  const handleLanguageSwitch = async (nextLang: string) => {
    setLang(nextLang)
    await loadStorefront(nextLang)
  }

  const getItemAvail = useCallback(
    (item: MenuItem) => {
      const live = statusData?.availabilityByItem?.[item.ItemID]
      if (live) return live
      return { isAvailable: item.IsAvailable === 1, servingsLeft: null }
    },
    [statusData]
  )

  const openDishSheet = (item: MenuItem) => {
    setDetailItem(item)
    setDetailVariantId(item.Variants[0]?.VariantID ?? null)
    setDetailNote('')
  }

  const addLineToCart = (item: MenuItem, variant: VariantItem | null, note = '') => {
    const key = `${item.ItemID}-${variant?.VariantID ?? 'base'}-${note.trim()}`
    const price = variant ? variant.Price : item.Price
    setCart((prev) => {
      const existing = prev.find((l) => l.key === key)
      if (existing) {
        return prev.map((l) => (l.key === key ? { ...l, quantity: l.quantity + 1 } : l))
      }
      return [
        ...prev,
        {
          key,
          itemId: item.ItemID,
          variantId: variant?.VariantID ?? null,
          name: item.Name,
          variantLabel: variant?.Label ?? null,
          unitPrice: price,
          quantity: 1,
          itemNote: note.trim(),
        },
      ]
    })
  }

  const updateCartQty = (key: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((l) => (l.key === key ? { ...l, quantity: l.quantity + delta } : l))
        .filter((l) => l.quantity > 0)
    )
  }

  const filteredItems = useMemo(() => {
    if (!menuData) return []
    const q = search.trim().toLowerCase()
    return menuData.items.filter((item) => {
      if (selectedCategory !== 'all' && item.CategoryID !== selectedCategory) return false
      if (quickFilter === 'jain' && item.IsJain !== 1) return false
      if (quickFilter === 'under100' && item.Price > 100) return false
      if (quickFilter === 'bestseller' && item.IsBestseller !== 1) return false
      if (q && !item.Name.toLowerCase().includes(q) && !(item.ShortDesc || '').toLowerCase().includes(q)) {
        return false
      }
      return true
    })
  }, [menuData, selectedCategory, quickFilter, search])

  const bestsellers = useMemo(
    () => (menuData?.items ?? []).filter((i) => i.IsBestseller === 1),
    [menuData]
  )

  const subtotal = useMemo(
    () => Math.round(cart.reduce((s, l) => s + l.unitPrice * l.quantity, 0) * 100) / 100,
    [cart]
  )

  // Client preview of highest-discount logic (server recomputes authoritatively on submit)
  const discountPreview = useMemo(() => {
    if (!statusData || subtotal <= 0) return { source: 'none', amount: 0 }
    let repeatSaving = 0
    const rc = statusData.repeatCustomer
    if (rc.isRepeat && rc.discountActive && subtotal >= rc.minOrder) {
      repeatSaving =
        rc.discountType === 'percent'
          ? (subtotal * rc.discountValue) / 100
          : rc.discountValue
    }
    let festSaving = 0
    const fo = statusData.festivalOffer
    if (fo.active) {
      festSaving =
        fo.discountType === 'percent'
          ? (subtotal * fo.discountValue) / 100
          : fo.discountValue
    }
    repeatSaving = Math.min(subtotal, Math.round(repeatSaving * 100) / 100)
    festSaving = Math.min(subtotal, Math.round(festSaving * 100) / 100)
    if (festSaving <= 0 && repeatSaving <= 0) return { source: 'none', amount: 0 }
    if (festSaving >= repeatSaving) return { source: 'festival', amount: festSaving }
    return { source: 'repeat', amount: repeatSaving }
  }, [statusData, subtotal])

  const totalAfterDiscount = Math.max(0, Math.round((subtotal - discountPreview.amount) * 100) / 100)
  const totalCartItems = cart.reduce((s, l) => s + l.quantity, 0)

  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (cart.length === 0) return
    setSubmitting(true)
    setSubmitError(null)
    try {
      const res = await api.post<{ data: { OrderNumber: string; OrderDate: string } }>(
        `/public/${slug}/orders`,
        {
          languageCode: lang || menuData?.client.DefaultLanguageCode || 'en',
          paymentMode,
          tableOrNote: tableOrNote.trim() || null,
          items: cart.map((l) => ({
            itemId: l.itemId,
            variantId: l.variantId,
            quantity: l.quantity,
            itemNote: l.itemNote || null,
          })),
        }
      )
      setCart([])
      setCartOpen(false)
      navigate(`/s/${slug}/order/${res.data.data.OrderNumber}?date=${res.data.data.OrderDate}`)
    } catch (err) {
      setSubmitError(getApiErrorMessage(err, 'Could not submit order. Please try again.'))
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-dvh bg-slate-50 flex items-center justify-center p-6 text-slate-600">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 mx-auto border-2 border-amber-600 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm font-medium">Loading digital menu...</p>
        </div>
      </div>
    )
  }

  if (error || !menuData) {
    return (
      <div className="min-h-dvh bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-sm w-full bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-3">
          <div className="text-3xl">🍽️</div>
          <h1 className="text-lg font-bold text-slate-900">Shop Unavailable</h1>
          <p className="text-sm text-slate-500">{error || 'This QR menu link is inactive or invalid.'}</p>
        </div>
      </div>
    )
  }

  const { branding, client, languages, categories } = menuData
  const accent = branding.AccentColor || '#D97706'
  const canOrder = statusData?.isOrderOpen ?? false
  const shareUrl = `${window.location.origin}/s/${slug}${qrContext ? `?ctx=${encodeURIComponent(qrContext)}` : ''}`

  return (
    <div dir={client.Direction} className="min-h-dvh bg-slate-50 text-slate-900 pb-24">
      <div className="mobile-frame min-h-dvh bg-white shadow-sm border-x border-slate-100">
        {/* ── Hero Header ─────────────────────────────────────────────────── */}
        <header
          className="p-4 text-white relative overflow-hidden"
          style={{ background: `linear-gradient(135deg, ${accent}, #1e293b)` }}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-12 h-12 rounded-2xl bg-white/15 backdrop-blur flex items-center justify-center font-extrabold text-lg shrink-0 border border-white/25">
                {branding.Monogram}
              </div>
              <div className="min-w-0">
                <h1 className="text-lg font-extrabold leading-tight truncate">{branding.BusinessName}</h1>
                {branding.Tagline && <p className="text-xs text-white/85 truncate">{branding.Tagline}</p>}
                {branding.LocationShort && (
                  <p className="text-[11px] text-white/75 mt-0.5 truncate">📍 {branding.LocationShort}</p>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setQrModalOpen(true)}
              className="shrink-0 px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-[11px] font-semibold border border-white/20"
            >
              QR
            </button>
          </div>

          {/* Language Switch + Open/Closed Status */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/25 text-[11px] font-semibold">
              <span className={`w-2 h-2 rounded-full ${canOrder ? 'bg-emerald-400' : 'bg-amber-300'}`} />
              {canOrder
                ? `Ordering Open (${statusData?.orderStartTime}–${statusData?.orderEndTime})`
                : statusData?.reason === 'paused'
                  ? 'Paused (View-Only)'
                  : statusData?.reason === 'free_plan'
                    ? 'Digital View-Only Menu'
                    : `View-Only • Opens ${statusData?.orderStartTime}`}
            </div>

            <div className="flex items-center gap-1 bg-black/25 rounded-full p-0.5">
              {languages.map((l) => (
                <button
                  key={l.LanguageCode}
                  type="button"
                  onClick={() => handleLanguageSwitch(l.LanguageCode)}
                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold transition ${
                    lang === l.LanguageCode ? 'bg-white text-slate-900' : 'text-white/80 hover:text-white'
                  }`}
                >
                  {l.NativeName}
                </button>
              ))}
            </div>
          </div>

          {/* Hygiene Badges & Context Pill */}
          {(branding.HygieneBadges.length > 0 || qrContext) && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {qrContext && (
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/25 border border-emerald-300/40 text-[10px] font-bold">
                  📌 Serving: {qrContext}
                </span>
              )}
              {branding.HygieneBadges.map((b) => (
                <span key={b} className="px-2 py-0.5 rounded-full bg-white/15 text-[10px] font-medium">
                  ✓ {b}
                </span>
              ))}
            </div>
          )}
        </header>

        {/* ── Festival / Repeat Discount Banner ───────────────────────────── */}
        {(statusData?.festivalOffer.active ||
          (statusData?.repeatCustomer.isRepeat && statusData?.repeatCustomer.discountActive)) && (
          <div className="px-4 py-2 bg-amber-50 border-b border-amber-200 text-xs font-semibold text-amber-900 flex items-center justify-between gap-2">
            <span>
              🎉{' '}
              {statusData.festivalOffer.active
                ? `${branding.FestivalName || 'Festive Offer'}: ${
                    statusData.festivalOffer.discountType === 'percent'
                      ? `${statusData.festivalOffer.discountValue}% OFF`
                      : `${branding.CurrencySymbol}${statusData.festivalOffer.discountValue} OFF`
                  } on all items!`
                : `Welcome back! Repeat Reward: ${
                    statusData.repeatCustomer.discountType === 'percent'
                      ? `${statusData.repeatCustomer.discountValue}% OFF`
                      : `${branding.CurrencySymbol}${statusData.repeatCustomer.discountValue} OFF`
                  } on ${branding.CurrencySymbol}${statusData.repeatCustomer.minOrder}+`}
            </span>
          </div>
        )}

        {/* ── 2-Tab Navigation: Menu | Wait-Time Arcade ───────────────────── */}
        <div className="sticky top-0 z-20 bg-white border-b border-slate-200 px-4 pt-2 flex gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('menu')}
            className={`flex-1 pb-2.5 text-sm font-bold border-b-2 transition ${
              activeTab === 'menu' ? 'text-slate-900' : 'border-transparent text-slate-400'
            }`}
            style={activeTab === 'menu' ? { borderColor: accent, color: accent } : undefined}
          >
            🍽️ Menu
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('arcade')}
            className={`flex-1 pb-2.5 text-sm font-bold border-b-2 transition ${
              activeTab === 'arcade' ? 'text-slate-900' : 'border-transparent text-slate-400'
            }`}
            style={activeTab === 'arcade' ? { borderColor: accent, color: accent } : undefined}
          >
            🎮 Wait-Time Arcade
          </button>
        </div>

        {activeTab === 'arcade' ? (
          <div className="p-4">
            <WaitTimeArcade
              accentColor={accent}
              currencySymbol={branding.CurrencySymbol}
              items={menuData.items.map((i) => ({
                ItemID: i.ItemID,
                Name: i.Name,
                Price: i.Price,
                IsJain: i.IsJain,
                IsBestseller: i.IsBestseller,
                IsAvailable: getItemAvail(i).isAvailable,
              }))}
              onPickDish={(itemId) => {
                const found = menuData.items.find((i) => i.ItemID === itemId)
                if (found) {
                  setActiveTab('menu')
                  openDishSheet(found)
                }
              }}
              googleReviewUrl={branding.GoogleReviewURL}
              instagramUrl={branding.InstagramURL}
              instagramHandle={branding.InstagramHandle}
            />
          </div>
        ) : (
          <div className="p-4 space-y-4">
            {/* Search & Quick Filters */}
            <div className="space-y-2.5">
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search gola, bhaji, shake..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 border border-slate-200 text-sm focus:outline-none focus:bg-white focus:border-amber-500"
              />
              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {(
                  [
                    ['all', 'All'],
                    ['bestseller', '🔥 Bestseller'],
                    ['jain', '🌿 Jain'],
                    ['under100', `💸 Under ${branding.CurrencySymbol}100`],
                  ] as const
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setQuickFilter(k)}
                    className={`px-3 py-1 rounded-full text-xs font-semibold shrink-0 border transition ${
                      quickFilter === k
                        ? 'text-white border-transparent'
                        : 'bg-white text-slate-600 border-slate-200'
                    }`}
                    style={quickFilter === k ? { backgroundColor: accent } : undefined}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            {/* Must-Try Bestseller Horizontal Strip */}
            {bestsellers.length > 0 && selectedCategory === 'all' && !search && quickFilter === 'all' && (
              <div className="space-y-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Must-Try Favorites
                </h2>
                <div className="flex gap-2.5 overflow-x-auto pb-1">
                  {bestsellers.map((item) => {
                    const avail = getItemAvail(item)
                    return (
                      <button
                        key={item.ItemID}
                        type="button"
                        onClick={() => openDishSheet(item)}
                        className="w-40 shrink-0 text-left p-3 rounded-2xl bg-amber-50/70 border border-amber-200/80 hover:border-amber-400 transition space-y-1"
                      >
                        <div className="flex items-center justify-between text-[10px] font-bold text-amber-700">
                          <span>⭐ MUST TRY</span>
                          {!avail.isAvailable && <span className="text-rose-600">SOLD OUT</span>}
                        </div>
                        <div className="text-sm font-bold text-slate-900 line-clamp-2">{item.Name}</div>
                        <div className="text-xs font-extrabold text-slate-700">
                          {branding.CurrencySymbol}{item.Price}
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {/* Category Pills */}
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setSelectedCategory('all')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 border ${
                  selectedCategory === 'all'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-600 border-slate-200'
                }`}
              >
                All Categories
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.CategoryID}
                  type="button"
                  onClick={() => setSelectedCategory(cat.CategoryID)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 border ${
                    selectedCategory === cat.CategoryID
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-600 border-slate-200'
                  }`}
                >
                  {cat.Emoji ? `${cat.Emoji} ` : ''}
                  {cat.Name}
                </button>
              ))}
            </div>

            {/* Dish Cards */}
            <div className="space-y-3">
              {filteredItems.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-500">
                  No dishes match your filters.
                </div>
              ) : (
                filteredItems.map((item) => {
                  const avail = getItemAvail(item)
                  const lowLeft = avail.isAvailable && avail.servingsLeft !== null && avail.servingsLeft <= 5
                  return (
                    <div
                      key={item.ItemID}
                      className={`rounded-2xl border p-3.5 flex gap-3 justify-between transition ${
                        avail.isAvailable
                          ? 'bg-white border-slate-200 hover:border-slate-300'
                          : 'bg-slate-50 border-slate-200 opacity-65'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => openDishSheet(item)}
                        className="flex-1 text-left min-w-0 space-y-1"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-block w-3 h-3 rounded-sm border border-emerald-600 p-0.5">
                            <span className="block w-full h-full rounded-full bg-emerald-600" />
                          </span>
                          {item.IsJain === 1 && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                              Jain
                            </span>
                          )}
                          {item.IsSpicy === 1 && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-50 text-rose-700">
                              🌶️ Spicy
                            </span>
                          )}
                          {lowLeft && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                              Only {avail.servingsLeft} left
                            </span>
                          )}
                          {!avail.isAvailable && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-100 text-rose-700">
                              Sold Out
                            </span>
                          )}
                        </div>

                        <h3 className="text-sm font-bold text-slate-900">{item.Name}</h3>
                        {item.ShortDesc && (
                          <p className="text-xs text-slate-500 line-clamp-2">{item.ShortDesc}</p>
                        )}
                        <div className="pt-1 flex items-center gap-2 text-xs font-bold text-slate-800">
                          <span>
                            {branding.CurrencySymbol}
                            {item.Variants.length > 0
                              ? `${Math.min(...item.Variants.map((v) => v.Price))}+`
                              : item.Price}
                          </span>
                          {item.PrepTime && (
                            <span className="text-[11px] font-normal text-slate-400">• ⏱ {item.PrepTime}</span>
                          )}
                        </div>
                      </button>

                      <div className="flex flex-col items-end justify-center shrink-0">
                        {canOrder && avail.isAvailable ? (
                          <button
                            type="button"
                            onClick={() => {
                              if (item.Variants.length > 0) {
                                openDishSheet(item)
                              } else {
                                addLineToCart(item, null)
                              }
                            }}
                            className="px-3.5 py-2 rounded-xl text-xs font-bold text-white shadow-sm active:scale-95 transition"
                            style={{ backgroundColor: accent }}
                          >
                            {item.Variants.length > 0 ? 'Choose' : '+ Add'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openDishSheet(item)}
                            className="px-3 py-1.5 rounded-xl text-[11px] font-semibold bg-slate-100 text-slate-600"
                          >
                            Details
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })
              )}
            </div>

            {/* Footer Info */}
            <footer className="pt-4 border-t border-slate-200 text-xs text-slate-500 space-y-2">
              {branding.Address && <p>📍 {branding.Address}</p>}
              {branding.TimingDisplay && <p>🕒 {branding.TimingDisplay}</p>}
              <div className="flex flex-wrap gap-2 pt-1">
                {branding.MapsURL && (
                  <a href={branding.MapsURL} target="_blank" rel="noreferrer" className="px-2.5 py-1 rounded-lg bg-slate-100 font-semibold text-slate-700">
                    Google Maps
                  </a>
                )}
                {branding.WhatsAppNumber && (
                  <a
                    href={`https://wa.me/${branding.WhatsAppNumber.replace(/\D/g, '')}`}
                    target="_blank"
                    rel="noreferrer"
                    className="px-2.5 py-1 rounded-lg bg-emerald-50 font-semibold text-emerald-700"
                  >
                    WhatsApp Shop
                  </a>
                )}
              </div>
            </footer>
          </div>
        )}
      </div>

      {/* ── Sticky Bottom Cart Bar ────────────────────────────────────────── */}
      {canOrder && totalCartItems > 0 && (
        <div className="fixed bottom-3 inset-x-0 z-30 px-4">
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="mobile-frame w-full rounded-2xl p-3.5 text-white shadow-xl flex items-center justify-between"
            style={{ backgroundColor: accent }}
          >
            <div className="text-left">
              <div className="text-xs font-bold opacity-90">{totalCartItems} item(s) in cart</div>
              <div className="text-sm font-extrabold">
                {branding.CurrencySymbol}
                {totalAfterDiscount}
                {discountPreview.amount > 0 && (
                  <span className="ml-1.5 text-[11px] font-semibold bg-white/20 px-1.5 py-0.5 rounded">
                    Saved {branding.CurrencySymbol}{discountPreview.amount}
                  </span>
                )}
              </div>
            </div>
            <span className="text-sm font-extrabold bg-white/20 px-3 py-1.5 rounded-xl">
              Checkout →
            </span>
          </button>
        </div>
      )}

      {/* ── Dish Detail Bottom Sheet ──────────────────────────────────────── */}
      {detailItem && (
        <div className="fixed inset-0 z-40 bg-slate-900/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-[480px] bg-white rounded-t-3xl sm:rounded-3xl p-5 space-y-4 max-h-[85dvh] overflow-y-auto animate-slide-up">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">{detailItem.Name}</h2>
                {detailItem.PrepTime && <p className="text-xs text-slate-500">⏱ Prep time: {detailItem.PrepTime}</p>}
              </div>
              <button
                type="button"
                onClick={() => setDetailItem(null)}
                className="w-8 h-8 rounded-full bg-slate-100 text-slate-600 font-bold"
              >
                ✕
              </button>
            </div>

            {(detailItem.FullDesc || detailItem.ShortDesc) && (
              <p className="text-sm text-slate-600">{detailItem.FullDesc || detailItem.ShortDesc}</p>
            )}

            {detailItem.Ingredients.length > 0 && (
              <div>
                <div className="text-[11px] font-bold uppercase text-slate-400 mb-1.5">Key Ingredients</div>
                <div className="flex flex-wrap gap-1.5">
                  {detailItem.Ingredients.map((ing) => (
                    <span key={ing} className="px-2.5 py-1 rounded-full bg-slate-100 text-xs font-medium text-slate-700">
                      {ing}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {detailItem.Variants.length > 0 && (
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase text-slate-400">Choose Portion</div>
                <div className="space-y-1.5">
                  {detailItem.Variants.map((v) => {
                    const varAvail = statusData?.availabilityByVariant?.[v.VariantID]
                    const disabled = varAvail && !varAvail.isAvailable
                    return (
                      <label
                        key={v.VariantID}
                        className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer ${
                          detailVariantId === v.VariantID
                            ? 'border-amber-500 bg-amber-50/50'
                            : 'border-slate-200'
                        } ${disabled ? 'opacity-50 pointer-events-none' : ''}`}
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="radio"
                            name="variant"
                            checked={detailVariantId === v.VariantID}
                            onChange={() => setDetailVariantId(v.VariantID)}
                          />
                          <span className="text-sm font-semibold text-slate-800">{v.Label}</span>
                        </div>
                        <span className="text-sm font-bold text-slate-900">
                          {branding.CurrencySymbol}{v.Price}
                        </span>
                      </label>
                    )
                  })}
                </div>
              </div>
            )}

            {canOrder && getItemAvail(detailItem).isAvailable && (
              <div className="space-y-3 pt-1">
                <input
                  type="text"
                  value={detailNote}
                  onChange={(e) => setDetailNote(e.target.value)}
                  placeholder="Optional note (e.g. Less spicy, Extra sev, Jain)"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
                <button
                  type="button"
                  onClick={() => {
                    const chosenVar =
                      detailItem.Variants.find((v) => v.VariantID === detailVariantId) ?? null
                    addLineToCart(detailItem, chosenVar, detailNote)
                    setDetailItem(null)
                  }}
                  className="w-full py-3 rounded-xl text-white font-bold text-sm shadow"
                  style={{ backgroundColor: accent }}
                >
                  Add to Cart • {branding.CurrencySymbol}
                  {detailItem.Variants.find((v) => v.VariantID === detailVariantId)?.Price ?? detailItem.Price}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── 3-Tap Checkout Drawer (C2) ────────────────────────────────────── */}
      {cartOpen && (
        <div className="fixed inset-0 z-40 bg-slate-900/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handleCheckoutSubmit}
            className="w-full max-w-[480px] bg-white rounded-t-3xl sm:rounded-3xl p-5 space-y-4 max-h-[90dvh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold text-slate-900">Your Order</h2>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                className="w-8 h-8 rounded-full bg-slate-100 text-slate-600 font-bold"
              >
                ✕
              </button>
            </div>

            <div className="divide-y divide-slate-100">
              {cart.map((line) => (
                <div key={line.key} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900">{line.name}</div>
                    {line.variantLabel && (
                      <div className="text-xs text-slate-500">{line.variantLabel}</div>
                    )}
                    {line.itemNote && (
                      <div className="text-[11px] text-amber-700">Note: {line.itemNote}</div>
                    )}
                    <div className="text-xs font-semibold text-slate-700">
                      {branding.CurrencySymbol}{line.unitPrice} × {line.quantity}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => updateCartQty(line.key, -1)}
                      className="w-7 h-7 rounded-lg bg-slate-100 font-bold text-slate-700"
                    >
                      -
                    </button>
                    <span className="text-sm font-bold w-5 text-center">{line.quantity}</span>
                    <button
                      type="button"
                      onClick={() => updateCartQty(line.key, 1)}
                      className="w-7 h-7 rounded-lg bg-slate-100 font-bold text-slate-700"
                    >
                      +
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-600">
                Table / Room / Counter Note (optional)
              </label>
              <input
                type="text"
                value={tableOrNote}
                onChange={(e) => setTableOrNote(e.target.value)}
                placeholder="e.g. Table 4, Room 204, Parcel"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
              />
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-600">Payment Method</label>
              <div className="flex flex-wrap gap-2">
                {branding.PaymentMethods.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setPaymentMode(m)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${
                      paymentMode === m
                        ? 'text-white border-transparent'
                        : 'bg-slate-50 text-slate-700 border-slate-200'
                    }`}
                    style={paymentMode === m ? { backgroundColor: accent } : undefined}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 p-3 space-y-1 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span>{branding.CurrencySymbol}{subtotal}</span>
              </div>
              {discountPreview.amount > 0 && (
                <div className="flex justify-between text-emerald-700 font-semibold">
                  <span>
                    {discountPreview.source === 'festival' ? '🎉 Festival Discount' : '💛 Repeat Customer Reward'}
                  </span>
                  <span>-{branding.CurrencySymbol}{discountPreview.amount}</span>
                </div>
              )}
              <div className="flex justify-between font-extrabold text-slate-900 pt-1 border-t border-slate-200">
                <span>Payable Total</span>
                <span>{branding.CurrencySymbol}{totalAfterDiscount}</span>
              </div>
            </div>

            {submitError && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
                {submitError}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3.5 rounded-xl text-white font-extrabold text-sm shadow-lg disabled:opacity-50"
              style={{ backgroundColor: accent }}
            >
              {submitting ? 'Placing Order...' : `Confirm Order • ${branding.CurrencySymbol}${totalAfterDiscount}`}
            </button>
          </form>
        </div>
      )}

      {/* ── QR Standee Share Modal ────────────────────────────────────────── */}
      {qrModalOpen && (
        <div className="fixed inset-0 z-40 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="max-w-xs w-full bg-white rounded-3xl p-5 text-center space-y-3">
            <h3 className="text-base font-extrabold text-slate-900">{branding.BusinessName}</h3>
            <p className="text-xs text-slate-500">Scan or share this digital menu link</p>
            <img
              src={`https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(shareUrl)}`}
              alt="Shop QR Code"
              className="w-44 h-44 mx-auto rounded-xl border border-slate-200 bg-slate-50"
            />
            <div className="text-[11px] font-mono bg-slate-100 rounded-lg p-2 break-all text-slate-600">
              {shareUrl}
            </div>
            <button
              type="button"
              onClick={() => setQrModalOpen(false)}
              className="w-full py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
