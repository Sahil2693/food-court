import { Hono } from 'hono'
import { z } from 'zod'
import type { AppBindings } from '../../types'
import { requireClientUser, requirePermission } from '../../middleware/auth'
import { generateSafeCode, hashSecret } from '../../lib/crypto'
import { normalizeText, parsePositiveId, toDbFlag } from '../../lib/shop-context'

const staff = new Hono<AppBindings>()

staff.use('*', requireClientUser)

const createStaffSchema = z.object({
  Username: z.string().trim().min(3).max(80),
  FullName: z.string().trim().min(2).max(100),
  Email: z.string().trim().email().optional().nullable().or(z.literal('')),
  PreferredLanguageCode: z.string().trim().min(2).max(10).default('en'),
  Password: z.string().min(8).max(128),
  IsActive: z.union([z.literal(0), z.literal(1), z.boolean()]).optional().default(1),
})

const updateStaffSchema = z.object({
  FullName: z.string().trim().min(2).max(100),
  Email: z.string().trim().email().optional().nullable().or(z.literal('')),
  PreferredLanguageCode: z.string().trim().min(2).max(10).default('en'),
  Password: z.string().min(8).max(128).optional().nullable().or(z.literal('')),
  IsActive: z.union([z.literal(0), z.literal(1), z.boolean()]).optional().default(1),
})

// ── GET /api/owner/staff ─────────────────────────────────────────────────────
staff.get('/', requirePermission('User_List', 'SelectPage'), async (c) => {
  const clientId = c.get('authUser')!.clientId!

  const { results } = await c.env.DB.prepare(
    `SELECT u.UserID, u.ClientID, u.Username, u.Email, u.FullName,
            u.PreferredLanguageCode, u.IsActive, u.FailedLoginAttempts, u.LockedUntil,
            u.Created, u.Modified,
            GROUP_CONCAT(r.RoleName, ', ') AS RoleNames
     FROM SEC_User u
     LEFT JOIN SEC_UserRole ur ON ur.UserID = u.UserID
     LEFT JOIN SEC_Role r ON r.RoleID = ur.RoleID
     WHERE u.ClientID = ?
     GROUP BY u.UserID
     ORDER BY u.UserID ASC`
  )
    .bind(clientId)
    .all()

  return c.json({ data: results })
})

