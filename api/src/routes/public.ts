import { Hono } from 'hono'
import { getCookie, setCookie } from 'hono/cookie'
import { z } from 'zod'
import type { AppBindings } from '../types'
import { signCookieValue, verifyCookieValue } from '../lib/crypto'
import { evaluateOrderWindow } from '../lib/time'

const publicApi = new Hono<AppBindings>()

const orderSubmitSchema = z.object({
  languageCode: z.string().trim().min(2).max(10).default('en'),
  paymentMode: z.string().trim().min(1).max(30).default('unpaid'),
  tableOrNote: z.string().trim().max(250).optional().nullable(),
  items: z
    .array(
      z.object({
        itemId: z.number().int().positive(),
        variantId: z.number().int().positive().nullable().optional(),
        quantity: z.number().int().min(1).max(50),
        itemNote: z.string().trim().max(120).optional().nullable(),
      })
    )
    .min(1, 'Cart cannot be empty')
    .max(40),
})

function mapPaymentMode(raw: string): 'cash' | 'upi' | 'card' | 'unpaid' {
  const low = raw.trim().toLowerCase()
  if (low === 'cash') return 'cash'
  if (low === 'card') return 'card'
  if (low === 'upi' || low === 'gpay' || low === 'phonepe' || low === 'paytm') return 'upi'
  return 'unpaid'
}

type ClientSettingsRow = {
  ClientID: number
  Slug: string
  DefaultLanguageCode: string
  PlanType: string
  IsActive: number
  ExpiresAt: string | null
  CurrencyCode: string
  CurrencySymbol: string
  Timezone: string
  Monogram: string
  LogoURL: string | null
  HeroImgURL: string | null
  AccentColor: string
  PaymentMethodsJSON: string
  MapsURL: string | null
  InstagramHandle: string | null
  InstagramURL: string | null
  WhatsAppNumber: string | null
  PhoneNumber: string | null
  GoogleReviewURL: string | null
  OrderStartTime: string
  OrderEndTime: string
  OpenDaysJSON: string
  IsOrdersPaused: number
  RepeatDiscountActive: number
  RepeatDiscountType: 'percent' | 'flat'
  RepeatDiscountValue: number
  RepeatMinOrder: number
  FestivalActive: number
  FestivalDiscountType: 'percent' | 'flat'
  FestivalDiscountValue: number
  FestivalStartDate: string | null
  FestivalEndDate: string | null
}

async function fetchClientBySlug(db: D1Database, slug: string): Promise<ClientSettingsRow | null> {
  return db
    .prepare(
      `SELECT cl.ClientID, cl.Slug, cl.DefaultLanguageCode, cl.PlanType, cl.IsActive, cl.ExpiresAt,
              st.CurrencyCode, st.CurrencySymbol, st.Timezone, st.Monogram, st.LogoURL, st.HeroImgURL,
              st.AccentColor, st.PaymentMethodsJSON, st.MapsURL, st.InstagramHandle, st.InstagramURL,
              st.WhatsAppNumber, st.PhoneNumber, st.GoogleReviewURL,
              st.OrderStartTime, st.OrderEndTime, st.OpenDaysJSON, st.IsOrdersPaused,
              st.RepeatDiscountActive, st.RepeatDiscountType, st.RepeatDiscountValue, st.RepeatMinOrder,
              st.FestivalActive, st.FestivalDiscountType, st.FestivalDiscountValue,
              st.FestivalStartDate, st.FestivalEndDate
       FROM SHP_Client cl
       JOIN SHP_Settings st ON st.ClientID = cl.ClientID
       WHERE LOWER(cl.Slug) = LOWER(?)`
    )
    .bind(slug)
    .first<ClientSettingsRow>()
}

