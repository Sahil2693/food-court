import { Hono } from 'hono'
import { z } from 'zod'
import type { AppBindings } from '../../types'
import { hashSecret } from '../../lib/crypto'

const users = new Hono<AppBindings>()

const userCreateSchema = z.object({
  Username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .max(80, 'Username must be at most 80 characters'),
  FullName: z
    .string()
    .trim()
    .min(2, 'Full name must be at least 2 characters')
    .max(100, 'Full name must be at most 100 characters'),
  Email: z
    .string()
    .trim()
    .email('Invalid email address')
    .max(100, 'Email must be at most 100 characters')
    .optional()
    .nullable()
    .or(z.literal('')),
  PreferredLanguageCode: z
    .string()
    .trim()
    .min(2, 'Preferred language code is required')
    .max(10, 'Preferred language code too long'),
  Password: z
    .string()
    .min(8, 'Password must be at least 8 characters'),
  ClientID: z.number().int().positive().optional().nullable(),
  IsActive: z.union([z.literal(0), z.literal(1), z.boolean()]).optional().default(1),
  RoleIDs: z.array(z.number().int().positive()).optional(),
})

const userUpdateSchema = z.object({
  Username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .max(80, 'Username must be at most 80 characters'),
  FullName: z
    .string()
    .trim()
    .min(2, 'Full name must be at least 2 characters')
    .max(100, 'Full name must be at most 100 characters'),
  Email: z
    .string()
    .trim()
    .email('Invalid email address')
    .max(100, 'Email must be at most 100 characters')
    .optional()
    .nullable()
    .or(z.literal('')),
  PreferredLanguageCode: z
    .string()
    .trim()
    .min(2, 'Preferred language code is required')
    .max(10, 'Preferred language code too long'),
  Password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .optional()
    .nullable()
    .or(z.literal('')),
  ClientID: z.number().int().positive().optional().nullable(),
  IsActive: z.union([z.literal(0), z.literal(1), z.boolean()]).optional().default(1),
})

