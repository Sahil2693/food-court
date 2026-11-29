import { Hono } from 'hono'
import { z } from 'zod'
import type { AppBindings } from '../../types'

const modules = new Hono<AppBindings>()

const modulePayloadSchema = z.object({
  ModuleKey: z
    .string()
    .trim()
    .min(2, 'Module key must be at least 2 characters')
    .max(80, 'Module key must be at most 80 characters'),
  Label: z
    .string()
    .trim()
    .min(1, 'Label is required')
    .max(100, 'Label must be at most 100 characters'),
  Icon: z
    .string()
    .trim()
    .max(50, 'Icon must be at most 50 characters')
    .optional()
    .nullable(),
  SortOrder: z.number().int().optional().default(0),
  IsActive: z.union([z.literal(0), z.literal(1), z.boolean()]).optional().default(1),
})

const statusSchema = z.object({
  IsActive: z.union([z.literal(0), z.literal(1), z.boolean()]),
})

function toDbFlag(val: 0 | 1 | boolean | undefined, fallback: 0 | 1 = 1): 0 | 1 {
  if (val === undefined) return fallback
  if (typeof val === 'boolean') return val ? 1 : 0
  return val === 1 ? 1 : 0
}

function normalizeText(val: string | null | undefined): string | null {
  if (val === undefined || val === null) return null
  const trimmed = val.trim()
  return trimmed.length > 0 ? trimmed : null
}

function parsePositiveId(raw: string | undefined): number | null {
  if (!raw) return null
  const num = Number(raw)
  return Number.isInteger(num) && num > 0 ? num : null
}