// Progressive Recipe Truth: computes live ServingsLeft for recipe-mapped items/variants,
// accounting for in-flight pending/preparing orders where StockDeducted = 0
async function computeAvailability(db: D1Database, clientId: number) {
  const { results: items } = await db
    .prepare(`SELECT ItemID, IsAvailable FROM MNU_Item WHERE ClientID = ? AND IsActive = 1`)
    .bind(clientId)
    .all<{ ItemID: number; IsAvailable: number }>()

  const { results: variants } = await db
    .prepare(`SELECT VariantID, ItemID, PortionMultiplier FROM MNU_ItemVariant WHERE ClientID = ? AND IsActive = 1`)
    .bind(clientId)
    .all<{ VariantID: number; ItemID: number; PortionMultiplier: number }>()

  const { results: recipes } = await db
    .prepare(
      `SELECT ii.ItemID, ii.VariantID, ii.IngredientID, ii.QuantityRequired, i.CurrentStock
       FROM MNU_ItemIngredient ii
       JOIN INV_Ingredient i ON i.IngredientID = ii.IngredientID AND i.ClientID = ii.ClientID AND i.IsActive = 1
       WHERE ii.ClientID = ?`
    )
    .bind(clientId)
    .all<{
      ItemID: number
      VariantID: number | null
      IngredientID: number
      QuantityRequired: number
      CurrentStock: number
    }>()

  // Subtract reserved ingredients from un-deducted pending/preparing orders
  const { results: pendingOrderItems } = await db
    .prepare(
      `SELECT oi.ItemID, oi.VariantID, oi.Quantity, COALESCE(v.PortionMultiplier, 1.0) AS PortionMultiplier
       FROM ORD_OrderItem oi
       JOIN ORD_Order o ON o.OrderID = oi.OrderID AND o.ClientID = oi.ClientID
       LEFT JOIN MNU_ItemVariant v ON v.VariantID = oi.VariantID AND v.ClientID = oi.ClientID
       WHERE o.ClientID = ? AND o.StockDeducted = 0 AND o.OrderStatus IN ('pending', 'preparing')`
    )
    .bind(clientId)
    .all<{ ItemID: number; VariantID: number | null; Quantity: number; PortionMultiplier: number }>()

  const effectiveStock = new Map<number, number>()
  for (const r of recipes) {
    if (!effectiveStock.has(r.IngredientID)) {
      effectiveStock.set(r.IngredientID, r.CurrentStock)
    }
  }

  for (const poi of pendingOrderItems) {
    const varOverrides = recipes.filter((r) => r.ItemID === poi.ItemID && r.VariantID === poi.VariantID)
    const baseRows = recipes.filter((r) => r.ItemID === poi.ItemID && r.VariantID === null)
    const usedRows = varOverrides.length > 0 ? varOverrides : baseRows
    const mult = varOverrides.length > 0 ? 1 : poi.PortionMultiplier

    for (const r of usedRows) {
      const cur = effectiveStock.get(r.IngredientID) ?? 0
      effectiveStock.set(r.IngredientID, cur - r.QuantityRequired * mult * poi.Quantity)
    }
  }

  const availabilityByItem: Record<number, { isAvailable: boolean; servingsLeft: number | null }> = {}
  const availabilityByVariant: Record<number, { isAvailable: boolean; servingsLeft: number | null }> = {}

  for (const item of items) {
    if (item.IsAvailable !== 1) {
      availabilityByItem[item.ItemID] = { isAvailable: false, servingsLeft: 0 }
      continue
    }
    const baseRecipes = recipes.filter((r) => r.ItemID === item.ItemID && r.VariantID === null)
    if (baseRecipes.length === 0) {
      // Unmapped item: progressive fallback to manual IsAvailable
      availabilityByItem[item.ItemID] = { isAvailable: true, servingsLeft: null }
    } else {
      let minServings = Infinity
      for (const r of baseRecipes) {
        const stock = Math.max(0, effectiveStock.get(r.IngredientID) ?? 0)
        const possible = Math.floor(stock / r.QuantityRequired)
        if (possible < minServings) minServings = possible
      }
      const left = minServings === Infinity ? 0 : minServings
      availabilityByItem[item.ItemID] = { isAvailable: left >= 1, servingsLeft: left }
    }
  }

  for (const v of variants) {
    const parent = availabilityByItem[v.ItemID]
    if (!parent || !parent.isAvailable) {
      availabilityByVariant[v.VariantID] = { isAvailable: false, servingsLeft: 0 }
      continue
    }
    const varOverrides = recipes.filter((r) => r.ItemID === v.ItemID && r.VariantID === v.VariantID)
    const baseRecipes = recipes.filter((r) => r.ItemID === v.ItemID && r.VariantID === null)
    const rows = varOverrides.length > 0 ? varOverrides : baseRecipes
    if (rows.length === 0) {
      availabilityByVariant[v.VariantID] = { isAvailable: true, servingsLeft: null }
    } else {
      const mult = varOverrides.length > 0 ? 1 : v.PortionMultiplier
      let minServings = Infinity
      for (const r of rows) {
        const stock = Math.max(0, effectiveStock.get(r.IngredientID) ?? 0)
        const possible = Math.floor(stock / (r.QuantityRequired * mult))
        if (possible < minServings) minServings = possible
      }
      const left = minServings === Infinity ? 0 : minServings
      availabilityByVariant[v.VariantID] = { isAvailable: left >= 1, servingsLeft: left }
    }
  }

  return { availabilityByItem, availabilityByVariant }
}

async function readRepeatVisitCount(
  signedCookie: string | undefined,
  clientId: number,
  secret: string
): Promise<number> {
  const payload = await verifyCookieValue(signedCookie, secret)
  if (!payload) return 0
  try {
    const data = JSON.parse(payload) as { clientId?: number; count?: number }
    if (data.clientId === clientId && Number.isInteger(data.count) && (data.count ?? 0) > 0) {
      return data.count!
    }
    return 0
  } catch {
    return 0
  }
}

