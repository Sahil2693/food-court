import { Hono } from 'hono'
import { z } from 'zod'
import type { AppBindings } from '../../types'
import { requireClientUser, requirePermission } from '../../middleware/auth'
import { normalizeText, toDbFlag } from '../../lib/shop-context'

const settings = new Hono<AppBindings>()

settings.use('*', requireClientUser)

const settingsUpdateSchema = z.object({
  DefaultLanguageCode: z.string().trim().min(2).max(10),
  EnabledLanguages: z.array(z.string().trim().min(2).max(10)).min(1),
  CurrencyCode: z.string().trim().min(2).max(10),
  CurrencySymbol: z.string().trim().min(1).max(10),
  Timezone: z.string().trim().min(2).max(60),
  Monogram: z.string().trim().min(1).max(6),
  LogoURL: z.string().trim().max(500).optional().nullable(),
  HeroImgURL: z.string().trim().max(500).optional().nullable(),
  AccentColor: z.string().trim().regex(/^#[0-9A-Fa-f]{6}$/, 'AccentColor must be hex (#RRGGBB)'),
  PaymentMethods: z.array(z.string().trim().min(1)).min(1),
  MapsURL: z.string().trim().max(500).optional().nullable(),
  InstagramHandle: z.string().trim().max(100).optional().nullable(),
  InstagramURL: z.string().trim().max(500).optional().nullable(),
  WhatsAppNumber: z.string().trim().max(30).optional().nullable(),
  PhoneNumber: z.string().trim().max(30).optional().nullable(),
  GoogleReviewURL: z.string().trim().max(500).optional().nullable(),
  OrderStartTime: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM format'),
  OrderEndTime: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM format'),
  OpenDays: z.array(z.number().int().min(0).max(6)),
  IsOrdersPaused: z.union([z.literal(0), z.literal(1), z.boolean()]),
  RepeatDiscountActive: z.union([z.literal(0), z.literal(1), z.boolean()]),
  RepeatDiscountType: z.enum(['percent', 'flat']),
  RepeatDiscountValue: z.number().min(0),
  RepeatMinOrder: z.number().min(0),
  FestivalActive: z.union([z.literal(0), z.literal(1), z.boolean()]),
  FestivalDiscountType: z.enum(['percent', 'flat']),
  FestivalDiscountValue: z.number().min(0),
  FestivalStartDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal('')),
  FestivalEndDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal('')),
  Translations: z.record(
    z.string(),
    z.object({
      BusinessName: z.string().trim().min(1),
      Tagline: z.string().trim().optional().nullable(),
      LocationShort: z.string().trim().optional().nullable(),
      Address: z.string().trim().optional().nullable(),
      TimingDisplay: z.string().trim().optional().nullable(),
      FestivalName: z.string().trim().optional().nullable(),
      HygieneBadges: z.array(z.string().trim()).optional().default([]),
    })
  ),
})

// ── GET /api/owner/settings ──────────────────────────────────────────────────
settings.get('/', requirePermission('Shop_Settings', 'SelectPage'), async (c) => {
  const clientId = c.get('authUser')!.clientId!

  const client = await c.env.DB.prepare(
    `SELECT cl.ClientID, cl.Slug, cl.DefaultLanguageCode, cl.PlanType, cl.ExpiresAt,
            st.*
     FROM SHP_Client cl
     JOIN SHP_Settings st ON st.ClientID = cl.ClientID
     WHERE cl.ClientID = ?`
  )
    .bind(clientId)
    .first<Record<string, unknown>>()

  if (!client) return c.json({ error: 'Shop settings not found' }, 404)

  const { results: allLanguages } = await c.env.DB.prepare(
    `SELECT LanguageCode, Name, NativeName, Direction FROM LOC_Language WHERE IsActive = 1 ORDER BY LanguageCode ASC`
  ).all()

  const { results: enabledLangs } = await c.env.DB.prepare(
    `SELECT LanguageCode, SortOrder FROM SHP_ClientLanguage WHERE ClientID = ? AND IsActive = 1 ORDER BY SortOrder ASC`
  )
    .bind(clientId)
    .all<{ LanguageCode: string }>()

  const { results: translations } = await c.env.DB.prepare(
    `SELECT * FROM SHP_ClientTranslation WHERE ClientID = ?`
  )
    .bind(clientId)
    .all<{
      LanguageCode: string
      BusinessName: string
      Tagline: string | null
      LocationShort: string | null
      Address: string | null
      TimingDisplay: string | null
      FestivalName: string | null
      HygieneBadgesJSON: string | null
    }>()

  const trMap: Record<string, unknown> = {}
  for (const t of translations) {
    let badges: string[] = []
    try {
      if (t.HygieneBadgesJSON) badges = JSON.parse(t.HygieneBadgesJSON)
    } catch {}
    trMap[t.LanguageCode] = {
      BusinessName: t.BusinessName,
      Tagline: t.Tagline ?? '',
      LocationShort: t.LocationShort ?? '',
      Address: t.Address ?? '',
      TimingDisplay: t.TimingDisplay ?? '',
      FestivalName: t.FestivalName ?? '',
      HygieneBadges: badges,
    }
  }

  let paymentMethods: string[] = []
  let openDays: number[] = []
  try {
    paymentMethods = JSON.parse(String(client.PaymentMethodsJSON || '[]'))
  } catch {}
  try {
    openDays = JSON.parse(String(client.OpenDaysJSON || '[]'))
  } catch {}

  return c.json({
    data: {
      ...client,
      PaymentMethods: paymentMethods,
      OpenDays: openDays,
      EnabledLanguages: enabledLangs.map((l) => l.LanguageCode),
      AllLanguages: allLanguages,
      Translations: trMap,
    },
  })
})