// ── POST /api/owner/staff (Creates a Staff user strictly bound to ClientID) ──
staff.post('/', requirePermission('User_List', 'Insert'), async (c) => {
  const auth = c.get('authUser')!
  const clientId = auth.clientId!
  const body = await c.req.json().catch(() => null)
  const parsed = createStaffSchema.safeParse(body)
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid staff input' }, 400)

  const d = parsed.data
  const dup = await c.env.DB.prepare(`SELECT UserID FROM SEC_User WHERE LOWER(Username) = LOWER(?)`)
    .bind(d.Username)
    .first()
  if (dup) return c.json({ error: `Username "${d.Username}" is already taken` }, 409)

  const staffRole = await c.env.DB.prepare(
    `SELECT RoleID FROM SEC_Role WHERE LOWER(RoleName) = 'staff' AND IsActive = 1`
  ).first<{ RoleID: number }>()
  if (!staffRole) return c.json({ error: 'Staff role is not configured' }, 500)

  const pwHash = await hashSecret(d.Password)
  const recoveryCode = generateSafeCode(12)
  const recoveryHash = await hashSecret(recoveryCode)

  const res = await c.env.DB.prepare(
    `INSERT INTO SEC_User (
       ClientID, Username, Email, FullName, PreferredLanguageCode,
       PasswordHash, RecoveryCodeHash, IsActive, CreatedByUserID
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      clientId,
      d.Username,
      normalizeText(d.Email),
      d.FullName,
      d.PreferredLanguageCode,
      pwHash,
      recoveryHash,
      toDbFlag(d.IsActive, 1),
      auth.userId
    )
    .run()

  const newUserId = Number(res.meta.last_row_id)
  await c.env.DB.prepare(
    `INSERT INTO SEC_UserRole (UserID, RoleID, CreatedByUserID) VALUES (?, ?, ?)`
  )
    .bind(newUserId, staffRole.RoleID, auth.userId)
    .run()

  return c.json(
    {
      data: { UserID: newUserId, recoveryCode },
      message: 'Staff login created. Save their offline recovery code now.',
    },
    201
  )
})

// ── PUT /api/owner/staff/:id ─────────────────────────────────────────────────
staff.put('/:id', requirePermission('User_List', 'Update'), async (c) => {
  const auth = c.get('authUser')!
  const clientId = auth.clientId!
  const targetId = parsePositiveId(c.req.param('id'))
  if (!targetId) return c.json({ error: 'Invalid user ID' }, 400)

  const body = await c.req.json().catch(() => null)
  const parsed = updateStaffSchema.safeParse(body)
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' }, 400)

  const target = await c.env.DB.prepare(`SELECT UserID FROM SEC_User WHERE UserID = ? AND ClientID = ?`)
    .bind(targetId, clientId)
    .first()
  if (!target) return c.json({ error: 'User not found in this shop' }, 404)

  const d = parsed.data
  if (d.Password && d.Password.trim().length >= 8) {
    const pwHash = await hashSecret(d.Password.trim())
    await c.env.DB.prepare(
      `UPDATE SEC_User
       SET FullName = ?, Email = ?, PreferredLanguageCode = ?, PasswordHash = ?,
           IsActive = ?, TokenVersion = TokenVersion + 1, Modified = datetime('now'), ModifiedByUserID = ?
       WHERE UserID = ? AND ClientID = ?`
    )
      .bind(
        d.FullName,
        normalizeText(d.Email),
        d.PreferredLanguageCode,
        pwHash,
        toDbFlag(d.IsActive, 1),
        auth.userId,
        targetId,
        clientId
      )
      .run()
  } else {
    await c.env.DB.prepare(
      `UPDATE SEC_User
       SET FullName = ?, Email = ?, PreferredLanguageCode = ?, IsActive = ?,
           Modified = datetime('now'), ModifiedByUserID = ?
       WHERE UserID = ? AND ClientID = ?`
    )
      .bind(
        d.FullName,
        normalizeText(d.Email),
        d.PreferredLanguageCode,
        toDbFlag(d.IsActive, 1),
        auth.userId,
        targetId,
        clientId
      )
      .run()
  }

  return c.json({ message: 'Staff account updated' })
})

// ── PATCH /api/owner/staff/:id/status ────────────────────────────────────────
staff.patch('/:id/status', requirePermission('User_List', 'Update'), async (c) => {
  const auth = c.get('authUser')!
  const targetId = parsePositiveId(c.req.param('id'))
  if (!targetId) return c.json({ error: 'Invalid user ID' }, 400)
  if (targetId === auth.userId) return c.json({ error: 'You cannot deactivate your own active login' }, 400)

  const body = await c.req.json().catch(() => null)
  const parsed = z.object({ IsActive: z.union([z.literal(0), z.literal(1), z.boolean()]) }).safeParse(body)
  if (!parsed.success) return c.json({ error: 'IsActive flag required' }, 400)

  const flag = toDbFlag(parsed.data.IsActive, 1)
  const res = await c.env.DB.prepare(
    `UPDATE SEC_User
     SET IsActive = ?,
         TokenVersion = CASE WHEN ? = 0 THEN TokenVersion + 1 ELSE TokenVersion END,
         Modified = datetime('now'), ModifiedByUserID = ?
     WHERE UserID = ? AND ClientID = ?`
  )
    .bind(flag, flag, auth.userId, targetId, auth.clientId!)
    .run()

  if ((res.meta.changes ?? 0) === 0) return c.json({ error: 'Staff member not found' }, 404)
  return c.json({ message: flag === 1 ? 'Staff activated' : 'Staff deactivated & sessions revoked' })
})

// ── POST /api/owner/staff/:id/reset-token (24h WhatsApp Reset Link) ──────────
staff.post('/:id/reset-token', requirePermission('User_List', 'Update'), async (c) => {
  const auth = c.get('authUser')!
  const targetId = parsePositiveId(c.req.param('id'))
  if (!targetId) return c.json({ error: 'Invalid user ID' }, 400)

  const user = await c.env.DB.prepare(
    `SELECT UserID, Username, FullName FROM SEC_User WHERE UserID = ? AND ClientID = ?`
  )
    .bind(targetId, auth.clientId!)
    .first<{ UserID: number; Username: string; FullName: string }>()
  if (!user) return c.json({ error: 'User not found in this shop' }, 404)

  const secretPart = generateSafeCode(20)
  const tokenHash = await hashSecret(secretPart)
  const plainToken = `${user.UserID}.${secretPart}`

  await c.env.DB.prepare(
    `UPDATE SEC_User
     SET ResetTokenHash = ?, ResetExpiresAt = datetime('now', '+24 hours'),
         Modified = datetime('now'), ModifiedByUserID = ?
     WHERE UserID = ?`
  )
    .bind(tokenHash, auth.userId, user.UserID)
    .run()

  return c.json({
    data: {
      resetToken: plainToken,
      resetPath: `/reset-password?token=${encodeURIComponent(plainToken)}`,
      username: user.Username,
    },
    message: '24-hour WhatsApp reset link generated',
  })
})

// ── POST /api/owner/staff/:id/reset-recovery ─────────────────────────────────
staff.post('/:id/reset-recovery', requirePermission('User_List', 'Update'), async (c) => {
  const auth = c.get('authUser')!
  const targetId = parsePositiveId(c.req.param('id'))
  if (!targetId) return c.json({ error: 'Invalid user ID' }, 400)

  const plainCode = generateSafeCode(12)
  const hash = await hashSecret(plainCode)

  const res = await c.env.DB.prepare(
    `UPDATE SEC_User
     SET RecoveryCodeHash = ?, Modified = datetime('now'), ModifiedByUserID = ?
     WHERE UserID = ? AND ClientID = ?`
  )
    .bind(hash, auth.userId, targetId, auth.clientId!)
    .run()

  if ((res.meta.changes ?? 0) === 0) return c.json({ error: 'Staff member not found' }, 404)
  return c.json({
    data: { plainCode },
    message: 'New offline recovery code generated',
  })
})

export default staff