function calcDiscountAmount(type: 'percent' | 'flat', value: number, subtotal: number): number {
  if (value <= 0 || subtotal <= 0) return 0
  if (type === 'percent') {
    return Math.min(subtotal, Math.round((subtotal * value) / 100 * 100) / 100)
  }
  return Math.min(subtotal, Math.round(value * 100) / 100)
}

function evaluateBestDiscount(
  shop: ClientSettingsRow,
  localDate: string,
  subtotal: number,
  repeatVisitCount: number
): { discountSource: 'none' | 'repeat' | 'festival'; discountAmount: number; isRepeatCustomer: 0 | 1 } {
  const isRepeatCustomer: 0 | 1 = repeatVisitCount > 0 ? 1 : 0

  let repeatSaving = 0
  if (
    isRepeatCustomer === 1 &&
    shop.RepeatDiscountActive === 1 &&
    subtotal >= shop.RepeatMinOrder
  ) {
    repeatSaving = calcDiscountAmount(shop.RepeatDiscountType, shop.RepeatDiscountValue, subtotal)
  }

  let festivalSaving = 0
  const festStartOk = !shop.FestivalStartDate || localDate >= shop.FestivalStartDate
  const festEndOk = !shop.FestivalEndDate || localDate <= shop.FestivalEndDate
  if (shop.FestivalActive === 1 && festStartOk && festEndOk) {
    festivalSaving = calcDiscountAmount(shop.FestivalDiscountType, shop.FestivalDiscountValue, subtotal)
  }

  if (festivalSaving <= 0 && repeatSaving <= 0) {
    return { discountSource: 'none', discountAmount: 0, isRepeatCustomer }
  }
  if (festivalSaving >= repeatSaving) {
    return { discountSource: 'festival', discountAmount: festivalSaving, isRepeatCustomer }
  }
  return { discountSource: 'repeat', discountAmount: repeatSaving, isRepeatCustomer }
}

// ── GET /api/public/brand (Client name & logo for login screen) ──────────────
publicApi.get('/brand', async (c) => {
  const shopSlug = (c.req.query('shop') || '').trim()

  const row = shopSlug
    ? await c.env.DB.prepare(
        `SELECT cl.ClientID, cl.Slug,
                COALESCE(tr.BusinessName, cl.Slug) AS BusinessName,
                tr.Tagline, st.Monogram, st.LogoURL, st.AccentColor
         FROM SHP_Client cl
         JOIN SHP_Settings st ON st.ClientID = cl.ClientID
         LEFT JOIN SHP_ClientTranslation tr
           ON tr.ClientID = cl.ClientID AND tr.LanguageCode = cl.DefaultLanguageCode
         WHERE LOWER(cl.Slug) = LOWER(?) AND cl.IsActive = 1`
      )
        .bind(shopSlug)
        .first()
    : await c.env.DB.prepare(
        `SELECT cl.ClientID, cl.Slug,
                COALESCE(tr.BusinessName, cl.Slug) AS BusinessName,
                tr.Tagline, st.Monogram, st.LogoURL, st.AccentColor
         FROM SHP_Client cl
         JOIN SHP_Settings st ON st.ClientID = cl.ClientID
         LEFT JOIN SHP_ClientTranslation tr
           ON tr.ClientID = cl.ClientID AND tr.LanguageCode = cl.DefaultLanguageCode
         WHERE cl.IsActive = 1
         ORDER BY cl.ClientID ASC
         LIMIT 1`
      ).first()

  if (!row) {
    return c.json({
      data: {
        Slug: null,
        BusinessName: 'Stall & Hotel OS',
        Tagline: 'Sign in to manage orders, menu & operations',
        Monogram: 'QR',
        LogoURL: null,
        AccentColor: '#D97706',
      },
    })
  }

  return c.json({ data: row })
})

