import { Hono } from 'hono'
import { z } from 'zod'
import type { AppBindings } from '../../types'
import { generateSafeCode, hashSecret } from '../../lib/crypto'
import { normalizeText, parsePositiveId, toDbFlag } from '../../lib/shop-context'

const clients = new Hono<AppBindings>()

const onboardSchema = z.object({
  Preset: z.enum(['SoloStall', 'Cafe', 'Hotel']).default('SoloStall'),
  Slug: z
    .string()
    .trim()
    .min(2)
    .max(60)
    .regex(/^[a-z0-9-]+$/, 'Slug must contain lowercase letters, numbers, and hyphens only'),
  BusinessName: z.string().trim().min(2).max(120),
  Tagline: z.string().trim().max(200).optional().nullable(),
  DefaultLanguageCode: z.string().trim().min(2).max(10).default('en'),
  EnabledLanguages: z.array(z.string().trim().min(2).max(10)).min(1).default(['en']),
  PlanType: z.enum(['free', 'pro', 'enterprise']).default('pro'),
  ExpiresAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal('')),
  CurrencyCode: z.string().trim().default('INR'),
  CurrencySymbol: z.string().trim().default('₹'),
  Timezone: z.string().trim().default('Asia/Kolkata'),
  Monogram: z.string().trim().min(1).max(4),
  AccentColor: z.string().trim().regex(/^#[0-9A-Fa-f]{6}$/).default('#D97706'),
  WhatsAppNumber: z.string().trim().max(30).optional().nullable(),
  OrderStartTime: z.string().regex(/^\d{2}:\d{2}$/).default('09:00'),
  OrderEndTime: z.string().regex(/^\d{2}:\d{2}$/).default('23:00'),
  OwnerUsername: z.string().trim().min(3).max(80),
  OwnerFullName: z.string().trim().min(2).max(100),
  OwnerPassword: z.string().min(8).max(128),
})

const PRESET_DEFAULTS = {
  SoloStall: {
    PaymentMethods: ['UPI', 'Cash'],
    OpenDays: [0, 1, 2, 3, 4, 5, 6],
    HygieneBadges: ['Freshly Made', '100% Pure Veg'],
  },
  Cafe: {
    PaymentMethods: ['UPI', 'GPay', 'Card', 'Cash'],
    OpenDays: [0, 1, 2, 3, 4, 5, 6],
    HygieneBadges: ['Freshly Brewed', 'Sanitized Kitchen'],
  },
  Hotel: {
    PaymentMethods: ['UPI', 'Card', 'Cash', 'Room Charge'],
    OpenDays: [0, 1, 2, 3, 4, 5, 6],
    HygieneBadges: ['FSSAI Certified', 'Room & Table Service'],
  },
}

