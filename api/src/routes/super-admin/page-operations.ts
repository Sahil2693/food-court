import { Hono } from 'hono'
import { z } from 'zod'
import type { AppBindings } from '../../types'

const pageOperations = new Hono<AppBindings>()

const bulkSchema = z.object({
  pageId: z.number().int().positive('pageId must be a positive integer'),
  operationIds: z.array(z.number().int().positive('Operation ID must be a positive integer')),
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

// ── GET /api/super-admin/page-operations (Get all operations for a page) ─────
pageOperations.get('/', async (c) => {
  const pageId = parsePositiveId(c.req.query('pageId'))
  if (!pageId) {
    return c.json({ error: 'Valid pageId query parameter is required' }, 400)
  }

  const page = await c.env.DB.prepare(
    `SELECT PageID, PageName FROM SEC_Page WHERE PageID = ?`
  )
    .bind(pageId)
    .first<{ PageID: number; PageName: string }>()

  if (!page) {
    return c.json({ error: 'Page not found' }, 404)
  }

  const sql = `
    SELECT
      ? AS PageID,
      o.OperationID,
      o.OperationKey,
      o.Label,
      o.SortOrder,
      COALESCE(po.IsActive, 0) AS IsActive,
      po.PageOperationID
    FROM SEC_Operation o
    LEFT JOIN SEC_PageOperation po
      ON po.OperationID = o.OperationID AND po.PageID = ?
    WHERE o.IsActive = 1
    ORDER BY o.SortOrder ASC, o.OperationID ASC
  `

  const { results } = await c.env.DB.prepare(sql).bind(pageId, pageId).all()
  return c.json({ data: results })
})

// ── POST /api/super-admin/page-operations/bulk (Sync page operations) ────────
pageOperations.post('/bulk', async (c) => {
  const body = await c.req.json().catch(() => null)
  const parsed = bulkSchema.safeParse(body)
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid request payload' },
      400
    )
  }

  const { pageId, operationIds } = parsed.data
  const actorId = c.get('userId') ?? null

  const page = await c.env.DB.prepare(
    `SELECT PageID, PageName FROM SEC_Page WHERE PageID = ?`
  )
    .bind(pageId)
    .first<{ PageID: number; PageName: string }>()

  if (!page) {
    return c.json({ error: 'Page not found' }, 404)
  }

  const existingRows = await c.env.DB.prepare(
    `SELECT PageOperationID, OperationID, IsActive FROM SEC_PageOperation WHERE PageID = ?`
  )
    .bind(pageId)
    .all<{ PageOperationID: number; OperationID: number; IsActive: number }>()

  const existingMap = new Map<number, { pageOperationId: number; isActive: number }>()
  for (const row of existingRows.results ?? []) {
    existingMap.set(row.OperationID, {
      pageOperationId: row.PageOperationID,
      isActive: row.IsActive,
    })
  }

  const selectedSet = new Set(operationIds)
  const statements: D1PreparedStatement[] = []

  // Ops in the requested list
  for (const opId of operationIds) {
    const existing = existingMap.get(opId)
    if (existing) {
      if (existing.isActive !== 1) {
        statements.push(
          c.env.DB.prepare(
            `UPDATE SEC_PageOperation
             SET IsActive = 1, Modified = datetime('now'), ModifiedByUserID = ?
             WHERE PageID = ? AND OperationID = ?`
          ).bind(actorId, pageId, opId)
        )
      }
    } else {
      statements.push(
        c.env.DB.prepare(
          `INSERT INTO SEC_PageOperation (PageID, OperationID, IsActive, CreatedByUserID, Modified, ModifiedByUserID)
           VALUES (?, ?, 1, ?, NULL, NULL)`
        ).bind(pageId, opId, actorId)
      )
    }
  }

  // Ops previously mapped but NOT in the new list -> soft remove (IsActive = 0)
  for (const [opId, val] of existingMap.entries()) {
    if (!selectedSet.has(opId) && val.isActive !== 0) {
      statements.push(
        c.env.DB.prepare(
          `UPDATE SEC_PageOperation
           SET IsActive = 0, Modified = datetime('now'), ModifiedByUserID = ?
           WHERE PageID = ? AND OperationID = ?`
        ).bind(actorId, pageId, opId)
      )
    }
  }

  if (statements.length > 0) {
    await c.env.DB.batch(statements)
  }

  const { results } = await c.env.DB.prepare(
    `SELECT
      ? AS PageID,
      o.OperationID,
      o.OperationKey,
      o.Label,
      o.SortOrder,
      COALESCE(po.IsActive, 0) AS IsActive,
      po.PageOperationID
    FROM SEC_Operation o
    LEFT JOIN SEC_PageOperation po
      ON po.OperationID = o.OperationID AND po.PageID = ?
    WHERE o.IsActive = 1
    ORDER BY o.SortOrder ASC, o.OperationID ASC`
  )
    .bind(pageId, pageId)
    .all()

  return c.json({ data: results, message: 'Page operations synchronized successfully' })
})