// ── GET /api/public/:slug/menu (Cached-friendly storefront catalog) ──────────
publicApi.get('/:slug/menu', async (c) => {
  const slug = c.req.param('slug')
  const shop = await fetchClientBySlug(c.env.DB, slug)

  if (!shop || shop.IsActive !== 1) {
    return c.json({ error: 'Shop not found or currently inactive' }, 404)
  }

  const reqLang = (c.req.query('lang') || shop.DefaultLanguageCode).trim().toLowerCase()

  const { results: languages } = await c.env.DB.prepare(
    `SELECT cl.LanguageCode, l.Name, l.NativeName, l.Direction
     FROM SHP_ClientLanguage cl
     JOIN LOC_Language l ON l.LanguageCode = cl.LanguageCode AND l.IsActive = 1
     WHERE cl.ClientID = ? AND cl.IsActive = 1
     ORDER BY cl.SortOrder ASC`
  )
    .bind(shop.ClientID)
    .all<{ LanguageCode: string; Name: string; NativeName: string; Direction: 'ltr' | 'rtl' }>()

  const activeLang = languages.some((l) => l.LanguageCode === reqLang)
    ? reqLang
    : shop.DefaultLanguageCode

  const shopTranslation = await c.env.DB.prepare(
    `SELECT
       COALESCE(tReq.BusinessName, tDef.BusinessName, ?) AS BusinessName,
       COALESCE(tReq.Tagline, tDef.Tagline) AS Tagline,
       COALESCE(tReq.LocationShort, tDef.LocationShort) AS LocationShort,
       COALESCE(tReq.Address, tDef.Address) AS Address,
       COALESCE(tReq.TimingDisplay, tDef.TimingDisplay) AS TimingDisplay,
       COALESCE(tReq.FestivalName, tDef.FestivalName) AS FestivalName,
       COALESCE(tReq.HygieneBadgesJSON, tDef.HygieneBadgesJSON) AS HygieneBadgesJSON
     FROM SHP_Client cl
     LEFT JOIN SHP_ClientTranslation tReq ON tReq.ClientID = cl.ClientID AND tReq.LanguageCode = ?
     LEFT JOIN SHP_ClientTranslation tDef ON tDef.ClientID = cl.ClientID AND tDef.LanguageCode = cl.DefaultLanguageCode
     WHERE cl.ClientID = ?`
  )
    .bind(shop.Slug, activeLang, shop.ClientID)
    .first<{
      BusinessName: string
      Tagline: string | null
      LocationShort: string | null
      Address: string | null
      TimingDisplay: string | null
      FestivalName: string | null
      HygieneBadgesJSON: string | null
    }>()

  const { results: categories } = await c.env.DB.prepare(
    `SELECT c.CategoryID, c.Emoji, c.SortOrder,
            COALESCE(tReq.Name, tDef.Name, 'Category') AS Name
     FROM MNU_Category c
     LEFT JOIN MNU_CategoryTranslation tReq ON tReq.CategoryID = c.CategoryID AND tReq.LanguageCode = ?
     LEFT JOIN MNU_CategoryTranslation tDef ON tDef.CategoryID = c.CategoryID AND tDef.LanguageCode = ?
     WHERE c.ClientID = ? AND c.IsActive = 1
     ORDER BY c.SortOrder ASC, c.CategoryID ASC`
  )
    .bind(activeLang, shop.DefaultLanguageCode, shop.ClientID)
    .all()

  const { results: items } = await c.env.DB.prepare(
    `SELECT i.ItemID, i.CategoryID, i.Price, i.PrepTime, i.IsJain, i.IsBestseller, i.IsSpicy,
            i.ImgURL, i.IsAvailable, i.SortOrder,
            COALESCE(tReq.Name, tDef.Name, 'Item') AS Name,
            COALESCE(tReq.ShortDesc, tDef.ShortDesc) AS ShortDesc,
            COALESCE(tReq.FullDesc, tDef.FullDesc) AS FullDesc
     FROM MNU_Item i
     LEFT JOIN MNU_ItemTranslation tReq ON tReq.ItemID = i.ItemID AND tReq.LanguageCode = ?
     LEFT JOIN MNU_ItemTranslation tDef ON tDef.ItemID = i.ItemID AND tDef.LanguageCode = ?
     WHERE i.ClientID = ? AND i.IsActive = 1
     ORDER BY i.SortOrder ASC, i.ItemID ASC`
  )
    .bind(activeLang, shop.DefaultLanguageCode, shop.ClientID)
    .all()

  const { results: variants } = await c.env.DB.prepare(
    `SELECT v.VariantID, v.ItemID, v.Price, v.PortionMultiplier, v.SortOrder,
            COALESCE(tReq.Label, tDef.Label, 'Regular') AS Label
     FROM MNU_ItemVariant v
     LEFT JOIN MNU_ItemVariantTranslation tReq ON tReq.VariantID = v.VariantID AND tReq.LanguageCode = ?
     LEFT JOIN MNU_ItemVariantTranslation tDef ON tDef.VariantID = v.VariantID AND tDef.LanguageCode = ?
     WHERE v.ClientID = ? AND v.IsActive = 1
     ORDER BY v.SortOrder ASC, v.VariantID ASC`
  )
    .bind(activeLang, shop.DefaultLanguageCode, shop.ClientID)
    .all<{ VariantID: number; ItemID: number; Price: number; PortionMultiplier: number; SortOrder: number; Label: string }>()

  const { results: menuIngredients } = await c.env.DB.prepare(
    `SELECT ii.ItemID, ii.IngredientID,
            COALESCE(tReq.Name, tDef.Name, 'Ingredient') AS IngredientName
     FROM MNU_ItemIngredient ii
     JOIN INV_Ingredient ing ON ing.IngredientID = ii.IngredientID AND ing.ClientID = ii.ClientID AND ing.IsActive = 1
     LEFT JOIN INV_IngredientTranslation tReq ON tReq.IngredientID = ing.IngredientID AND tReq.LanguageCode = ?
     LEFT JOIN INV_IngredientTranslation tDef ON tDef.IngredientID = ing.IngredientID AND tDef.LanguageCode = ?
     WHERE ii.ClientID = ? AND ii.VariantID IS NULL AND ii.ShowOnMenu = 1`
  )
    .bind(activeLang, shop.DefaultLanguageCode, shop.ClientID)
    .all<{ ItemID: number; IngredientID: number; IngredientName: string }>()

  const variantsByItem = new Map<number, typeof variants>()
  for (const v of variants) {
    const arr = variantsByItem.get(v.ItemID) ?? []
    arr.push(v)
    variantsByItem.set(v.ItemID, arr)
  }

  const ingredientsByItem = new Map<number, string[]>()
  for (const mi of menuIngredients) {
    const arr = ingredientsByItem.get(mi.ItemID) ?? []
    if (!arr.includes(mi.IngredientName)) arr.push(mi.IngredientName)
    ingredientsByItem.set(mi.ItemID, arr)
  }

  const enrichedItems = items.map((item: any) => ({
    ...item,
    Variants: variantsByItem.get(item.ItemID) ?? [],
    Ingredients: ingredientsByItem.get(item.ItemID) ?? [],
  }))

  let paymentMethods: string[] = ['Cash']
  try {
    paymentMethods = JSON.parse(shop.PaymentMethodsJSON)
  } catch {}

  let hygieneBadges: string[] = []
  try {
    if (shopTranslation?.HygieneBadgesJSON) {
      hygieneBadges = JSON.parse(shopTranslation.HygieneBadgesJSON)
    }
  } catch {}

  return c.json({
    data: {
      client: {
        ClientID: shop.ClientID,
        Slug: shop.Slug,
        DefaultLanguageCode: shop.DefaultLanguageCode,
        ActiveLanguageCode: activeLang,
        Direction: languages.find((l) => l.LanguageCode === activeLang)?.Direction ?? 'ltr',
        PlanType: shop.PlanType,
      },
      languages,
      branding: {
        BusinessName: shopTranslation?.BusinessName ?? shop.Slug,
        Tagline: shopTranslation?.Tagline ?? null,
        LocationShort: shopTranslation?.LocationShort ?? null,
        Address: shopTranslation?.Address ?? null,
        TimingDisplay: shopTranslation?.TimingDisplay ?? `${shop.OrderStartTime} - ${shop.OrderEndTime}`,
        FestivalName: shopTranslation?.FestivalName ?? null,
        HygieneBadges: hygieneBadges,
        CurrencyCode: shop.CurrencyCode,
        CurrencySymbol: shop.CurrencySymbol,
        Timezone: shop.Timezone,
        Monogram: shop.Monogram,
        LogoURL: shop.LogoURL,
        HeroImgURL: shop.HeroImgURL,
        AccentColor: shop.AccentColor,
        PaymentMethods: paymentMethods,
        MapsURL: shop.MapsURL,
        InstagramHandle: shop.InstagramHandle,
        InstagramURL: shop.InstagramURL,
        WhatsAppNumber: shop.WhatsAppNumber,
        PhoneNumber: shop.PhoneNumber,
        GoogleReviewURL: shop.GoogleReviewURL,
      },
      categories,
      items: enrichedItems,
    },
  })
})