const userRolesSchema = z.object({
  roleIds: z.array(z.number().int().positive('Role ID must be a positive integer')),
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

// ── GET /api/super-admin/users/combo (SelectComboBox) ─────────────────────────
users.get('/combo', async (c) => {
  const clientId = parsePositiveId(c.req.query('clientId'))

  const conditions = ['IsActive = 1']
  const params: unknown[] = []

  if (clientId) {
    conditions.push('ClientID = ?')
    params.push(clientId)
  }

  const sql = `
    SELECT UserID, Username, FullName
    FROM SEC_User
    WHERE ${conditions.join(' AND ')}
    ORDER BY Username ASC
  `

  const { results } = await c.env.DB.prepare(sql).bind(...params).all()
  return c.json({ data: results })
})

// ── GET /api/super-admin/users/roles/:id (Get user role assignments) ─────────
users.get('/roles/:id', async (c) => {
  const userId = parsePositiveId(c.req.param('id'))
  if (!userId) {
    return c.json({ error: 'Invalid user ID' }, 400)
  }

  const user = await c.env.DB.prepare(
    `SELECT UserID, Username FROM SEC_User WHERE UserID = ?`
  )
    .bind(userId)
    .first()

  if (!user) {
    return c.json({ error: 'User not found' }, 404)
  }

  const { results } = await c.env.DB.prepare(
    `SELECT r.RoleID, r.RoleName, r.Description, r.IsActive
     FROM SEC_Role r
     JOIN SEC_UserRole ur ON ur.RoleID = r.RoleID
     WHERE ur.UserID = ?
     ORDER BY r.RoleID ASC`
  )
    .bind(userId)
    .all()

  return c.json({ data: results })
})

// Alias route: GET /:id/roles
users.get('/:id/roles', async (c) => {
  const userId = parsePositiveId(c.req.param('id'))
  if (!userId) {
    return c.json({ error: 'Invalid user ID' }, 400)
  }

  const user = await c.env.DB.prepare(
    `SELECT UserID, Username FROM SEC_User WHERE UserID = ?`
  )
    .bind(userId)
    .first()

  if (!user) {
    return c.json({ error: 'User not found' }, 404)
  }

  const { results } = await c.env.DB.prepare(
    `SELECT r.RoleID, r.RoleName, r.Description, r.IsActive
     FROM SEC_Role r
     JOIN SEC_UserRole ur ON ur.RoleID = r.RoleID
     WHERE ur.UserID = ?
     ORDER BY r.RoleID ASC`
  )
    .bind(userId)
    .all()

  return c.json({ data: results })
})

// ── POST /api/super-admin/users/roles/:id (Sync user roles) ──────────────────
users.post('/roles/:id', async (c) => {
  const userId = parsePositiveId(c.req.param('id'))
  if (!userId) {
    return c.json({ error: 'Invalid user ID' }, 400)
  }

  const body = await c.req.json().catch(() => null)
  const parsed = userRolesSchema.safeParse(body)
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid request payload' },
      400
    )
  }

  const user = await c.env.DB.prepare(
    `SELECT UserID, Username FROM SEC_User WHERE UserID = ?`
  )
    .bind(userId)
    .first<{ UserID: number; Username: string }>()

  if (!user) {
    return c.json({ error: 'User not found' }, 404)
  }

  const { roleIds } = parsed.data
  const actorId = c.get('userId') ?? null

  // Protect SuperAdmin user role
  if (user.UserID === 1 || user.Username.toLowerCase() === 'superadmin') {
    if (!roleIds.includes(1)) {
      roleIds.push(1)
    }
  }

  // Verify all roles exist
  if (roleIds.length > 0) {
    const placeholders = roleIds.map(() => '?').join(',')
    const foundRoles = await c.env.DB.prepare(
      `SELECT RoleID FROM SEC_Role WHERE RoleID IN (${placeholders})`
    )
      .bind(...roleIds)
      .all<{ RoleID: number }>()

    if ((foundRoles.results?.length ?? 0) !== new Set(roleIds).size) {
      return c.json({ error: 'One or more specified roles do not exist' }, 400)
    }
  }

  const statements: D1PreparedStatement[] = [
    c.env.DB.prepare(`DELETE FROM SEC_UserRole WHERE UserID = ?`).bind(userId),
  ]

  for (const roleId of new Set(roleIds)) {
    statements.push(
      c.env.DB.prepare(
        `INSERT INTO SEC_UserRole (UserID, RoleID, CreatedByUserID) VALUES (?, ?, ?)`
      ).bind(userId, roleId, actorId)
    )
  }

  await c.env.DB.batch(statements)

  return c.json({
    data: { userId, roleIds: Array.from(new Set(roleIds)) },
    message: 'User roles updated successfully',
  })
})

// Alias route: POST /:id/roles
users.post('/:id/roles', async (c) => {
  const userId = parsePositiveId(c.req.param('id'))
  if (!userId) {
    return c.json({ error: 'Invalid user ID' }, 400)
  }

  const body = await c.req.json().catch(() => null)
  const parsed = userRolesSchema.safeParse(body)
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid request payload' },
      400
    )
  }

  const user = await c.env.DB.prepare(
    `SELECT UserID, Username FROM SEC_User WHERE UserID = ?`
  )
    .bind(userId)
    .first<{ UserID: number; Username: string }>()

  if (!user) {
    return c.json({ error: 'User not found' }, 404)
  }

  const { roleIds } = parsed.data
  const actorId = c.get('userId') ?? null

  if (user.UserID === 1 || user.Username.toLowerCase() === 'superadmin') {
    if (!roleIds.includes(1)) {
      roleIds.push(1)
    }
  }

  if (roleIds.length > 0) {
    const placeholders = roleIds.map(() => '?').join(',')
    const foundRoles = await c.env.DB.prepare(
      `SELECT RoleID FROM SEC_Role WHERE RoleID IN (${placeholders})`
    )
      .bind(...roleIds)
      .all<{ RoleID: number }>()

    if ((foundRoles.results?.length ?? 0) !== new Set(roleIds).size) {
      return c.json({ error: 'One or more specified roles do not exist' }, 400)
    }
  }

  const statements: D1PreparedStatement[] = [
    c.env.DB.prepare(`DELETE FROM SEC_UserRole WHERE UserID = ?`).bind(userId),
  ]

  for (const roleId of new Set(roleIds)) {
    statements.push(
      c.env.DB.prepare(
        `INSERT INTO SEC_UserRole (UserID, RoleID, CreatedByUserID) VALUES (?, ?, ?)`
      ).bind(userId, roleId, actorId)
    )
  }

  await c.env.DB.batch(statements)

  return c.json({
    data: { userId, roleIds: Array.from(new Set(roleIds)) },
    message: 'User roles updated successfully',
  })
})

