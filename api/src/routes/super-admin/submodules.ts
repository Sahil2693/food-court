import { Hono } from 'hono'
import { z } from 'zod'
import type { AppBindings } from '../../types'

const submodules = new Hono<AppBindings>()

const subModulePayloadSchema = z.object({
  ModuleID: z.number().int().positive('ModuleID must be a positive integer'),
  SubModuleKey: z
    .string()
    .trim()
    .min(2, 'SubModule key must be at least 2 characters')
    .max(80, 'SubModule key must be at most 80 characters'),
  Label: z
    .string()
    .trim()
    .min(1, 'Label is required')
    .max(100, 'Label must be at most 100 characters'),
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

function parsePositiveId(raw: string | undefined): number | null {
  if (!raw) return null
  const num = Number(raw)
  return Number.isInteger(num) && num > 0 ? num : null
}

// ── GET /api/super-admin/submodules/combo (SelectComboBox) ───────────────────
submodules.get('/combo', async (c) => {
  const moduleId = parsePositiveId(c.req.query('moduleId'))

  const conditions = ['IsActive = 1']
  const params: unknown[] = []

  if (moduleId) {
    conditions.push('ModuleID = ?')
    params.push(moduleId)
  }

  const sql = `
    SELECT SubModuleID, ModuleID, Label
    FROM SEC_SubModule
    WHERE ${conditions.join(' AND ')}
    ORDER BY ModuleID ASC, SortOrder ASC, SubModuleID ASC
  `

  const { results } = await c.env.DB.prepare(sql).bind(...params).all()
  return c.json({ data: results })
})

// ── GET /api/super-admin/submodules (SelectPage) ─────────────────────────────
submodules.get('/', async (c) => {
  const moduleId = parsePositiveId(c.req.query('moduleId'))
  const search = (c.req.query('search') ?? '').trim()
  const isActiveParam = c.req.query('isActive') ?? 'all'

  const conditions: string[] = []
  const params: unknown[] = []

  if (moduleId) {
    conditions.push(`sm.ModuleID = ?`)
    params.push(moduleId)
  }

  if (search.length > 0) {
    conditions.push(`(sm.SubModuleKey LIKE ? OR sm.Label LIKE ? OR m.Label LIKE ?)`)
    const like = `%${search}%`
    params.push(like, like, like)
  }

  if (isActiveParam === '1' || isActiveParam === '0') {
    conditions.push(`sm.IsActive = ?`)
    params.push(Number(isActiveParam))
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''

  const sql = `
    SELECT
      sm.SubModuleID,
      sm.ModuleID,
      m.Label AS ModuleName,
      sm.SubModuleKey,
      sm.Label,
      sm.SortOrder,
      sm.IsActive,
      sm.Created,
      sm.CreatedByUserID,
      sm.Modified,
      sm.ModifiedByUserID,
      cu.Username AS CreatedByUsername,
      mu.Username AS ModifiedByUsername,
      (SELECT COUNT(*) FROM SEC_Page p WHERE p.SubModuleID = sm.SubModuleID) AS PageCount
    FROM SEC_SubModule sm
    JOIN SEC_Module m ON m.ModuleID = sm.ModuleID
    LEFT JOIN SEC_User cu ON cu.UserID = sm.CreatedByUserID
    LEFT JOIN SEC_User mu ON mu.UserID = sm.ModifiedByUserID
    ${whereClause}
    ORDER BY sm.ModuleID ASC, sm.SortOrder ASC, sm.SubModuleID ASC
  `

  const { results } = await c.env.DB.prepare(sql).bind(...params).all()
  return c.json({ data: results })
})

// ── GET /api/super-admin/submodules/:id (SelectPK / SelectView) ──────────────
submodules.get('/:id', async (c) => {
  const subModuleId = parsePositiveId(c.req.param('id'))
  if (!subModuleId) {
    return c.json({ error: 'Invalid submodule ID' }, 400)
  }

  const item = await c.env.DB.prepare(
    `SELECT
      sm.SubModuleID,
      sm.ModuleID,
      m.Label AS ModuleName,
      sm.SubModuleKey,
      sm.Label,
      sm.SortOrder,
      sm.IsActive,
      sm.Created,
      sm.CreatedByUserID,
      sm.Modified,
      sm.ModifiedByUserID,
      cu.Username AS CreatedByUsername,
      mu.Username AS ModifiedByUsername,
      (SELECT COUNT(*) FROM SEC_Page p WHERE p.SubModuleID = sm.SubModuleID) AS PageCount
    FROM SEC_SubModule sm
    JOIN SEC_Module m ON m.ModuleID = sm.ModuleID
    LEFT JOIN SEC_User cu ON cu.UserID = sm.CreatedByUserID
    LEFT JOIN SEC_User mu ON mu.UserID = sm.ModifiedByUserID
    WHERE sm.SubModuleID = ?`
  )
    .bind(subModuleId)
    .first()

  if (!item) {
    return c.json({ error: 'Submodule not found' }, 404)
  }

  return c.json({ data: item })
})

// ── POST /api/super-admin/submodules (Insert) ────────────────────────────────
submodules.post('/', async (c) => {
  const body = await c.req.json().catch(() => null)
  const parsed = subModulePayloadSchema.safeParse(body)
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid request payload' },
      400
    )
  }

  const moduleId = parsed.data.ModuleID
  const subModuleKey = parsed.data.SubModuleKey.trim()
  const label = parsed.data.Label.trim()
  const sortOrder = parsed.data.SortOrder ?? 0
  const isActive = toDbFlag(parsed.data.IsActive, 1)
  const actorId = c.get('userId') ?? null

  const moduleExists = await c.env.DB.prepare(
    `SELECT ModuleID FROM SEC_Module WHERE ModuleID = ?`
  )
    .bind(moduleId)
    .first()

  if (!moduleExists) {
    return c.json({ error: 'Referenced module does not exist' }, 400)
  }

  const existing = await c.env.DB.prepare(
    `SELECT SubModuleID FROM SEC_SubModule WHERE SubModuleKey = ? COLLATE NOCASE`
  )
    .bind(subModuleKey)
    .first<{ SubModuleID: number }>()

  if (existing) {
    return c.json({ error: `Submodule with key "${subModuleKey}" already exists` }, 409)
  }

  const res = await c.env.DB.prepare(
    `INSERT INTO SEC_SubModule (ModuleID, SubModuleKey, Label, SortOrder, IsActive, CreatedByUserID, Modified, ModifiedByUserID)
     VALUES (?, ?, ?, ?, ?, ?, NULL, NULL)`
  )
    .bind(moduleId, subModuleKey, label, sortOrder, isActive, actorId)
    .run()

  const created = await c.env.DB.prepare(
    `SELECT
      sm.SubModuleID,
      sm.ModuleID,
      m.Label AS ModuleName,
      sm.SubModuleKey,
      sm.Label,
      sm.SortOrder,
      sm.IsActive,
      sm.Created,
      sm.CreatedByUserID,
      sm.Modified,
      sm.ModifiedByUserID
    FROM SEC_SubModule sm
    JOIN SEC_Module m ON m.ModuleID = sm.ModuleID
    WHERE sm.SubModuleID = ?`
  )
    .bind(res.meta.last_row_id)
    .first()

  return c.json({ data: created, message: 'Submodule created successfully' }, 201)
})

// ── PUT /api/super-admin/submodules/:id (Update) ─────────────────────────────
submodules.put('/:id', async (c) => {
  const subModuleId = parsePositiveId(c.req.param('id'))
  if (!subModuleId) {
    return c.json({ error: 'Invalid submodule ID' }, 400)
  }

  const body = await c.req.json().catch(() => null)
  const parsed = subModulePayloadSchema.safeParse(body)
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid request payload' },
      400
    )
  }

  const current = await c.env.DB.prepare(
    `SELECT SubModuleID, SubModuleKey FROM SEC_SubModule WHERE SubModuleID = ?`
  )
    .bind(subModuleId)
    .first<{ SubModuleID: number; SubModuleKey: string }>()

  if (!current) {
    return c.json({ error: 'Submodule not found' }, 404)
  }

  const moduleId = parsed.data.ModuleID
  const subModuleKey = parsed.data.SubModuleKey.trim()
  const label = parsed.data.Label.trim()
  const sortOrder = parsed.data.SortOrder ?? 0
  const isActive = toDbFlag(parsed.data.IsActive, 1)
  const actorId = c.get('userId') ?? null

  const moduleExists = await c.env.DB.prepare(
    `SELECT ModuleID FROM SEC_Module WHERE ModuleID = ?`
  )
    .bind(moduleId)
    .first()

  if (!moduleExists) {
    return c.json({ error: 'Referenced module does not exist' }, 400)
  }

  const duplicate = await c.env.DB.prepare(
    `SELECT SubModuleID FROM SEC_SubModule WHERE SubModuleKey = ? COLLATE NOCASE AND SubModuleID != ?`
  )
    .bind(subModuleKey, subModuleId)
    .first<{ SubModuleID: number }>()

  if (duplicate) {
    return c.json({ error: `Submodule with key "${subModuleKey}" already exists` }, 409)
  }

  await c.env.DB.prepare(
    `UPDATE SEC_SubModule
     SET ModuleID = ?,
         SubModuleKey = ?,
         Label = ?,
         SortOrder = ?,
         IsActive = ?,
         Modified = datetime('now'),
         ModifiedByUserID = ?
     WHERE SubModuleID = ?`
  )
    .bind(moduleId, subModuleKey, label, sortOrder, isActive, actorId, subModuleId)
    .run()

  const updated = await c.env.DB.prepare(
    `SELECT
      sm.SubModuleID,
      sm.ModuleID,
      m.Label AS ModuleName,
      sm.SubModuleKey,
      sm.Label,
      sm.SortOrder,
      sm.IsActive,
      sm.Created,
      sm.CreatedByUserID,
      sm.Modified,
      sm.ModifiedByUserID
    FROM SEC_SubModule sm
    JOIN SEC_Module m ON m.ModuleID = sm.ModuleID
    WHERE sm.SubModuleID = ?`
  )
    .bind(subModuleId)
    .first()

  return c.json({ data: updated, message: 'Submodule updated successfully' })
})