// ── GET /api/public/:slug/status (Uncached live open-window, discounts, stock) ─
publicApi.get('/:slug/status', async (c) => {
  const slug = c.req.param('slug')
  const shop = await fetchClientBySlug(c.env.DB, slug)

  if (!shop || shop.IsActive !== 1) {
    return c.json({ error: 'Shop not found or currently inactive' }, 404)
  }

  const windowEval = evaluateOrderWindow({
    clientIsActive: shop.IsActive,
    planType: shop.PlanType,
    expiresAt: shop.ExpiresAt,
    isOrdersPaused: shop.IsOrdersPaused,
    orderStartTime: shop.OrderStartTime,
    orderEndTime: shop.OrderEndTime,
    openDaysJson: shop.OpenDaysJSON,
    timezone: shop.Timezone,
  })

  const cookieName = `qr_repeat_${shop.ClientID}`
  const repeatVisitCount = await readRepeatVisitCount(
    getCookie(c, cookieName),
    shop.ClientID,
    c.env.JWT_SECRET || 'dev-secret-change-in-production'
  )

  const festStartOk = !shop.FestivalStartDate || windowEval.localClock.date >= shop.FestivalStartDate
  const festEndOk = !shop.FestivalEndDate || windowEval.localClock.date <= shop.FestivalEndDate
  const isFestivalLive = shop.FestivalActive === 1 && festStartOk && festEndOk

  const { availabilityByItem, availabilityByVariant } = await computeAvailability(c.env.DB, shop.ClientID)

  return c.json({
    data: {
      isOrderOpen: windowEval.isOpen,
      reason: windowEval.reason,
      isOrdersPaused: shop.IsOrdersPaused === 1,
      orderStartTime: shop.OrderStartTime,
      orderEndTime: shop.OrderEndTime,
      localDate: windowEval.localClock.date,
      localTime: windowEval.localClock.time,
      repeatCustomer: {
        isRepeat: repeatVisitCount > 0,
        visitCount: repeatVisitCount,
        discountActive: shop.RepeatDiscountActive === 1,
        discountType: shop.RepeatDiscountType,
        discountValue: shop.RepeatDiscountValue,
        minOrder: shop.RepeatMinOrder,
      },
      festivalOffer: {
        active: isFestivalLive,
        discountType: shop.FestivalDiscountType,
        discountValue: shop.FestivalDiscountValue,
        startDate: shop.FestivalStartDate,
        endDate: shop.FestivalEndDate,
      },
      availabilityByItem,
      availabilityByVariant,
    },
  })
})