// ── GET /api/super-admin/users (SelectPage) ──────────────────────────────────
users.get('/', async (c) => {
  const clientId = parsePositiveId(c.req.query('clientId'))
  const search = (c.req.query('search') ?? '').trim()
  const isActiveParam = c.req.query('isActive') ?? 'all'

  const conditions: string[] = []
  const params: unknown[] = []

  if (clientId) {
    conditions.push(`u.ClientID = ?`)
    params.push(clientId)
  }

  if (search.length > 0) {
    conditions.push(`(u.Username LIKE ? OR u.FullName LIKE ? OR COALESCE(u.Email, '') LIKE ?)`)
    const like = `%${search}%`
    params.push(like, like, like)
  }

  if (isActiveParam === '1' || isActiveParam === '0') {
    conditions.push(`u.IsActive = ?`)
    params.push(Number(isActiveParam))
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''

  const sql = `
    SELECT
      u.UserID,
      u.ClientID,
      COALESCE(ct.BusinessName, c.Slug) AS ClientName,
      c.Slug AS ClientSlug,
      u.Username,
      u.Email,
      u.FullName,
      u.PreferredLanguageCode,
      l.Name AS LanguageName,
      u.TokenVersion,
      u.FailedLoginAttempts,
      u.LockedUntil,
      u.IsActive,
      u.Created,
      u.CreatedByUserID,
      u.Modified,
      u.ModifiedByUserID,
      cu.Username AS CreatedByUsername,
      mu.Username AS ModifiedByUsername,
      GROUP_CONCAT(r.RoleName, ', ') AS RoleNames,
      GROUP_CONCAT(r.RoleID, ',') AS RoleIds
    FROM SEC_User u
    LEFT JOIN SHP_Client c ON c.ClientID = u.ClientID
    LEFT JOIN SHP_ClientTranslation ct ON ct.ClientID = c.ClientID AND ct.LanguageCode = c.DefaultLanguageCode
    LEFT JOIN LOC_Language l ON l.LanguageCode = u.PreferredLanguageCode
    LEFT JOIN SEC_UserRole ur ON ur.UserID = u.UserID
    LEFT JOIN SEC_Role r ON r.RoleID = ur.RoleID
    LEFT JOIN SEC_User cu ON cu.UserID = u.CreatedByUserID
    LEFT JOIN SEC_User mu ON mu.UserID = u.ModifiedByUserID
    ${whereClause}
    GROUP BY u.UserID
    ORDER BY u.UserID ASC
  `

  const { results } = await c.env.DB.prepare(sql).bind(...params).all()
  return c.json({ data: results })
})

// ── GET /api/super-admin/users/:id (SelectPK / SelectView) ───────────────────
users.get('/:id', async (c) => {
  const userId = parsePositiveId(c.req.param('id'))
  if (!userId) {
    return c.json({ error: 'Invalid user ID' }, 400)
  }

  const user = await c.env.DB.prepare(
    `SELECT
      u.UserID,
      u.ClientID,
      COALESCE(ct.BusinessName, c.Slug) AS ClientName,
      c.Slug AS ClientSlug,
      u.Username,
      u.Email,
      u.FullName,
      u.PreferredLanguageCode,
      l.Name AS LanguageName,
      u.TokenVersion,
      u.FailedLoginAttempts,
      u.LockedUntil,
      u.IsActive,
      u.Created,
      u.CreatedByUserID,
      u.Modified,
      u.ModifiedByUserID,
      cu.Username AS CreatedByUsername,
      mu.Username AS ModifiedByUsername
    FROM SEC_User u
    LEFT JOIN SHP_Client c ON c.ClientID = u.ClientID
    LEFT JOIN SHP_ClientTranslation ct ON ct.ClientID = c.ClientID AND ct.LanguageCode = c.DefaultLanguageCode
    LEFT JOIN LOC_Language l ON l.LanguageCode = u.PreferredLanguageCode
    LEFT JOIN SEC_User cu ON cu.UserID = u.CreatedByUserID
    LEFT JOIN SEC_User mu ON mu.UserID = u.ModifiedByUserID
    WHERE u.UserID = ?`
  )
    .bind(userId)
    .first<Record<string, unknown>>()

  if (!user) {
    return c.json({ error: 'User not found' }, 404)
  }

  const roles = await c.env.DB.prepare(
    `SELECT r.RoleID, r.RoleName, r.Description, r.IsActive
     FROM SEC_Role r
     JOIN SEC_UserRole ur ON ur.RoleID = r.RoleID
     WHERE ur.UserID = ?
     ORDER BY r.RoleID ASC`
  )
    .bind(userId)
    .all()

  return c.json({
    data: {
      ...user,
      roles: roles.results ?? [],
    },
  })
})

// ── POST /api/super-admin/users (Insert) ─────────────────────────────────────
users.post('/', async (c) => {
  const body = await c.req.json().catch(() => null)
  const parsed = userCreateSchema.safeParse(body)
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid request payload' },
      400
    )
  }

  const username = parsed.data.Username.trim()
  const fullName = parsed.data.FullName.trim()
  const email = normalizeText(parsed.data.Email)
  const langCode = parsed.data.PreferredLanguageCode.trim()
  const password = parsed.data.Password
  const clientId = parsed.data.ClientID ?? null
  const isActive = toDbFlag(parsed.data.IsActive, 1)
  const roleIds = parsed.data.RoleIDs ?? []
  const actorId = c.get('userId') ?? null

  // Verify language exists
  const langExists = await c.env.DB.prepare(
    `SELECT LanguageCode FROM LOC_Language WHERE LanguageCode = ?`
  ).bind(langCode).first()
  if (!langExists) {
    return c.json({ error: `Language "${langCode}" does not exist` }, 400)
  }

  // Verify client exists if specified
  if (clientId !== null) {
    const clientExists = await c.env.DB.prepare(
      `SELECT ClientID FROM SHP_Client WHERE ClientID = ?`
    ).bind(clientId).first()
    if (!clientExists) {
      return c.json({ error: 'Referenced client does not exist' }, 400)
    }
  }

  // Check unique username
  const dupUser = await c.env.DB.prepare(
    `SELECT UserID FROM SEC_User WHERE Username = ? COLLATE NOCASE`
  ).bind(username).first<{ UserID: number }>()
  if (dupUser) {
    return c.json({ error: `Username "${username}" already exists` }, 409)
  }

  // Check unique email if provided
  if (email) {
    const dupEmail = await c.env.DB.prepare(
      `SELECT UserID FROM SEC_User WHERE Email = ? COLLATE NOCASE`
    ).bind(email).first<{ UserID: number }>()
    if (dupEmail) {
      return c.json({ error: `Email "${email}" is already registered` }, 409)
    }
  }

  const passwordHash = await hashSecret(password)

  const res = await c.env.DB.prepare(
    `INSERT INTO SEC_User (
      ClientID, Username, Email, FullName, PreferredLanguageCode,
      PasswordHash, RecoveryCodeHash, ResetTokenHash, ResetExpiresAt,
      TokenVersion, FailedLoginAttempts, LockedUntil, IsActive,
      CreatedByUserID, Modified, ModifiedByUserID
    ) VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, NULL, 1, 0, NULL, ?, ?, NULL, NULL)`
  )
    .bind(
      clientId,
      username,
      email,
      fullName,
      langCode,
      passwordHash,
      isActive,
      actorId
    )
    .run()

  const newUserId = res.meta.last_row_id as number

  // Assign roles if provided
  if (roleIds.length > 0) {
    const roleStatements = roleIds.map((rId) =>
      c.env.DB.prepare(
        `INSERT INTO SEC_UserRole (UserID, RoleID, CreatedByUserID) VALUES (?, ?, ?)`
      ).bind(newUserId, rId, actorId)
    )
    await c.env.DB.batch(roleStatements)
  }

  const created = await c.env.DB.prepare(
    `SELECT
      u.UserID,
      u.ClientID,
      u.Username,
      u.Email,
      u.FullName,
      u.PreferredLanguageCode,
      u.TokenVersion,
      u.FailedLoginAttempts,
      u.LockedUntil,
      u.IsActive,
      u.Created,
      u.CreatedByUserID,
      u.Modified,
      u.ModifiedByUserID
    FROM SEC_User u
    WHERE u.UserID = ?`
  )
    .bind(newUserId)
    .first()

  return c.json({ data: created, message: 'User created successfully' }, 201)
})