// ── PATCH /api/super-admin/submodules/:id/status (Quick Active Toggle) ───────
submodules.patch('/:id/status', async (c) => {
  const subModuleId = parsePositiveId(c.req.param('id'))
  if (!subModuleId) {
    return c.json({ error: 'Invalid submodule ID' }, 400)
  }

  const body = await c.req.json().catch(() => null)
  const parsed = statusSchema.safeParse(body)
  if (!parsed.success) {
    return c.json({ error: 'Invalid IsActive value' }, 400)
  }

  const current = await c.env.DB.prepare(
    `SELECT SubModuleID, Label FROM SEC_SubModule WHERE SubModuleID = ?`
  )
    .bind(subModuleId)
    .first<{ SubModuleID: number; Label: string }>()

  if (!current) {
    return c.json({ error: 'Submodule not found' }, 404)
  }

  const isActive = toDbFlag(parsed.data.IsActive)
  const actorId = c.get('userId') ?? null

  await c.env.DB.prepare(
    `UPDATE SEC_SubModule
     SET IsActive = ?, Modified = datetime('now'), ModifiedByUserID = ?
     WHERE SubModuleID = ?`
  )
    .bind(isActive, actorId, subModuleId)
    .run()

  return c.json({
    data: { SubModuleID: subModuleId, IsActive: isActive },
    message: isActive === 1 ? 'Submodule activated' : 'Submodule deactivated',
  })
})