// ── POST /api/public/:slug/orders (Atomic zero-PII order submission) ─────────
publicApi.post('/:slug/orders', async (c) => {
  const slug = c.req.param('slug')
  const shop = await fetchClientBySlug(c.env.DB, slug)

  if (!shop || shop.IsActive !== 1) {
    return c.json({ error: 'Shop not found or currently inactive' }, 404)
  }

  const windowEval = evaluateOrderWindow({
    clientIsActive: shop.IsActive,
    planType: shop.PlanType,
    expiresAt: shop.ExpiresAt,
    isOrdersPaused: shop.IsOrdersPaused,
    orderStartTime: shop.OrderStartTime,
    orderEndTime: shop.OrderEndTime,
    openDaysJson: shop.OpenDaysJSON,
    timezone: shop.Timezone,
  })

  if (!windowEval.isOpen) {
    return c.json(
      {
        error:
          windowEval.reason === 'paused'
            ? 'Orders are temporarily paused by the kitchen. Menu is view-only right now.'
            : windowEval.reason === 'free_plan'
              ? 'This digital menu is in view-only mode.'
              : `Ordering is currently closed. Open hours: ${shop.OrderStartTime} – ${shop.OrderEndTime}`,
        reason: windowEval.reason,
      },
      403
    )
  }

  const body = await c.req.json().catch(() => null)
  const parsed = orderSubmitSchema.safeParse(body)
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid order payload' }, 400)
  }

  const payload = parsed.data
  const lang = payload.languageCode || shop.DefaultLanguageCode

  // Verify language exists in LOC_Language
  const langRow = await c.env.DB.prepare(
    `SELECT LanguageCode FROM LOC_Language WHERE LanguageCode = ? AND IsActive = 1`
  )
    .bind(lang)
    .first()
  const safeLang = langRow ? lang : shop.DefaultLanguageCode

  // Fetch authoritative prices & names from DB (never trust client price)
  const { results: dbItems } = await c.env.DB.prepare(
    `SELECT i.ItemID, i.Price, i.IsAvailable, i.IsActive,
            COALESCE(tReq.Name, tDef.Name, 'Item') AS ItemName
     FROM MNU_Item i
     LEFT JOIN MNU_ItemTranslation tReq ON tReq.ItemID = i.ItemID AND tReq.LanguageCode = ?
     LEFT JOIN MNU_ItemTranslation tDef ON tDef.ItemID = i.ItemID AND tDef.LanguageCode = ?
     WHERE i.ClientID = ? AND i.IsActive = 1`
  )
    .bind(safeLang, shop.DefaultLanguageCode, shop.ClientID)
    .all<{ ItemID: number; Price: number; IsAvailable: number; ItemName: string }>()

  const { results: dbVariants } = await c.env.DB.prepare(
    `SELECT v.VariantID, v.ItemID, v.Price, v.IsActive,
            COALESCE(tReq.Label, tDef.Label, 'Variant') AS VariantLabel
     FROM MNU_ItemVariant v
     LEFT JOIN MNU_ItemVariantTranslation tReq ON tReq.VariantID = v.VariantID AND tReq.LanguageCode = ?
     LEFT JOIN MNU_ItemVariantTranslation tDef ON tDef.VariantID = v.VariantID AND tDef.LanguageCode = ?
     WHERE v.ClientID = ? AND v.IsActive = 1`
  )
    .bind(safeLang, shop.DefaultLanguageCode, shop.ClientID)
    .all<{ VariantID: number; ItemID: number; Price: number; VariantLabel: string }>()

  const itemMap = new Map(dbItems.map((i) => [i.ItemID, i]))
  const variantMap = new Map(dbVariants.map((v) => [v.VariantID, v]))

  const { availabilityByItem, availabilityByVariant } = await computeAvailability(c.env.DB, shop.ClientID)

  let subtotal = 0
  const itemNotes: string[] = []
  const orderLines: Array<{
    itemId: number
    variantId: number | null
    itemName: string
    variantLabel: string | null
    quantity: number
    unitPrice: number
    lineTotal: number
  }> = []

  // Track requested servings per item/variant for stock check
  const requestedByItem = new Map<number, number>()
  const requestedByVariant = new Map<number, number>()

  for (const line of payload.items) {
    const dbItem = itemMap.get(line.itemId)
    if (!dbItem || dbItem.IsAvailable !== 1) {
      return c.json({ error: 'One or more selected dishes are unavailable or sold out' }, 400)
    }

    let unitPrice = dbItem.Price
    let variantLabel: string | null = null
    const variantId = line.variantId ?? null

    if (variantId !== null) {
      const dbVar = variantMap.get(variantId)
      if (!dbVar || dbVar.ItemID !== dbItem.ItemID) {
        return c.json({ error: `Invalid portion variant for ${dbItem.ItemName}` }, 400)
      }
      const varAvail = availabilityByVariant[variantId]
      if (varAvail && !varAvail.isAvailable) {
        return c.json({ error: `${dbItem.ItemName} (${dbVar.VariantLabel}) is sold out` }, 409)
      }
      const nextVarQty = (requestedByVariant.get(variantId) ?? 0) + line.quantity
      requestedByVariant.set(variantId, nextVarQty)
      if (varAvail?.servingsLeft !== null && varAvail?.servingsLeft !== undefined && nextVarQty > varAvail.servingsLeft) {
        return c.json(
          { error: `Only ${varAvail.servingsLeft} left for ${dbItem.ItemName} (${dbVar.VariantLabel})` },
          409
        )
      }
      unitPrice = dbVar.Price
      variantLabel = dbVar.VariantLabel
    } else {
      const itemAvail = availabilityByItem[dbItem.ItemID]
      if (itemAvail && !itemAvail.isAvailable) {
        return c.json({ error: `${dbItem.ItemName} is sold out` }, 409)
      }
      const nextItemQty = (requestedByItem.get(dbItem.ItemID) ?? 0) + line.quantity
      requestedByItem.set(dbItem.ItemID, nextItemQty)
      if (itemAvail?.servingsLeft !== null && itemAvail?.servingsLeft !== undefined && nextItemQty > itemAvail.servingsLeft) {
        return c.json(
          { error: `Only ${itemAvail.servingsLeft} serving(s) left for ${dbItem.ItemName}` },
          409
        )
      }
    }

    const lineTotal = Math.round(unitPrice * line.quantity * 100) / 100
    subtotal += lineTotal

    if (line.itemNote && line.itemNote.trim().length > 0) {
      itemNotes.push(`${dbItem.ItemName}: ${line.itemNote.trim()}`)
    }

    orderLines.push({
      itemId: dbItem.ItemID,
      variantId,
      itemName: dbItem.ItemName,
      variantLabel,
      quantity: line.quantity,
      unitPrice,
      lineTotal,
    })
  }

  subtotal = Math.round(subtotal * 100) / 100

  const cookieSecret = c.env.JWT_SECRET || 'dev-secret-change-in-production'
  const cookieName = `qr_repeat_${shop.ClientID}`
  const repeatVisitCount = await readRepeatVisitCount(getCookie(c, cookieName), shop.ClientID, cookieSecret)

  const { discountSource, discountAmount, isRepeatCustomer } = evaluateBestDiscount(
    shop,
    windowEval.localClock.date,
    subtotal,
    repeatVisitCount
  )
  const totalAmount = Math.max(0, Math.round((subtotal - discountAmount) * 100) / 100)
  const paymentMode = mapPaymentMode(payload.paymentMode)

  const combinedParts = [
    payload.tableOrNote?.trim() || '',
    ...itemNotes,
  ].filter(Boolean)
  const combinedNote = combinedParts.length > 0 ? combinedParts.join(' | ').slice(0, 300) : null

  // Generate sequential daily OrderNumber (ORD-001, ORD-002...) with retry safety
  const orderDate = windowEval.localClock.date
  let orderId: number | null = null
  let orderNumber = 'ORD-001'

  for (let attempt = 0; attempt < 3; attempt++) {
    const maxRow = await c.env.DB.prepare(
      `SELECT COALESCE(MAX(CAST(SUBSTR(OrderNumber, 5) AS INTEGER)), 0) AS maxNo
       FROM ORD_Order
       WHERE ClientID = ? AND OrderDate = ? AND OrderNumber LIKE 'ORD-%'`
    )
      .bind(shop.ClientID, orderDate)
      .first<{ maxNo: number }>()

    const nextNo = (maxRow?.maxNo ?? 0) + 1 + attempt
    orderNumber = `ORD-${String(nextNo).padStart(3, '0')}`

    try {
      const insertOrder = await c.env.DB.prepare(
        `INSERT INTO ORD_Order (
           ClientID, OrderDate, OrderNumber, OrderStatus, PaymentMode,
           Subtotal, DiscountSource, DiscountAmount, TotalAmount,
           IsRepeatCustomer, StockDeducted, LanguageCode, TableOrNote
         ) VALUES (?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, 0, ?, ?)`
      )
        .bind(
          shop.ClientID,
          orderDate,
          orderNumber,
          paymentMode,
          subtotal,
          discountSource,
          discountAmount,
          totalAmount,
          isRepeatCustomer,
          safeLang,
          combinedNote
        )
        .run()

      orderId = Number(insertOrder.meta.last_row_id)
      break
    } catch (err) {
      if (attempt === 2) throw err
    }
  }

  if (!orderId) {
    return c.json({ error: 'Failed to place order. Please retry.' }, 500)
  }

  const itemStmts = orderLines.map((line) =>
    c.env.DB.prepare(
      `INSERT INTO ORD_OrderItem (
         ClientID, OrderID, ItemID, VariantID, ItemName, VariantLabel, Quantity, UnitPrice, LineTotal
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      shop.ClientID,
      orderId,
      line.itemId,
      line.variantId,
      line.itemName,
      line.variantLabel,
      line.quantity,
      line.unitPrice,
      line.lineTotal
    )
  )
  await c.env.DB.batch(itemStmts)

  // Increment signed HttpOnly repeat-customer cookie for this shop (Zero PII)
  const nextVisitCount = repeatVisitCount + 1
  const signedCookie = await signCookieValue(
    JSON.stringify({ clientId: shop.ClientID, count: nextVisitCount }),
    cookieSecret
  )
  setCookie(c, cookieName, signedCookie, {
    httpOnly: true,
    sameSite: 'Lax',
    secure: c.env.APP_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 180, // 180 days
  })

  return c.json(
    {
      data: {
        OrderID: orderId,
        OrderNumber: orderNumber,
        OrderDate: orderDate,
        OrderStatus: 'pending',
        PaymentMode: paymentMode,
        Subtotal: subtotal,
        DiscountSource: discountSource,
        DiscountAmount: discountAmount,
        TotalAmount: totalAmount,
        IsRepeatCustomer: isRepeatCustomer,
        TableOrNote: combinedNote,
        Items: orderLines,
      },
      message: `Order ${orderNumber} placed successfully!`,
    },
    201
  )
})

// ── GET /api/public/:slug/orders/:orderNumber (Live Order Tracker for C3) ────
publicApi.get('/:slug/orders/:orderNumber', async (c) => {
  const slug = c.req.param('slug')
  const orderNumber = c.req.param('orderNumber')
  const orderDateParam = c.req.query('date')

  const shop = await fetchClientBySlug(c.env.DB, slug)
  if (!shop || shop.IsActive !== 1) {
    return c.json({ error: 'Shop not found' }, 404)
  }

  const clock = evaluateOrderWindow({
    clientIsActive: shop.IsActive,
    planType: shop.PlanType,
    expiresAt: shop.ExpiresAt,
    isOrdersPaused: shop.IsOrdersPaused,
    orderStartTime: shop.OrderStartTime,
    orderEndTime: shop.OrderEndTime,
    openDaysJson: shop.OpenDaysJSON,
    timezone: shop.Timezone,
  }).localClock

  const targetDate = orderDateParam || clock.date

  const order = await c.env.DB.prepare(
    `SELECT OrderID, OrderDate, OrderNumber, OrderStatus, PaymentMode,
            Subtotal, DiscountSource, DiscountAmount, TotalAmount,
            IsRepeatCustomer, LanguageCode, TableOrNote, CompletedAt, Created
     FROM ORD_Order
     WHERE ClientID = ? AND OrderDate = ? AND UPPER(OrderNumber) = UPPER(?)`
  )
    .bind(shop.ClientID, targetDate, orderNumber)
    .first()

  if (!order) {
    return c.json({ error: 'Order not found for today' }, 404)
  }

  const { results: items } = await c.env.DB.prepare(
    `SELECT OrderItemID, ItemID, VariantID, ItemName, VariantLabel, Quantity, UnitPrice, LineTotal
     FROM ORD_OrderItem
     WHERE ClientID = ? AND OrderID = ?`
  )
    .bind(shop.ClientID, (order as { OrderID: number }).OrderID)
    .all()

  return c.json({
    data: {
      ...order,
      Items: items,
      CurrencySymbol: shop.CurrencySymbol,
      GoogleReviewURL: shop.GoogleReviewURL,
      InstagramURL: shop.InstagramURL,
      InstagramHandle: shop.InstagramHandle,
      WhatsAppNumber: shop.WhatsAppNumber,
    },
  })
})

export default publicApi
