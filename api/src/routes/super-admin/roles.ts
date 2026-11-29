import { Hono } from 'hono'
import { z } from 'zod'
import type { AppBindings } from '../../types'

const roles = new Hono<AppBindings>()

const rolePayloadSchema = z.object({
  RoleName: z
    .string()
    .trim()
    .min(2, 'Role name must be at least 2 characters')
    .max(80, 'Role name must be at most 80 characters'),
  Description: z
    .string()
    .trim()
    .max(500, 'Description must be at most 500 characters')
    .optional()
    .nullable(),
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

function parsePositiveId(raw: string): number | null {
  const num = Number(raw)
  return Number.isInteger(num) && num > 0 ? num : null
}

// ── GET /api/super-admin/roles/combo (SelectComboBox) ─────────────────────────
roles.get('/combo', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT RoleID, RoleName
     FROM SEC_Role
     WHERE IsActive = 1
     ORDER BY RoleID ASC`
  ).all()

  return c.json({ data: results })
})

// ── GET /api/super-admin/roles (SelectPage) ───────────────────────────────────
roles.get('/', async (c) => {
  const search = (c.req.query('search') ?? '').trim()
  const isActiveParam = c.req.query('isActive') ?? 'all'

  const conditions: string[] = []
  const params: unknown[] = []

  if (search.length > 0) {
    conditions.push(`(r.RoleName LIKE ? OR COALESCE(r.Description, '') LIKE ?)`)
    const like = `%${search}%`
    params.push(like, like)
  }

  if (isActiveParam === '1' || isActiveParam === '0') {
    conditions.push(`r.IsActive = ?`)
    params.push(Number(isActiveParam))
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''

  const sql = `
    SELECT
      r.RoleID,
      r.RoleName,
      r.Description,
      r.IsActive,
      r.Created,
      r.CreatedByUserID,
      r.Modified,
      r.ModifiedByUserID,
      cu.Username AS CreatedByUsername,
      mu.Username AS ModifiedByUsername,
      (SELECT COUNT(*) FROM SEC_UserRole ur WHERE ur.RoleID = r.RoleID) AS UserCount,
      (SELECT COUNT(*) FROM SEC_RolePage rp WHERE rp.RoleID = r.RoleID AND rp.IsActive = 1) AS PageCount
    FROM SEC_Role r
    LEFT JOIN SEC_User cu ON cu.UserID = r.CreatedByUserID
    LEFT JOIN SEC_User mu ON mu.UserID = r.ModifiedByUserID
    ${whereClause}
    ORDER BY r.RoleID ASC
  `

  const { results } = await c.env.DB.prepare(sql).bind(...params).all()
  return c.json({ data: results })
})

// ── GET /api/super-admin/roles/:id (SelectPK / SelectView) ────────────────────
roles.get('/:id', async (c) => {
  const roleId = parsePositiveId(c.req.param('id'))
  if (!roleId) {
    return c.json({ error: 'Invalid role ID' }, 400)
  }

  const role = await c.env.DB.prepare(
    `SELECT
      r.RoleID,
      r.RoleName,
      r.Description,
      r.IsActive,
      r.Created,
      r.CreatedByUserID,
      r.Modified,
      r.ModifiedByUserID,
      cu.Username AS CreatedByUsername,
      mu.Username AS ModifiedByUsername,
      (SELECT COUNT(*) FROM SEC_UserRole ur WHERE ur.RoleID = r.RoleID) AS UserCount,
      (SELECT COUNT(*) FROM SEC_RolePage rp WHERE rp.RoleID = r.RoleID AND rp.IsActive = 1) AS PageCount
    FROM SEC_Role r
    LEFT JOIN SEC_User cu ON cu.UserID = r.CreatedByUserID
    LEFT JOIN SEC_User mu ON mu.UserID = r.ModifiedByUserID
    WHERE r.RoleID = ?`
  )
    .bind(roleId)
    .first()

  if (!role) {
    return c.json({ error: 'Role not found' }, 404)
  }

  return c.json({ data: role })
})

// ── POST /api/super-admin/roles (Insert) ──────────────────────────────────────
roles.post('/', async (c) => {
  const body = await c.req.json().catch(() => null)
  const parsed = rolePayloadSchema.safeParse(body)
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid request payload' },
      400
    )
  }

  const roleName = parsed.data.RoleName.trim()
  const description = normalizeText(parsed.data.Description)
  const isActive = toDbFlag(parsed.data.IsActive, 1)
  const actorId = c.get('userId') ?? null

  const existing = await c.env.DB.prepare(
    `SELECT RoleID FROM SEC_Role WHERE RoleName = ? COLLATE NOCASE`
  )
    .bind(roleName)
    .first<{ RoleID: number }>()

  if (existing) {
    return c.json({ error: `Role "${roleName}" already exists` }, 409)
  }

  const res = await c.env.DB.prepare(
    `INSERT INTO SEC_Role (RoleName, Description, IsActive, CreatedByUserID, Modified, ModifiedByUserID)
     VALUES (?, ?, ?, ?, NULL, NULL)`
  )
    .bind(roleName, description, isActive, actorId)
    .run()

  const created = await c.env.DB.prepare(
    `SELECT RoleID, RoleName, Description, IsActive, Created, CreatedByUserID, Modified, ModifiedByUserID
     FROM SEC_Role WHERE RoleID = ?`
  )
    .bind(res.meta.last_row_id)
    .first()

  return c.json({ data: created, message: 'Role created successfully' }, 201)
})

// ── PUT /api/super-admin/roles/:id (Update) ───────────────────────────────────
roles.put('/:id', async (c) => {
  const roleId = parsePositiveId(c.req.param('id'))
  if (!roleId) {
    return c.json({ error: 'Invalid role ID' }, 400)
  }

  const body = await c.req.json().catch(() => null)
  const parsed = rolePayloadSchema.safeParse(body)
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid request payload' },
      400
    )
  }

  const current = await c.env.DB.prepare(
    `SELECT RoleID, RoleName FROM SEC_Role WHERE RoleID = ?`
  )
    .bind(roleId)
    .first<{ RoleID: number; RoleName: string }>()

  if (!current) {
    return c.json({ error: 'Role not found' }, 404)
  }

  const roleName = parsed.data.RoleName.trim()
  const description = normalizeText(parsed.data.Description)
  const isActive = toDbFlag(parsed.data.IsActive, 1)
  const actorId = c.get('userId') ?? null

  if (current.RoleName.toLowerCase() === 'superadmin') {
    if (roleName.toLowerCase() !== 'superadmin') {
      return c.json({ error: 'Core SuperAdmin role name cannot be renamed' }, 400)
    }
    if (isActive === 0) {
      return c.json({ error: 'Core SuperAdmin role cannot be deactivated' }, 400)
    }
  }

  const duplicate = await c.env.DB.prepare(
    `SELECT RoleID FROM SEC_Role WHERE RoleName = ? COLLATE NOCASE AND RoleID != ?`
  )
    .bind(roleName, roleId)
    .first<{ RoleID: number }>()

  if (duplicate) {
    return c.json({ error: `Role "${roleName}" already exists` }, 409)
  }

  await c.env.DB.prepare(
    `UPDATE SEC_Role
     SET RoleName = ?,
         Description = ?,
         IsActive = ?,
         Modified = datetime('now'),
         ModifiedByUserID = ?
     WHERE RoleID = ?`
  )
    .bind(roleName, description, isActive, actorId, roleId)
    .run()

  const updated = await c.env.DB.prepare(
    `SELECT RoleID, RoleName, Description, IsActive, Created, CreatedByUserID, Modified, ModifiedByUserID
     FROM SEC_Role WHERE RoleID = ?`
  )
    .bind(roleId)
    .first()

  return c.json({ data: updated, message: 'Role updated successfully' })
})

// ── PATCH /api/super-admin/roles/:id/status (Quick Active Toggle) ─────────────
roles.patch('/:id/status', async (c) => {
  const roleId = parsePositiveId(c.req.param('id'))
  if (!roleId) {
    return c.json({ error: 'Invalid role ID' }, 400)
  }

  const body = await c.req.json().catch(() => null)
  const parsed = statusSchema.safeParse(body)
  if (!parsed.success) {
    return c.json({ error: 'Invalid IsActive value' }, 400)
  }

  const current = await c.env.DB.prepare(
    `SELECT RoleID, RoleName FROM SEC_Role WHERE RoleID = ?`
  )
    .bind(roleId)
    .first<{ RoleID: number; RoleName: string }>()

  if (!current) {
    return c.json({ error: 'Role not found' }, 404)
  }

  const isActive = toDbFlag(parsed.data.IsActive)
  if (current.RoleName.toLowerCase() === 'superadmin' && isActive === 0) {
    return c.json({ error: 'Core SuperAdmin role cannot be deactivated' }, 400)
  }

  const actorId = c.get('userId') ?? null
  await c.env.DB.prepare(
    `UPDATE SEC_Role
     SET IsActive = ?, Modified = datetime('now'), ModifiedByUserID = ?
     WHERE RoleID = ?`
  )
    .bind(isActive, actorId, roleId)
    .run()

  return c.json({
    data: { RoleID: roleId, IsActive: isActive },
    message: isActive === 1 ? 'Role activated' : 'Role deactivated',
  })
})

// ── DELETE /api/super-admin/roles/:id (Delete - respects ON DELETE RESTRICT) ──
roles.delete('/:id', async (c) => {
  const roleId = parsePositiveId(c.req.param('id'))
  if (!roleId) {
    return c.json({ error: 'Invalid role ID' }, 400)
  }

  const current = await c.env.DB.prepare(
    `SELECT RoleID, RoleName FROM SEC_Role WHERE RoleID = ?`
  )
    .bind(roleId)
    .first<{ RoleID: number; RoleName: string }>()

  if (!current) {
    return c.json({ error: 'Role not found' }, 404)
  }

  if (current.RoleName.toLowerCase() === 'superadmin') {
    return c.json({ error: 'Core SuperAdmin role cannot be deleted' }, 400)
  }

  const refs = await c.env.DB.prepare(
    `SELECT
       (SELECT COUNT(*) FROM SEC_UserRole WHERE RoleID = ?) AS userRefs,
       (SELECT COUNT(*) FROM SEC_RolePage WHERE RoleID = ?) AS pageRefs,
       (SELECT COUNT(*) FROM SEC_RolePageOperation WHERE RoleID = ?) AS opRefs`
  )
    .bind(roleId, roleId, roleId)
    .first<{ userRefs: number; pageRefs: number; opRefs: number }>()

  const totalRefs = (refs?.userRefs ?? 0) + (refs?.pageRefs ?? 0) + (refs?.opRefs ?? 0)
  if (totalRefs > 0) {
    return c.json(
      {
        error: `Cannot delete "${current.RoleName}" because it is linked to ${refs?.userRefs ?? 0} user(s) and ${refs?.pageRefs ?? 0} page permission(s). Deactivate it instead.`,
        canDeactivate: true,
      },
      409
    )
  }

  await c.env.DB.prepare(`DELETE FROM SEC_Role WHERE RoleID = ?`).bind(roleId).run()
  return c.json({ message: `Role "${current.RoleName}" deleted permanently` })
})

export default roles
