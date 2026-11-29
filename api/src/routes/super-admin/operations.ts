import { Hono } from 'hono'
import { z } from 'zod'
import type { AppBindings } from '../../types'

const operations = new Hono<AppBindings>()

const operationPayloadSchema = z.object({
  OperationKey: z
    .string()
    .trim()
    .min(2, 'Operation key must be at least 2 characters')
    .max(80, 'Operation key must be at most 80 characters'),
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

// ── GET /api/super-admin/operations/combo (SelectComboBox) ───────────────────
operations.get('/combo', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT OperationID, OperationKey, Label
     FROM SEC_Operation
     WHERE IsActive = 1
     ORDER BY SortOrder ASC, OperationID ASC`
  ).all()

  return c.json({ data: results })
})

// ── GET /api/super-admin/operations (SelectPage) ─────────────────────────────
operations.get('/', async (c) => {
  const search = (c.req.query('search') ?? '').trim()
  const isActiveParam = c.req.query('isActive') ?? 'all'

  const conditions: string[] = []
  const params: unknown[] = []

  if (search.length > 0) {
    conditions.push(`(o.OperationKey LIKE ? OR o.Label LIKE ?)`)
    const like = `%${search}%`
    params.push(like, like)
  }

  if (isActiveParam === '1' || isActiveParam === '0') {
    conditions.push(`o.IsActive = ?`)
    params.push(Number(isActiveParam))
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''

  const sql = `
    SELECT
      o.OperationID,
      o.OperationKey,
      o.Label,
      o.SortOrder,
      o.IsActive,
      o.Created,
      o.CreatedByUserID,
      o.Modified,
      o.ModifiedByUserID,
      cu.Username AS CreatedByUsername,
      mu.Username AS ModifiedByUsername,
      (SELECT COUNT(*) FROM SEC_PageOperation po WHERE po.OperationID = o.OperationID AND po.IsActive = 1) AS PageOperationCount
    FROM SEC_Operation o
    LEFT JOIN SEC_User cu ON cu.UserID = o.CreatedByUserID
    LEFT JOIN SEC_User mu ON mu.UserID = o.ModifiedByUserID
    ${whereClause}
    ORDER BY o.SortOrder ASC, o.OperationID ASC
  `

  const { results } = await c.env.DB.prepare(sql).bind(...params).all()
  return c.json({ data: results })
})

// ── GET /api/super-admin/operations/:id (SelectPK / SelectView) ──────────────
operations.get('/:id', async (c) => {
  const operationId = parsePositiveId(c.req.param('id'))
  if (!operationId) {
    return c.json({ error: 'Invalid operation ID' }, 400)
  }

  const item = await c.env.DB.prepare(
    `SELECT
      o.OperationID,
      o.OperationKey,
      o.Label,
      o.SortOrder,
      o.IsActive,
      o.Created,
      o.CreatedByUserID,
      o.Modified,
      o.ModifiedByUserID,
      cu.Username AS CreatedByUsername,
      mu.Username AS ModifiedByUsername,
      (SELECT COUNT(*) FROM SEC_PageOperation po WHERE po.OperationID = o.OperationID AND po.IsActive = 1) AS PageOperationCount
    FROM SEC_Operation o
    LEFT JOIN SEC_User cu ON cu.UserID = o.CreatedByUserID
    LEFT JOIN SEC_User mu ON mu.UserID = o.ModifiedByUserID
    WHERE o.OperationID = ?`
  )
    .bind(operationId)
    .first()

  if (!item) {
    return c.json({ error: 'Operation not found' }, 404)
  }

  return c.json({ data: item })
})

// ── POST /api/super-admin/operations (Insert) ────────────────────────────────
operations.post('/', async (c) => {
  const body = await c.req.json().catch(() => null)
  const parsed = operationPayloadSchema.safeParse(body)
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid request payload' },
      400
    )
  }

  const operationKey = parsed.data.OperationKey.trim()
  const label = parsed.data.Label.trim()
  const sortOrder = parsed.data.SortOrder ?? 0
  const isActive = toDbFlag(parsed.data.IsActive, 1)
  const actorId = c.get('userId') ?? null

  const existing = await c.env.DB.prepare(
    `SELECT OperationID FROM SEC_Operation WHERE OperationKey = ? COLLATE NOCASE`
  )
    .bind(operationKey)
    .first<{ OperationID: number }>()

  if (existing) {
    return c.json({ error: `Operation with key "${operationKey}" already exists` }, 409)
  }

  const res = await c.env.DB.prepare(
    `INSERT INTO SEC_Operation (OperationKey, Label, SortOrder, IsActive, CreatedByUserID, Modified, ModifiedByUserID)
     VALUES (?, ?, ?, ?, ?, NULL, NULL)`
  )
    .bind(operationKey, label, sortOrder, isActive, actorId)
    .run()

  const created = await c.env.DB.prepare(
    `SELECT OperationID, OperationKey, Label, SortOrder, IsActive, Created, CreatedByUserID, Modified, ModifiedByUserID
     FROM SEC_Operation WHERE OperationID = ?`
  )
    .bind(res.meta.last_row_id)
    .first()

  return c.json({ data: created, message: 'Operation created successfully' }, 201)
})

// ── PUT /api/super-admin/operations/:id (Update) ─────────────────────────────
operations.put('/:id', async (c) => {
  const operationId = parsePositiveId(c.req.param('id'))
  if (!operationId) {
    return c.json({ error: 'Invalid operation ID' }, 400)
  }

  const body = await c.req.json().catch(() => null)
  const parsed = operationPayloadSchema.safeParse(body)
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid request payload' },
      400
    )
  }

  const current = await c.env.DB.prepare(
    `SELECT OperationID, OperationKey FROM SEC_Operation WHERE OperationID = ?`
  )
    .bind(operationId)
    .first<{ OperationID: number; OperationKey: string }>()

  if (!current) {
    return c.json({ error: 'Operation not found' }, 404)
  }

  const operationKey = parsed.data.OperationKey.trim()
  const label = parsed.data.Label.trim()
  const sortOrder = parsed.data.SortOrder ?? 0
  const isActive = toDbFlag(parsed.data.IsActive, 1)
  const actorId = c.get('userId') ?? null

  const duplicate = await c.env.DB.prepare(
    `SELECT OperationID FROM SEC_Operation WHERE OperationKey = ? COLLATE NOCASE AND OperationID != ?`
  )
    .bind(operationKey, operationId)
    .first<{ OperationID: number }>()

  if (duplicate) {
    return c.json({ error: `Operation with key "${operationKey}" already exists` }, 409)
  }

  await c.env.DB.prepare(
    `UPDATE SEC_Operation
     SET OperationKey = ?,
         Label = ?,
         SortOrder = ?,
         IsActive = ?,
         Modified = datetime('now'),
         ModifiedByUserID = ?
     WHERE OperationID = ?`
  )
    .bind(operationKey, label, sortOrder, isActive, actorId, operationId)
    .run()

  const updated = await c.env.DB.prepare(
    `SELECT OperationID, OperationKey, Label, SortOrder, IsActive, Created, CreatedByUserID, Modified, ModifiedByUserID
     FROM SEC_Operation WHERE OperationID = ?`
  )
    .bind(operationId)
    .first()

  return c.json({ data: updated, message: 'Operation updated successfully' })
})

// ── PATCH /api/super-admin/operations/:id/status (Quick Active Toggle) ───────
operations.patch('/:id/status', async (c) => {
  const operationId = parsePositiveId(c.req.param('id'))
  if (!operationId) {
    return c.json({ error: 'Invalid operation ID' }, 400)
  }

  const body = await c.req.json().catch(() => null)
  const parsed = statusSchema.safeParse(body)
  if (!parsed.success) {
    return c.json({ error: 'Invalid IsActive value' }, 400)
  }

  const current = await c.env.DB.prepare(
    `SELECT OperationID, Label FROM SEC_Operation WHERE OperationID = ?`
  )
    .bind(operationId)
    .first<{ OperationID: number; Label: string }>()

  if (!current) {
    return c.json({ error: 'Operation not found' }, 404)
  }

  const isActive = toDbFlag(parsed.data.IsActive)
  const actorId = c.get('userId') ?? null

  await c.env.DB.prepare(
    `UPDATE SEC_Operation
     SET IsActive = ?, Modified = datetime('now'), ModifiedByUserID = ?
     WHERE OperationID = ?`
  )
    .bind(isActive, actorId, operationId)
    .run()

  return c.json({
    data: { OperationID: operationId, IsActive: isActive },
    message: isActive === 1 ? 'Operation activated' : 'Operation deactivated',
  })
})

// ── DELETE /api/super-admin/operations/:id (Delete - respects ON DELETE RESTRICT)
operations.delete('/:id', async (c) => {
  const operationId = parsePositiveId(c.req.param('id'))
  if (!operationId) {
    return c.json({ error: 'Invalid operation ID' }, 400)
  }

  const current = await c.env.DB.prepare(
    `SELECT OperationID, Label FROM SEC_Operation WHERE OperationID = ?`
  )
    .bind(operationId)
    .first<{ OperationID: number; Label: string }>()

  if (!current) {
    return c.json({ error: 'Operation not found' }, 404)
  }

  const refs = await c.env.DB.prepare(
    `SELECT
       (SELECT COUNT(*) FROM SEC_PageOperation WHERE OperationID = ?) AS pageOpRefs,
       (SELECT COUNT(*) FROM SEC_RolePageOperation WHERE OperationID = ?) AS rolePageOpRefs`
  )
    .bind(operationId, operationId)
    .first<{ pageOpRefs: number; rolePageOpRefs: number }>()

  const totalRefs = (refs?.pageOpRefs ?? 0) + (refs?.rolePageOpRefs ?? 0)
  if (totalRefs > 0) {
    return c.json(
      {
        error: `Cannot delete operation "${current.Label}" because it is linked to ${refs?.pageOpRefs ?? 0} page operation(s) and ${refs?.rolePageOpRefs ?? 0} role permission(s). Deactivate it instead.`,
        canDeactivate: true,
      },
      409
    )
  }

  await c.env.DB.prepare(`DELETE FROM SEC_Operation WHERE OperationID = ?`).bind(operationId).run()
  return c.json({ message: `Operation "${current.Label}" deleted permanently` })
})

export default operations