// ── DELETE /api/super-admin/submodules/:id (Delete - respects ON DELETE RESTRICT)
submodules.delete('/:id', async (c) => {
  const subModuleId = parsePositiveId(c.req.param('id'))
  if (!subModuleId) {
    return c.json({ error: 'Invalid submodule ID' }, 400)
  }

  const current = await c.env.DB.prepare(
    `SELECT SubModuleID, Label FROM SEC_SubModule WHERE SubModuleID = ?`
  )
    .bind(subModuleId)
    .first<{ SubModuleID: number; Label: string }>()

  if (!current) {
    return c.json({ error: 'Submodule not found' }, 404)
  }

  const refs = await c.env.DB.prepare(
    `SELECT
       (SELECT COUNT(*) FROM SEC_Page WHERE SubModuleID = ?) AS pageRefs,
       (SELECT COUNT(*) FROM SEC_Menu WHERE SubModuleID = ?) AS menuRefs`
  )
    .bind(subModuleId, subModuleId)
    .first<{ pageRefs: number; menuRefs: number }>()

  const totalRefs = (refs?.pageRefs ?? 0) + (refs?.menuRefs ?? 0)
  if (totalRefs > 0) {
    return c.json(
      {
        error: `Cannot delete submodule "${current.Label}" because it is linked to ${refs?.pageRefs ?? 0} page(s) and ${refs?.menuRefs ?? 0} menu item(s). Deactivate it instead.`,
        canDeactivate: true,
      },
      409
    )
  }

  await c.env.DB.prepare(`DELETE FROM SEC_SubModule WHERE SubModuleID = ?`).bind(subModuleId).run()
  return c.json({ message: `Submodule "${current.Label}" deleted permanently` })
})

export default submodules