// ── PUT /api/super-admin/users/:id (Update) ──────────────────────────────────
users.put('/:id', async (c) => {
  const userId = parsePositiveId(c.req.param('id'))
  if (!userId) {
    return c.json({ error: 'Invalid user ID' }, 400)
  }

  const body = await c.req.json().catch(() => null)
  const parsed = userUpdateSchema.safeParse(body)
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid request payload' },
      400
    )
  }

  const current = await c.env.DB.prepare(
    `SELECT UserID, Username, PasswordHash, TokenVersion FROM SEC_User WHERE UserID = ?`
  )
    .bind(userId)
    .first<{ UserID: number; Username: string; PasswordHash: string; TokenVersion: number }>()

  if (!current) {
    return c.json({ error: 'User not found' }, 404)
  }

  const username = parsed.data.Username.trim()
  const fullName = parsed.data.FullName.trim()
  const email = normalizeText(parsed.data.Email)
  const langCode = parsed.data.PreferredLanguageCode.trim()
  const rawPassword = parsed.data.Password ? parsed.data.Password.trim() : ''
  const clientId = parsed.data.ClientID ?? null
  const isActive = toDbFlag(parsed.data.IsActive, 1)
  const actorId = c.get('userId') ?? null

  // Protect SuperAdmin
  const isSuperAdmin = current.UserID === 1 || current.Username.toLowerCase() === 'superadmin'
  if (isSuperAdmin) {
    if (username.toLowerCase() !== 'superadmin') {
      return c.json({ error: 'Core SuperAdmin username cannot be renamed' }, 400)
    }
    if (isActive === 0) {
      return c.json({ error: 'Core SuperAdmin cannot be deactivated' }, 400)
    }
  }

  // Verify language exists
  const langExists = await c.env.DB.prepare(
    `SELECT LanguageCode FROM LOC_Language WHERE LanguageCode = ?`
  ).bind(langCode).first()
  if (!langExists) {
    return c.json({ error: `Language "${langCode}" does not exist` }, 400)
  }

  // Verify client exists if specified
  if (clientId !== null) {
    const clientExists = await c.env.DB.prepare(
      `SELECT ClientID FROM SHP_Client WHERE ClientID = ?`
    ).bind(clientId).first()
    if (!clientExists) {
      return c.json({ error: 'Referenced client does not exist' }, 400)
    }
  }

  // Check unique username excluding self
  const dupUser = await c.env.DB.prepare(
    `SELECT UserID FROM SEC_User WHERE Username = ? COLLATE NOCASE AND UserID != ?`
  ).bind(username, userId).first<{ UserID: number }>()
  if (dupUser) {
    return c.json({ error: `Username "${username}" already exists` }, 409)
  }

  // Check unique email excluding self
  if (email) {
    const dupEmail = await c.env.DB.prepare(
      `SELECT UserID FROM SEC_User WHERE Email = ? COLLATE NOCASE AND UserID != ?`
    ).bind(email, userId).first<{ UserID: number }>()
    if (dupEmail) {
      return c.json({ error: `Email "${email}" is already registered` }, 409)
    }
  }

  let finalPasswordHash = current.PasswordHash
  let finalTokenVersion = current.TokenVersion

  if (rawPassword.length >= 8) {
    finalPasswordHash = await hashSecret(rawPassword)
    finalTokenVersion += 1
  }

  await c.env.DB.prepare(
    `UPDATE SEC_User
     SET ClientID = ?,
         Username = ?,
         Email = ?,
         FullName = ?,
         PreferredLanguageCode = ?,
         PasswordHash = ?,
         TokenVersion = ?,
         IsActive = ?,
         Modified = datetime('now'),
         ModifiedByUserID = ?
     WHERE UserID = ?`
  )
    .bind(
      clientId,
      username,
      email,
      fullName,
      langCode,
      finalPasswordHash,
      finalTokenVersion,
      isActive,
      actorId,
      userId
    )
    .run()

  const updated = await c.env.DB.prepare(
    `SELECT
      u.UserID,
      u.ClientID,
      u.Username,
      u.Email,
      u.FullName,
      u.PreferredLanguageCode,
      u.TokenVersion,
      u.FailedLoginAttempts,
      u.LockedUntil,
      u.IsActive,
      u.Created,
      u.CreatedByUserID,
      u.Modified,
      u.ModifiedByUserID
    FROM SEC_User u
    WHERE u.UserID = ?`
  )
    .bind(userId)
    .first()

  return c.json({ data: updated, message: 'User updated successfully' })
})

