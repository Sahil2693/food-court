import { Hono } from 'hono'
import { z } from 'zod'
import type { AppBindings } from '../../types'
import { toDbFlag } from '../../lib/shop-context'

const languages = new Hono<AppBindings>()

const createLanguageSchema = z.object({
  LanguageCode: z
    .string()
    .trim()
    .toLowerCase()
    .min(2)
    .max(10)
    .regex(/^[a-z-]+$/, 'Use lowercase ISO language code (e.g. en, gu, hi, ar)'),
  Name: z.string().trim().min(2).max(60),
  NativeName: z.string().trim().min(1).max(80),
  Direction: z.enum(['ltr', 'rtl']).default('ltr'),
  IsActive: z.union([z.literal(0), z.literal(1), z.boolean()]).optional().default(1),
})

const updateLanguageSchema = createLanguageSchema.omit({ LanguageCode: true })

// ── GET /api/super-admin/languages/combo ─────────────────────────────────────
languages.get('/combo', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT LanguageCode, Name, NativeName, Direction
     FROM LOC_Language
     WHERE IsActive = 1
     ORDER BY LanguageCode ASC`
  ).all()
  return c.json({ data: results })
})

// ── GET /api/super-admin/languages ───────────────────────────────────────────
languages.get('/', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT l.*,
            (SELECT COUNT(*) FROM SHP_ClientLanguage cl WHERE cl.LanguageCode = l.LanguageCode) AS ClientUses
     FROM LOC_Language l
     ORDER BY l.LanguageCode ASC`
  ).all()
  return c.json({ data: results })
})

// ── POST /api/super-admin/languages ──────────────────────────────────────────
languages.post('/', async (c) => {
  const actorId = c.get('userId') ?? 1
  const body = await c.req.json().catch(() => null)
  const parsed = createLanguageSchema.safeParse(body)
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid language' }, 400)

  const d = parsed.data
  const dup = await c.env.DB.prepare(`SELECT LanguageCode FROM LOC_Language WHERE LOWER(LanguageCode) = LOWER(?)`)
    .bind(d.LanguageCode)
    .first()
  if (dup) return c.json({ error: `Language "${d.LanguageCode}" already exists` }, 409)

  await c.env.DB.prepare(
    `INSERT INTO LOC_Language (LanguageCode, Name, NativeName, Direction, IsActive, CreatedByUserID)
     VALUES (?, ?, ?, ?, ?, ?)`
  )
    .bind(d.LanguageCode, d.Name, d.NativeName, d.Direction, toDbFlag(d.IsActive, 1), actorId)
    .run()

  return c.json({ data: { LanguageCode: d.LanguageCode }, message: 'Language added' }, 201)
})

// ── PUT /api/super-admin/languages/:code ─────────────────────────────────────
languages.put('/:code', async (c) => {
  const actorId = c.get('userId') ?? 1
  const code = c.req.param('code').trim().toLowerCase()
  const body = await c.req.json().catch(() => null)
  const parsed = updateLanguageSchema.safeParse(body)
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid language' }, 400)

  const d = parsed.data
  const res = await c.env.DB.prepare(
    `UPDATE LOC_Language
     SET Name = ?, NativeName = ?, Direction = ?, IsActive = ?,
         Modified = datetime('now'), ModifiedByUserID = ?
     WHERE LanguageCode = ?`
  )
    .bind(d.Name, d.NativeName, d.Direction, toDbFlag(d.IsActive, 1), actorId, code)
    .run()

  if ((res.meta.changes ?? 0) === 0) return c.json({ error: 'Language not found' }, 404)
  return c.json({ message: 'Language updated' })
})

// ── PATCH /api/super-admin/languages/:code/status ────────────────────────────
languages.patch('/:code/status', async (c) => {
  const actorId = c.get('userId') ?? 1
  const code = c.req.param('code').trim().toLowerCase()
  if (code === 'en') return c.json({ error: 'Base English (en) language cannot be deactivated' }, 409)

  const body = await c.req.json().catch(() => null)
  const parsed = z.object({ IsActive: z.union([z.literal(0), z.literal(1), z.boolean()]) }).safeParse(body)
  if (!parsed.success) return c.json({ error: 'IsActive flag required' }, 400)

  const flag = toDbFlag(parsed.data.IsActive, 1)
  await c.env.DB.prepare(
    `UPDATE LOC_Language SET IsActive = ?, Modified = datetime('now'), ModifiedByUserID = ? WHERE LanguageCode = ?`
  )
    .bind(flag, actorId, code)
    .run()

  return c.json({ message: flag === 1 ? 'Language activated' : 'Language deactivated' })
})

// ── DELETE /api/super-admin/languages/:code ──────────────────────────────────
languages.delete('/:code', async (c) => {
  const code = c.req.param('code').trim().toLowerCase()
  if (code === 'en') return c.json({ error: 'Base English (en) language cannot be deleted' }, 409)

  const ref = await c.env.DB.prepare(
    `SELECT
       (SELECT COUNT(*) FROM SHP_ClientLanguage WHERE LanguageCode = ?) +
       (SELECT COUNT(*) FROM SEC_User WHERE PreferredLanguageCode = ?) AS Refs`
  )
    .bind(code, code)
    .first<{ Refs: number }>()

  if ((ref?.Refs ?? 0) > 0) {
    return c.json(
      { error: 'Language is in use by shops or users. Deactivate it instead.', canDeactivate: true },
      409
    )
  }

  await c.env.DB.prepare(`DELETE FROM LOC_Language WHERE LanguageCode = ?`).bind(code).run()
  return c.json({ message: 'Language deleted' })
})

export default languages