// ── PATCH /api/super-admin/page-operations/:id/status (Toggle single mapping)
pageOperations.patch('/:id/status', async (c) => {
  const pageOpId = parsePositiveId(c.req.param('id'))
  if (!pageOpId) {
    return c.json({ error: 'Invalid page operation ID' }, 400)
  }

  const body = await c.req.json().catch(() => null)
  const parsed = statusSchema.safeParse(body)
  if (!parsed.success) {
    return c.json({ error: 'Invalid IsActive value' }, 400)
  }

  const current = await c.env.DB.prepare(
    `SELECT PageOperationID, PageID, OperationID, IsActive
     FROM SEC_PageOperation WHERE PageOperationID = ?`
  )
    .bind(pageOpId)
    .first<{ PageOperationID: number; PageID: number; OperationID: number; IsActive: number }>()

  if (!current) {
    return c.json({ error: 'Page operation not found' }, 404)
  }

  const isActive = toDbFlag(parsed.data.IsActive)
  const actorId = c.get('userId') ?? null

  await c.env.DB.prepare(
    `UPDATE SEC_PageOperation
     SET IsActive = ?, Modified = datetime('now'), ModifiedByUserID = ?
     WHERE PageOperationID = ?`
  )
    .bind(isActive, actorId, pageOpId)
    .run()

  return c.json({
    data: { PageOperationID: pageOpId, IsActive: isActive },
    message: isActive === 1 ? 'Page operation activated' : 'Page operation deactivated',
  })
})

// ── DELETE /api/super-admin/page-operations/:id (Delete mapping) ─────────────
pageOperations.delete('/:id', async (c) => {
  const pageOpId = parsePositiveId(c.req.param('id'))
  if (!pageOpId) {
    return c.json({ error: 'Invalid page operation ID' }, 400)
  }

  const current = await c.env.DB.prepare(
    `SELECT PageOperationID, PageID, OperationID
     FROM SEC_PageOperation WHERE PageOperationID = ?`
  )
    .bind(pageOpId)
    .first<{ PageOperationID: number; PageID: number; OperationID: number }>()

  if (!current) {
    return c.json({ error: 'Page operation not found' }, 404)
  }

  const refs = await c.env.DB.prepare(
    `SELECT COUNT(*) AS count
     FROM SEC_RolePageOperation
     WHERE PageID = ? AND OperationID = ? AND IsAllowed = 1`
  )
    .bind(current.PageID, current.OperationID)
    .first<{ count: number }>()

  if ((refs?.count ?? 0) > 0) {
    return c.json(
      {
        error: `Cannot delete page operation because ${refs?.count ?? 0} role permission(s) actively reference it. Deactivate it instead.`,
        canDeactivate: true,
      },
      409
    )
  }

  await c.env.DB.prepare(`DELETE FROM SEC_PageOperation WHERE PageOperationID = ?`)
    .bind(pageOpId)
    .run()

  return c.json({ message: 'Page operation deleted successfully' })
})

export default pageOperations
