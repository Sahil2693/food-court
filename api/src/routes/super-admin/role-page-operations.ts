import { Hono } from 'hono'
import { z } from 'zod'
import type { AppBindings } from '../../types'

const rolePageOperations = new Hono<AppBindings>()

const bulkRolePageOperationSchema = z.object({
  roleId: z.number().int().positive('roleId must be a positive integer'),
  pageId: z.number().int().positive('pageId must be a positive integer'),
  operationIds: z.array(z.number().int().positive('Operation ID must be a positive integer')),
})

const statusSchema = z.object({
  IsAllowed: z.union([z.literal(0), z.literal(1), z.boolean()]),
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

// ── GET /api/super-admin/role-page-operations (Get ops for role and page) ────
rolePageOperations.get('/', async (c) => {
  const roleId = parsePositiveId(c.req.query('roleId'))
  const pageId = parsePositiveId(c.req.query('pageId'))

  if (!roleId || !pageId) {
    return c.json({ error: 'Both roleId and pageId query parameters are required' }, 400)
  }

  const role = await c.env.DB.prepare(
    `SELECT RoleID, RoleName FROM SEC_Role WHERE RoleID = ?`
  )
    .bind(roleId)
    .first()

  if (!role) {
    return c.json({ error: 'Role not found' }, 404)
  }

  const page = await c.env.DB.prepare(
    `SELECT PageID, PageName FROM SEC_Page WHERE PageID = ?`
  )
    .bind(pageId)
    .first()

  if (!page) {
    return c.json({ error: 'Page not found' }, 404)
  }

  const sql = `
    SELECT
      o.OperationID AS operationId,
      o.OperationKey AS operationKey,
      o.Label AS label,
      o.SortOrder AS sortOrder,
      po.PageOperationID AS pageOperationId,
      rpo.RolePageOperationID AS rolePageOperationId,
      COALESCE(rpo.IsAllowed, 0) AS isAllowed
    FROM SEC_PageOperation po
    JOIN SEC_Operation o ON o.OperationID = po.OperationID
    LEFT JOIN SEC_RolePageOperation rpo
      ON rpo.OperationID = po.OperationID AND rpo.RoleID = ? AND rpo.PageID = ?
    WHERE po.PageID = ? AND po.IsActive = 1
    ORDER BY o.SortOrder ASC, o.OperationID ASC
  `

  const { results } = await c.env.DB.prepare(sql).bind(roleId, pageId, pageId).all()
  return c.json({ data: results })
})

// ── POST /api/super-admin/role-page-operations/bulk (Upsert operations for role and page)
rolePageOperations.post('/bulk', async (c) => {
  const body = await c.req.json().catch(() => null)
  const parsed = bulkRolePageOperationSchema.safeParse(body)
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid request payload' },
      400
    )
  }

  const { roleId, pageId, operationIds } = parsed.data
  const actorId = c.get('userId') ?? null

  const role = await c.env.DB.prepare(
    `SELECT RoleID, RoleName FROM SEC_Role WHERE RoleID = ?`
  )
    .bind(roleId)
    .first()

  if (!role) {
    return c.json({ error: 'Role not found' }, 404)
  }

  const page = await c.env.DB.prepare(
    `SELECT PageID, PageName FROM SEC_Page WHERE PageID = ?`
  )
    .bind(pageId)
    .first()

  if (!page) {
    return c.json({ error: 'Page not found' }, 404)
  }

  // Fetch all active operations mapped to this page
  const pageOps = await c.env.DB.prepare(
    `SELECT OperationID FROM SEC_PageOperation WHERE PageID = ? AND IsActive = 1`
  )
    .bind(pageId)
    .all<{ OperationID: number }>()

  const allowedSet = new Set(operationIds)
  const statements: D1PreparedStatement[] = []

  const upsertSql = `
    INSERT INTO SEC_RolePageOperation (RoleID, PageID, OperationID, IsAllowed, CreatedByUserID, Modified, ModifiedByUserID)
    VALUES (?, ?, ?, ?, ?, NULL, NULL)
    ON CONFLICT(RoleID, PageID, OperationID) DO UPDATE SET
      IsAllowed = excluded.IsAllowed,
      Modified = datetime('now'),
      ModifiedByUserID = excluded.CreatedByUserID
  `

  for (const row of pageOps.results ?? []) {
    const isAllowed = allowedSet.has(row.OperationID) ? 1 : 0
    statements.push(
      c.env.DB.prepare(upsertSql).bind(roleId, pageId, row.OperationID, isAllowed, actorId)
    )
  }

  if (statements.length > 0) {
    await c.env.DB.batch(statements)
  }

  const fetchSql = `
    SELECT
      o.OperationID AS operationId,
      o.OperationKey AS operationKey,
      o.Label AS label,
      o.SortOrder AS sortOrder,
      po.PageOperationID AS pageOperationId,
      rpo.RolePageOperationID AS rolePageOperationId,
      COALESCE(rpo.IsAllowed, 0) AS isAllowed
    FROM SEC_PageOperation po
    JOIN SEC_Operation o ON o.OperationID = po.OperationID
    LEFT JOIN SEC_RolePageOperation rpo
      ON rpo.OperationID = po.OperationID AND rpo.RoleID = ? AND rpo.PageID = ?
    WHERE po.PageID = ? AND po.IsActive = 1
    ORDER BY o.SortOrder ASC, o.OperationID ASC
  `

  const { results } = await c.env.DB.prepare(fetchSql).bind(roleId, pageId, pageId).all()

  return c.json({
    data: results,
    message: 'Role page operations updated successfully',
  })
})

// ── PATCH /api/super-admin/role-page-operations/:id/status (Toggle single permission)
rolePageOperations.patch('/:id/status', async (c) => {
  const rolePageOpId = parsePositiveId(c.req.param('id'))
  if (!rolePageOpId) {
    return c.json({ error: 'Invalid role page operation ID' }, 400)
  }

  const body = await c.req.json().catch(() => null)
  const parsed = statusSchema.safeParse(body)
  if (!parsed.success) {
    return c.json({ error: 'Invalid IsAllowed value' }, 400)
  }

  const current = await c.env.DB.prepare(
    `SELECT RolePageOperationID, RoleID, PageID, OperationID, IsAllowed
     FROM SEC_RolePageOperation WHERE RolePageOperationID = ?`
  )
    .bind(rolePageOpId)
    .first<{ RolePageOperationID: number; RoleID: number; PageID: number; OperationID: number; IsAllowed: number }>()

  if (!current) {
    return c.json({ error: 'Role page operation not found' }, 404)
  }

  const isAllowed = toDbFlag(parsed.data.IsAllowed)
  const actorId = c.get('userId') ?? null

  await c.env.DB.prepare(
    `UPDATE SEC_RolePageOperation
     SET IsAllowed = ?, Modified = datetime('now'), ModifiedByUserID = ?
     WHERE RolePageOperationID = ?`
  )
    .bind(isAllowed, actorId, rolePageOpId)
    .run()

  return c.json({
    data: { RolePageOperationID: rolePageOpId, IsAllowed: isAllowed },
    message: isAllowed === 1 ? 'Permission granted' : 'Permission revoked',
  })
})

export default rolePageOperations