// ── PATCH /api/super-admin/users/:id/status (Quick Active Toggle) ─────────────
users.patch('/:id/status', async (c) => {
  const userId = parsePositiveId(c.req.param('id'))
  if (!userId) {
    return c.json({ error: 'Invalid user ID' }, 400)
  }

  const body = await c.req.json().catch(() => null)
  const parsed = statusSchema.safeParse(body)
  if (!parsed.success) {
    return c.json({ error: 'Invalid IsActive value' }, 400)
  }

  const current = await c.env.DB.prepare(
    `SELECT UserID, Username FROM SEC_User WHERE UserID = ?`
  )
    .bind(userId)
    .first<{ UserID: number; Username: string }>()

  if (!current) {
    return c.json({ error: 'User not found' }, 404)
  }

  const isActive = toDbFlag(parsed.data.IsActive)
  const isSuperAdmin = current.UserID === 1 || current.Username.toLowerCase() === 'superadmin'

  if (isSuperAdmin && isActive === 0) {
    return c.json({ error: 'Core SuperAdmin user cannot be deactivated' }, 400)
  }

  const actorId = c.get('userId') ?? null

  if (isActive === 0) {
    // Invalidate sessions on deactivation
    await c.env.DB.prepare(
      `UPDATE SEC_User
       SET IsActive = 0,
           TokenVersion = TokenVersion + 1,
           Modified = datetime('now'),
           ModifiedByUserID = ?
       WHERE UserID = ?`
    )
      .bind(actorId, userId)
      .run()
  } else {
    await c.env.DB.prepare(
      `UPDATE SEC_User
       SET IsActive = 1,
           Modified = datetime('now'),
           ModifiedByUserID = ?
       WHERE UserID = ?`
    )
      .bind(actorId, userId)
      .run()
  }

  return c.json({
    data: { UserID: userId, IsActive: isActive },
    message: isActive === 1 ? 'User activated' : 'User deactivated',
  })
})