// ── PUT /api/owner/settings ──────────────────────────────────────────────────
settings.put('/', requirePermission('Shop_Settings', 'Update'), async (c) => {
  const auth = c.get('authUser')!
  const clientId = auth.clientId!
  const body = await c.req.json().catch(() => null)
  const parsed = settingsUpdateSchema.safeParse(body)
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid settings payload' }, 400)
  }

  const d = parsed.data

  if (d.RepeatDiscountType === 'percent' && d.RepeatDiscountValue > 100) {
    return c.json({ error: 'Repeat discount percent cannot exceed 100%' }, 400)
  }
  if (d.FestivalDiscountType === 'percent' && d.FestivalDiscountValue > 100) {
    return c.json({ error: 'Festival discount percent cannot exceed 100%' }, 400)
  }
  const fStart = normalizeText(d.FestivalStartDate)
  const fEnd = normalizeText(d.FestivalEndDate)
  if (fStart && fEnd && fStart > fEnd) {
    return c.json({ error: 'Festival start date cannot be after end date' }, 400)
  }

  const stmts: D1PreparedStatement[] = [
    c.env.DB.prepare(
      `UPDATE SHP_Client
       SET DefaultLanguageCode = ?, Modified = datetime('now'), ModifiedByUserID = ?
       WHERE ClientID = ?`
    ).bind(d.DefaultLanguageCode, auth.userId, clientId),

    c.env.DB.prepare(
      `UPDATE SHP_Settings
       SET CurrencyCode = ?, CurrencySymbol = ?, Timezone = ?, Monogram = ?,
           LogoURL = ?, HeroImgURL = ?, AccentColor = ?, PaymentMethodsJSON = ?,
           MapsURL = ?, InstagramHandle = ?, InstagramURL = ?, WhatsAppNumber = ?,
           PhoneNumber = ?, GoogleReviewURL = ?,
           OrderStartTime = ?, OrderEndTime = ?, OpenDaysJSON = ?, IsOrdersPaused = ?,
           RepeatDiscountActive = ?, RepeatDiscountType = ?, RepeatDiscountValue = ?, RepeatMinOrder = ?,
           FestivalActive = ?, FestivalDiscountType = ?, FestivalDiscountValue = ?,
           FestivalStartDate = ?, FestivalEndDate = ?,
           Modified = datetime('now'), ModifiedByUserID = ?
       WHERE ClientID = ?`
    ).bind(
      d.CurrencyCode,
      d.CurrencySymbol,
      d.Timezone,
      d.Monogram,
      normalizeText(d.LogoURL),
      normalizeText(d.HeroImgURL),
      d.AccentColor,
      JSON.stringify(d.PaymentMethods),
      normalizeText(d.MapsURL),
      normalizeText(d.InstagramHandle),
      normalizeText(d.InstagramURL),
      normalizeText(d.WhatsAppNumber),
      normalizeText(d.PhoneNumber),
      normalizeText(d.GoogleReviewURL),
      d.OrderStartTime,
      d.OrderEndTime,
      JSON.stringify(d.OpenDays),
      toDbFlag(d.IsOrdersPaused, 0),
      toDbFlag(d.RepeatDiscountActive, 0),
      d.RepeatDiscountType,
      d.RepeatDiscountValue,
      d.RepeatMinOrder,
      toDbFlag(d.FestivalActive, 0),
      d.FestivalDiscountType,
      d.FestivalDiscountValue,
      fStart,
      fEnd,
      auth.userId,
      clientId
    ),

    c.env.DB.prepare(`UPDATE SHP_ClientLanguage SET IsActive = 0 WHERE ClientID = ?`).bind(clientId),
  ]

  d.EnabledLanguages.forEach((langCode, idx) => {
    stmts.push(
      c.env.DB.prepare(
        `INSERT INTO SHP_ClientLanguage (ClientID, LanguageCode, SortOrder, IsActive, CreatedByUserID)
         VALUES (?, ?, ?, 1, ?)
         ON CONFLICT(ClientID, LanguageCode) DO UPDATE SET
           SortOrder = excluded.SortOrder, IsActive = 1, Modified = datetime('now'), ModifiedByUserID = excluded.CreatedByUserID`
      ).bind(clientId, langCode, idx + 1, auth.userId)
    )
  })

  for (const [langCode, tr] of Object.entries(d.Translations)) {
    stmts.push(
      c.env.DB.prepare(
        `INSERT INTO SHP_ClientTranslation (
           ClientID, LanguageCode, BusinessName, Tagline, LocationShort, Address,
           TimingDisplay, FestivalName, HygieneBadgesJSON, CreatedByUserID
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(ClientID, LanguageCode) DO UPDATE SET
           BusinessName = excluded.BusinessName,
           Tagline = excluded.Tagline,
           LocationShort = excluded.LocationShort,
           Address = excluded.Address,
           TimingDisplay = excluded.TimingDisplay,
           FestivalName = excluded.FestivalName,
           HygieneBadgesJSON = excluded.HygieneBadgesJSON,
           Modified = datetime('now'),
           ModifiedByUserID = excluded.CreatedByUserID`
      ).bind(
        clientId,
        langCode,
        tr.BusinessName,
        normalizeText(tr.Tagline),
        normalizeText(tr.LocationShort),
        normalizeText(tr.Address),
        normalizeText(tr.TimingDisplay),
        normalizeText(tr.FestivalName),
        JSON.stringify(tr.HygieneBadges ?? []),
        auth.userId
      )
    )
  }

  await c.env.DB.batch(stmts)
  return c.json({ message: 'Shop settings saved successfully' })
})

export default settings