// ── GET /api/super-admin/modules/combo (SelectComboBox) ──────────────────────
modules.get('/combo', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT ModuleID, Label
     FROM SEC_Module
     WHERE IsActive = 1
     ORDER BY SortOrder ASC, ModuleID ASC`
  ).all()

  return c.json({ data: results })
})

// ── GET /api/super-admin/modules (SelectPage) ────────────────────────────────
modules.get('/', async (c) => {
  const search = (c.req.query('search') ?? '').trim()
  const isActiveParam = c.req.query('isActive') ?? 'all'

  const conditions: string[] = []
  const params: unknown[] = []

  if (search.length > 0) {
    conditions.push(`(m.ModuleKey LIKE ? OR m.Label LIKE ?)`)
    const like = `%${search}%`
    params.push(like, like)
  }

  if (isActiveParam === '1' || isActiveParam === '0') {
    conditions.push(`m.IsActive = ?`)
    params.push(Number(isActiveParam))
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''

  const sql = `
    SELECT
      m.ModuleID,
      m.ModuleKey,
      m.Label,
      m.Icon,
      m.SortOrder,
      m.IsActive,
      m.Created,
      m.CreatedByUserID,
      m.Modified,
      m.ModifiedByUserID,
      cu.Username AS CreatedByUsername,
      mu.Username AS ModifiedByUsername,
      (SELECT COUNT(*) FROM SEC_SubModule sm WHERE sm.ModuleID = m.ModuleID) AS SubModuleCount
    FROM SEC_Module m
    LEFT JOIN SEC_User cu ON cu.UserID = m.CreatedByUserID
    LEFT JOIN SEC_User mu ON mu.UserID = m.ModifiedByUserID
    ${whereClause}
    ORDER BY m.SortOrder ASC, m.ModuleID ASC
  `

  const { results } = await c.env.DB.prepare(sql).bind(...params).all()
  return c.json({ data: results })
})

// ── GET /api/super-admin/modules/:id (SelectPK / SelectView) ─────────────────
modules.get('/:id', async (c) => {
  const moduleId = parsePositiveId(c.req.param('id'))
  if (!moduleId) {
    return c.json({ error: 'Invalid module ID' }, 400)
  }

  const moduleItem = await c.env.DB.prepare(
    `SELECT
      m.ModuleID,
      m.ModuleKey,
      m.Label,
      m.Icon,
      m.SortOrder,
      m.IsActive,
      m.Created,
      m.CreatedByUserID,
      m.Modified,
      m.ModifiedByUserID,
      cu.Username AS CreatedByUsername,
      mu.Username AS ModifiedByUsername,
      (SELECT COUNT(*) FROM SEC_SubModule sm WHERE sm.ModuleID = m.ModuleID) AS SubModuleCount
    FROM SEC_Module m
    LEFT JOIN SEC_User cu ON cu.UserID = m.CreatedByUserID
    LEFT JOIN SEC_User mu ON mu.UserID = m.ModifiedByUserID
    WHERE m.ModuleID = ?`
  )
    .bind(moduleId)
    .first()

  if (!moduleItem) {
    return c.json({ error: 'Module not found' }, 404)
  }

  return c.json({ data: moduleItem })
})

// ── POST /api/super-admin/modules (Insert) ───────────────────────────────────
modules.post('/', async (c) => {
  const body = await c.req.json().catch(() => null)
  const parsed = modulePayloadSchema.safeParse(body)
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid request payload' },
      400
    )
  }

  const moduleKey = parsed.data.ModuleKey.trim()
  const label = parsed.data.Label.trim()
  const icon = normalizeText(parsed.data.Icon)
  const sortOrder = parsed.data.SortOrder ?? 0
  const isActive = toDbFlag(parsed.data.IsActive, 1)
  const actorId = c.get('userId') ?? null

  const existing = await c.env.DB.prepare(
    `SELECT ModuleID FROM SEC_Module WHERE ModuleKey = ? COLLATE NOCASE`
  )
    .bind(moduleKey)
    .first<{ ModuleID: number }>()

  if (existing) {
    return c.json({ error: `Module with key "${moduleKey}" already exists` }, 409)
  }

  const res = await c.env.DB.prepare(
    `INSERT INTO SEC_Module (ModuleKey, Label, Icon, SortOrder, IsActive, CreatedByUserID, Modified, ModifiedByUserID)
     VALUES (?, ?, ?, ?, ?, ?, NULL, NULL)`
  )
    .bind(moduleKey, label, icon, sortOrder, isActive, actorId)
    .run()

  const created = await c.env.DB.prepare(
    `SELECT ModuleID, ModuleKey, Label, Icon, SortOrder, IsActive, Created, CreatedByUserID, Modified, ModifiedByUserID
     FROM SEC_Module WHERE ModuleID = ?`
  )
    .bind(res.meta.last_row_id)
    .first()

  return c.json({ data: created, message: 'Module created successfully' }, 201)
})

// ── PUT /api/super-admin/modules/:id (Update) ────────────────────────────────
modules.put('/:id', async (c) => {
  const moduleId = parsePositiveId(c.req.param('id'))
  if (!moduleId) {
    return c.json({ error: 'Invalid module ID' }, 400)
  }

  const body = await c.req.json().catch(() => null)
  const parsed = modulePayloadSchema.safeParse(body)
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid request payload' },
      400
    )
  }

  const current = await c.env.DB.prepare(
    `SELECT ModuleID, ModuleKey FROM SEC_Module WHERE ModuleID = ?`
  )
    .bind(moduleId)
    .first<{ ModuleID: number; ModuleKey: string }>()

  if (!current) {
    return c.json({ error: 'Module not found' }, 404)
  }

  const moduleKey = parsed.data.ModuleKey.trim()
  const label = parsed.data.Label.trim()
  const icon = normalizeText(parsed.data.Icon)
  const sortOrder = parsed.data.SortOrder ?? 0
  const isActive = toDbFlag(parsed.data.IsActive, 1)
  const actorId = c.get('userId') ?? null

  const duplicate = await c.env.DB.prepare(
    `SELECT ModuleID FROM SEC_Module WHERE ModuleKey = ? COLLATE NOCASE AND ModuleID != ?`
  )
    .bind(moduleKey, moduleId)
    .first<{ ModuleID: number }>()

  if (duplicate) {
    return c.json({ error: `Module with key "${moduleKey}" already exists` }, 409)
  }

  await c.env.DB.prepare(
    `UPDATE SEC_Module
     SET ModuleKey = ?,
         Label = ?,
         Icon = ?,
         SortOrder = ?,
         IsActive = ?,
         Modified = datetime('now'),
         ModifiedByUserID = ?
     WHERE ModuleID = ?`
  )
    .bind(moduleKey, label, icon, sortOrder, isActive, actorId, moduleId)
    .run()

  const updated = await c.env.DB.prepare(
    `SELECT ModuleID, ModuleKey, Label, Icon, SortOrder, IsActive, Created, CreatedByUserID, Modified, ModifiedByUserID
     FROM SEC_Module WHERE ModuleID = ?`
  )
    .bind(moduleId)
    .first()

  return c.json({ data: updated, message: 'Module updated successfully' })
})

// ── PATCH /api/super-admin/modules/:id/status (Quick Active Toggle) ──────────
modules.patch('/:id/status', async (c) => {
  const moduleId = parsePositiveId(c.req.param('id'))
  if (!moduleId) {
    return c.json({ error: 'Invalid module ID' }, 400)
  }

  const body = await c.req.json().catch(() => null)
  const parsed = statusSchema.safeParse(body)
  if (!parsed.success) {
    return c.json({ error: 'Invalid IsActive value' }, 400)
  }

  const current = await c.env.DB.prepare(
    `SELECT ModuleID, Label FROM SEC_Module WHERE ModuleID = ?`
  )
    .bind(moduleId)
    .first<{ ModuleID: number; Label: string }>()

  if (!current) {
    return c.json({ error: 'Module not found' }, 404)
  }

  const isActive = toDbFlag(parsed.data.IsActive)
  const actorId = c.get('userId') ?? null

  await c.env.DB.prepare(
    `UPDATE SEC_Module
     SET IsActive = ?, Modified = datetime('now'), ModifiedByUserID = ?
     WHERE ModuleID = ?`
  )
    .bind(isActive, actorId, moduleId)
    .run()

  return c.json({
    data: { ModuleID: moduleId, IsActive: isActive },
    message: isActive === 1 ? 'Module activated' : 'Module deactivated',
  })
})

// ── DELETE /api/super-admin/modules/:id (Delete - respects ON DELETE RESTRICT)
modules.delete('/:id', async (c) => {
  const moduleId = parsePositiveId(c.req.param('id'))
  if (!moduleId) {
    return c.json({ error: 'Invalid module ID' }, 400)
  }

  const current = await c.env.DB.prepare(
    `SELECT ModuleID, Label FROM SEC_Module WHERE ModuleID = ?`
  )
    .bind(moduleId)
    .first<{ ModuleID: number; Label: string }>()

  if (!current) {
    return c.json({ error: 'Module not found' }, 404)
  }

  const refs = await c.env.DB.prepare(
    `SELECT
       (SELECT COUNT(*) FROM SEC_SubModule WHERE ModuleID = ?) AS subModuleRefs,
       (SELECT COUNT(*) FROM SEC_Menu WHERE ModuleID = ?) AS menuRefs`
  )
    .bind(moduleId, moduleId)
    .first<{ subModuleRefs: number; menuRefs: number }>()

  const totalRefs = (refs?.subModuleRefs ?? 0) + (refs?.menuRefs ?? 0)
  if (totalRefs > 0) {
    return c.json(
      {
        error: `Cannot delete module "${current.Label}" because it is linked to ${refs?.subModuleRefs ?? 0} submodule(s) and ${refs?.menuRefs ?? 0} menu item(s). Deactivate it instead.`,
        canDeactivate: true,
      },
      409
    )
  }

  await c.env.DB.prepare(`DELETE FROM SEC_Module WHERE ModuleID = ?`).bind(moduleId).run()
  return c.json({ message: `Module "${current.Label}" deleted permanently` })
})

export default modules