// ── POST /api/super-admin/users/:id/reset-recovery (Generate recovery code) ─
users.post('/:id/reset-recovery', async (c) => {
  const userId = parsePositiveId(c.req.param('id'))
  if (!userId) {
    return c.json({ error: 'Invalid user ID' }, 400)
  }

  const current = await c.env.DB.prepare(
    `SELECT UserID, Username FROM SEC_User WHERE UserID = ?`
  )
    .bind(userId)
    .first<{ UserID: number; Username: string }>()

  if (!current) {
    return c.json({ error: 'User not found' }, 404)
  }

  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const randomBytes = crypto.getRandomValues(new Uint8Array(12))
  const plainCode = Array.from(randomBytes)
    .map((b) => chars[b % chars.length])
    .join('')

  const recoveryCodeHash = await hashSecret(plainCode)
  const actorId = c.get('userId') ?? null

  await c.env.DB.prepare(
    `UPDATE SEC_User
     SET RecoveryCodeHash = ?,
         Modified = datetime('now'),
         ModifiedByUserID = ?
     WHERE UserID = ?`
  )
    .bind(recoveryCodeHash, actorId, userId)
    .run()

  return c.json({
    data: { plainCode },
    message: 'Save this code immediately - it will not be shown again',
  })
})

// ── DELETE /api/super-admin/users/:id (Delete - respects ON DELETE RESTRICT) ──
users.delete('/:id', async (c) => {
  const userId = parsePositiveId(c.req.param('id'))
  if (!userId) {
    return c.json({ error: 'Invalid user ID' }, 400)
  }

  const current = await c.env.DB.prepare(
    `SELECT UserID, Username FROM SEC_User WHERE UserID = ?`
  )
    .bind(userId)
    .first<{ UserID: number; Username: string }>()

  if (!current) {
    return c.json({ error: 'User not found' }, 404)
  }

  if (current.UserID === 1 || current.Username.toLowerCase() === 'superadmin') {
    return c.json({ error: 'Core SuperAdmin user cannot be deleted' }, 400)
  }

  const refs = await c.env.DB.prepare(
    `SELECT
       (SELECT COUNT(*) FROM SEC_Role WHERE CreatedByUserID = ? OR ModifiedByUserID = ?) AS roleAuditRefs,
       (SELECT COUNT(*) FROM SHP_Client WHERE CreatedByUserID = ? OR ModifiedByUserID = ?) AS clientAuditRefs,
       (SELECT COUNT(*) FROM ORD_Order WHERE CompletedByUserID = ? OR CreatedByUserID = ? OR ModifiedByUserID = ?) AS orderAuditRefs`
  )
    .bind(userId, userId, userId, userId, userId, userId, userId)
    .first<{ roleAuditRefs: number; clientAuditRefs: number; orderAuditRefs: number }>()

  const totalRefs = (refs?.roleAuditRefs ?? 0) + (refs?.clientAuditRefs ?? 0) + (refs?.orderAuditRefs ?? 0)
  if (totalRefs > 0) {
    return c.json(
      {
        error: `Cannot delete user "${current.Username}" because records in the database reference it in audit logs. Deactivate it instead.`,
        canDeactivate: true,
      },
      409
    )
  }

  await c.env.DB.batch([
    c.env.DB.prepare(`DELETE FROM SEC_UserRole WHERE UserID = ?`).bind(userId),
    c.env.DB.prepare(`DELETE FROM SEC_User WHERE UserID = ?`).bind(userId),
  ])

  return c.json({ message: `User "${current.Username}" deleted permanently` })
})

export default users