// ── GET /api/super-admin/clients/combo ───────────────────────────────────────
clients.get('/combo', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT cl.ClientID, cl.Slug,
            COALESCE(tr.BusinessName, cl.Slug) AS BusinessName
     FROM SHP_Client cl
     LEFT JOIN SHP_ClientTranslation tr ON tr.ClientID = cl.ClientID AND tr.LanguageCode = cl.DefaultLanguageCode
     WHERE cl.IsActive = 1
     ORDER BY cl.ClientID ASC`
  ).all()
  return c.json({ data: results })
})

// ── GET /api/super-admin/clients ─────────────────────────────────────────────
clients.get('/', async (c) => {
  const search = (c.req.query('search') || '').trim()
  const plan = (c.req.query('plan') || 'all').trim()
  const isActive = c.req.query('isActive') ?? 'all'

  const conditions: string[] = []
  const params: unknown[] = []

  if (search) {
    conditions.push(`(cl.Slug LIKE ? OR COALESCE(tr.BusinessName, '') LIKE ?)`)
    params.push(`%${search}%`, `%${search}%`)
  }
  if (['free', 'pro', 'enterprise'].includes(plan)) {
    conditions.push(`cl.PlanType = ?`)
    params.push(plan)
  }
  if (isActive === '1' || isActive === '0') {
    conditions.push(`cl.IsActive = ?`)
    params.push(Number(isActive))
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''

  const { results } = await c.env.DB.prepare(
    `SELECT cl.*,
            COALESCE(tr.BusinessName, cl.Slug) AS BusinessName,
            tr.Tagline,
            tr.LocationShort,
            st.CurrencySymbol, st.AccentColor, st.Monogram, st.WhatsAppNumber, st.IsOrdersPaused,
            (SELECT COUNT(*) FROM SEC_User u WHERE u.ClientID = cl.ClientID) AS UserCount,
            (SELECT COUNT(*) FROM MNU_Item i WHERE i.ClientID = cl.ClientID AND i.IsActive = 1) AS ItemCount,
            (SELECT COUNT(*) FROM ORD_Order o WHERE o.ClientID = cl.ClientID) AS TotalOrders
     FROM SHP_Client cl
     LEFT JOIN SHP_Settings st ON st.ClientID = cl.ClientID
     LEFT JOIN SHP_ClientTranslation tr ON tr.ClientID = cl.ClientID AND tr.LanguageCode = cl.DefaultLanguageCode
     ${where}
     ORDER BY cl.ClientID DESC`
  )
    .bind(...params)
    .all()

  return c.json({ data: results })
})

// ── POST /api/super-admin/clients/onboard (Creates Client + Settings + Owner) ─
clients.post('/onboard', async (c) => {
  const actorId = c.get('userId') ?? 1
  const body = await c.req.json().catch(() => null)
  const parsed = onboardSchema.safeParse(body)
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid onboarding payload' }, 400)
  }

  const d = parsed.data
  const dupSlug = await c.env.DB.prepare(`SELECT ClientID FROM SHP_Client WHERE LOWER(Slug) = LOWER(?)`)
    .bind(d.Slug)
    .first()
  if (dupSlug) return c.json({ error: `Slug "${d.Slug}" is already registered` }, 409)

  const dupUser = await c.env.DB.prepare(`SELECT UserID FROM SEC_User WHERE LOWER(Username) = LOWER(?)`)
    .bind(d.OwnerUsername)
    .first()
  if (dupUser) return c.json({ error: `Username "${d.OwnerUsername}" is already taken` }, 409)

  const ownerRole = await c.env.DB.prepare(
    `SELECT RoleID FROM SEC_Role WHERE LOWER(RoleName) = 'owner' AND IsActive = 1`
  ).first<{ RoleID: number }>()
  if (!ownerRole) return c.env.DB.prepare(`SELECT 1`) && c.json({ error: 'Owner role missing in SEC_Role' }, 500)

  const presetCfg = PRESET_DEFAULTS[d.Preset]

  const clientRes = await c.env.DB.prepare(
    `INSERT INTO SHP_Client (Slug, DefaultLanguageCode, PlanType, IsActive, ExpiresAt, CreatedByUserID)
     VALUES (?, ?, ?, 1, ?, ?)`
  )
    .bind(d.Slug.toLowerCase(), d.DefaultLanguageCode, d.PlanType, normalizeText(d.ExpiresAt), actorId)
    .run()

  const clientId = Number(clientRes.meta.last_row_id)
  const pwHash = await hashSecret(d.OwnerPassword)
  const ownerRecovery = generateSafeCode(12)
  const ownerRecoveryHash = await hashSecret(ownerRecovery)

  const stmts: D1PreparedStatement[] = [
    c.env.DB.prepare(
      `INSERT INTO SHP_Settings (
         ClientID, CurrencyCode, CurrencySymbol, Timezone, Monogram, AccentColor,
         PaymentMethodsJSON, WhatsAppNumber,
         OrderStartTime, OrderEndTime, OpenDaysJSON, IsOrdersPaused, CreatedByUserID
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      clientId,
      d.CurrencyCode,
      d.CurrencySymbol,
      d.Timezone,
      d.Monogram.toUpperCase(),
      d.AccentColor,
      JSON.stringify(presetCfg.PaymentMethods),
      normalizeText(d.WhatsAppNumber),
      d.OrderStartTime,
      d.OrderEndTime,
      JSON.stringify(presetCfg.OpenDays),
      d.PlanType === 'free' ? 1 : 0,
      actorId
    ),

    c.env.DB.prepare(
      `INSERT INTO SHP_ClientTranslation (
         ClientID, LanguageCode, BusinessName, Tagline, TimingDisplay, HygieneBadgesJSON, CreatedByUserID
       ) VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      clientId,
      d.DefaultLanguageCode,
      d.BusinessName,
      normalizeText(d.Tagline),
      `${d.OrderStartTime} - ${d.OrderEndTime}`,
      JSON.stringify(presetCfg.HygieneBadges),
      actorId
    ),
  ]

  const langs = Array.from(new Set([d.DefaultLanguageCode, ...d.EnabledLanguages]))
  langs.forEach((lang, idx) => {
    stmts.push(
      c.env.DB.prepare(
        `INSERT INTO SHP_ClientLanguage (ClientID, LanguageCode, SortOrder, IsActive, CreatedByUserID)
         VALUES (?, ?, ?, 1, ?)`
      ).bind(clientId, lang, idx + 1, actorId)
    )
  })

  await c.env.DB.batch(stmts)

  const ownerRes = await c.env.DB.prepare(
    `INSERT INTO SEC_User (
       ClientID, Username, FullName, PreferredLanguageCode, PasswordHash, RecoveryCodeHash, IsActive, CreatedByUserID
     ) VALUES (?, ?, ?, ?, ?, ?, 1, ?)`
  )
    .bind(clientId, d.OwnerUsername, d.OwnerFullName, d.DefaultLanguageCode, pwHash, ownerRecoveryHash, actorId)
    .run()

  const ownerUserId = Number(ownerRes.meta.last_row_id)
  await c.env.DB.prepare(
    `INSERT INTO SEC_UserRole (UserID, RoleID, CreatedByUserID) VALUES (?, ?, ?)`
  )
    .bind(ownerUserId, ownerRole.RoleID, actorId)
    .run()

  return c.json(
    {
      data: {
        ClientID: clientId,
        Slug: d.Slug.toLowerCase(),
        OwnerUserID: ownerUserId,
        OwnerUsername: d.OwnerUsername,
        OwnerRecoveryCode: ownerRecovery,
        Preset: d.Preset,
      },
      message: `Shop "${d.BusinessName}" onboarded with ${d.Preset} preset!`,
    },
    201
  )
})

// ── PATCH /api/super-admin/clients/:id/status ────────────────────────────────
clients.patch('/:id/status', async (c) => {
  const actorId = c.get('userId') ?? 1
  const clientId = parsePositiveId(c.req.param('id'))
  if (!clientId) return c.json({ error: 'Invalid client ID' }, 400)

  const body = await c.req.json().catch(() => null)
  const parsed = z.object({ IsActive: z.union([z.literal(0), z.literal(1), z.boolean()]) }).safeParse(body)
  if (!parsed.success) return c.json({ error: 'IsActive flag required' }, 400)

  const flag = toDbFlag(parsed.data.IsActive, 1)
  await c.env.DB.prepare(
    `UPDATE SHP_Client SET IsActive = ?, Modified = datetime('now'), ModifiedByUserID = ? WHERE ClientID = ?`
  )
    .bind(flag, actorId, clientId)
    .run()

  return c.json({ message: flag === 1 ? 'Client activated' : 'Client paused' })
})

// ── PATCH /api/super-admin/clients/:id/plan ──────────────────────────────────
clients.patch('/:id/plan', async (c) => {
  const actorId = c.get('userId') ?? 1
  const clientId = parsePositiveId(c.req.param('id'))
  if (!clientId) return c.json({ error: 'Invalid client ID' }, 400)

  const body = await c.req.json().catch(() => null)
  const parsed = z
    .object({
      PlanType: z.enum(['free', 'pro', 'enterprise']),
      ExpiresAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal('')),
    })
    .safeParse(body)
  if (!parsed.success) return c.json({ error: 'Invalid plan payload' }, 400)

  await c.env.DB.prepare(
    `UPDATE SHP_Client SET PlanType = ?, ExpiresAt = ?, Modified = datetime('now'), ModifiedByUserID = ? WHERE ClientID = ?`
  )
    .bind(parsed.data.PlanType, normalizeText(parsed.data.ExpiresAt), actorId, clientId)
    .run()

  return c.json({ message: 'Client subscription updated' })
})

// ── POST /api/super-admin/clients/:id/reset-owner-token ──────────────────────
clients.post('/:id/reset-owner-token', async (c) => {
  const actorId = c.get('userId') ?? 1
  const clientId = parsePositiveId(c.req.param('id'))
  if (!clientId) return c.json({ error: 'Invalid client ID' }, 400)

  const owner = await c.env.DB.prepare(
    `SELECT u.UserID, u.Username, u.FullName
     FROM SEC_User u
     JOIN SEC_UserRole ur ON ur.UserID = u.UserID
     JOIN SEC_Role r ON r.RoleID = ur.RoleID AND LOWER(r.RoleName) = 'owner'
     WHERE u.ClientID = ?
     ORDER BY u.UserID ASC
     LIMIT 1`
  )
    .bind(clientId)
    .first<{ UserID: number; Username: string; FullName: string }>()

  if (!owner) return c.json({ error: 'No Owner account found for this client' }, 404)

  const secretPart = generateSafeCode(20)
  const tokenHash = await hashSecret(secretPart)
  const plainToken = `${owner.UserID}.${secretPart}`

  await c.env.DB.prepare(
    `UPDATE SEC_User
     SET ResetTokenHash = ?, ResetExpiresAt = datetime('now', '+24 hours'),
         Modified = datetime('now'), ModifiedByUserID = ?
     WHERE UserID = ?`
  )
    .bind(tokenHash, actorId, owner.UserID)
    .run()

  return c.json({
    data: {
      username: owner.Username,
      fullName: owner.FullName,
      resetToken: plainToken,
      resetPath: `/reset-password?token=${encodeURIComponent(plainToken)}`,
    },
    message: `WhatsApp reset link generated for ${owner.Username}`,
  })
})

export default clients
