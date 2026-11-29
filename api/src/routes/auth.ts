import { Hono } from 'hono'
import { z } from 'zod'
import type { AppBindings } from '../types'
import { hashSecret, verifySecret } from '../lib/crypto'
import {
  clearAuthCookie,
  loadUserPermissions,
  requireAuth,
  setAuthCookie,
  signAuthJwt,
} from '../middleware/auth'

const auth = new Hono<AppBindings>()

const loginSchema = z.object({
  username: z.string().trim().min(1, 'Username is required'),
  password: z.string().min(1, 'Password is required'),
})

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters').max(128),
})

const recoverWithCodeSchema = z.object({
  username: z.string().trim().min(1, 'Username is required'),
  recoveryCode: z.string().trim().min(4, 'Recovery code is required'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters').max(128),
})

const resetWithTokenSchema = z.object({
  token: z.string().trim().min(6, 'Reset token is required'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters').max(128),
})

// ── POST /api/auth/login ─────────────────────────────────────────────────────
auth.post('/login', async (c) => {
  const body = await c.req.json().catch(() => null)
  const parsed = loginSchema.safeParse(body)
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid credentials' }, 400)
  }

  const { username, password } = parsed.data

  const user = await c.env.DB.prepare(
    `SELECT u.UserID, u.ClientID, u.Username, u.FullName, u.PreferredLanguageCode,
            u.PasswordHash, u.TokenVersion, u.FailedLoginAttempts, u.LockedUntil, u.IsActive,
            cl.Slug AS ClientSlug, cl.PlanType, cl.IsActive AS ClientIsActive
     FROM SEC_User u
     LEFT JOIN SHP_Client cl ON cl.ClientID = u.ClientID
     WHERE LOWER(u.Username) = LOWER(?)`
  )
    .bind(username)
    .first<{
      UserID: number
      ClientID: number | null
      Username: string
      FullName: string
      PreferredLanguageCode: string
      PasswordHash: string
      TokenVersion: number
      FailedLoginAttempts: number
      LockedUntil: string | null
      IsActive: number
      ClientSlug: string | null
      PlanType: string | null
      ClientIsActive: number | null
    }>()

  if (!user) {
    return c.json({ error: 'Invalid username or password' }, 401)
  }

  if (user.IsActive !== 1) {
    return c.json({ error: 'This user account is deactivated' }, 403)
  }

  if (user.ClientID !== null && user.ClientIsActive !== 1) {
    return c.json({ error: 'This shop is currently deactivated by the platform admin' }, 403)
  }

  // Check lockout window
  if (user.LockedUntil) {
    const lockUntilMs = Date.parse(user.LockedUntil.replace(' ', 'T') + (user.LockedUntil.endsWith('Z') ? '' : 'Z'))
    if (!Number.isNaN(lockUntilMs) && lockUntilMs > Date.now()) {
      const minsLeft = Math.max(1, Math.ceil((lockUntilMs - Date.now()) / 60000))
      return c.json({ error: `Account temporarily locked. Try again in ${minsLeft} minute(s).` }, 423)
    }
  }

  const valid = await verifySecret(password, user.PasswordHash)
  if (!valid) {
    const nextAttempts = (user.FailedLoginAttempts ?? 0) + 1
    const lockSql =
      nextAttempts >= 5
        ? `LockedUntil = datetime('now', '+15 minutes')`
        : `LockedUntil = NULL`

    await c.env.DB.prepare(
      `UPDATE SEC_User
       SET FailedLoginAttempts = ?, ${lockSql}, Modified = datetime('now')
       WHERE UserID = ?`
    )
      .bind(nextAttempts, user.UserID)
      .run()

    if (nextAttempts >= 5) {
      return c.json({ error: 'Too many failed attempts. Account locked for 15 minutes.' }, 423)
    }
    return c.json({ error: 'Invalid username or password' }, 401)
  }

  // Reset failed attempt counter on success
  await c.env.DB.prepare(
    `UPDATE SEC_User
     SET FailedLoginAttempts = 0, LockedUntil = NULL, Modified = datetime('now')
     WHERE UserID = ?`
  )
    .bind(user.UserID)
    .run()

  const { roles, roleIds, permissions } = await loadUserPermissions(c.env.DB, user.UserID)

  const token = await signAuthJwt(
    {
      userId: user.UserID,
      clientId: user.ClientID,
      tokenVersion: user.TokenVersion,
      roles,
      roleIds,
      permissions,
    },
    c.env.JWT_SECRET
  )

  setAuthCookie(c, token, c.env.APP_ENV === 'production')

  return c.json({
    data: {
      user: {
        userId: user.UserID,
        clientId: user.ClientID,
        clientSlug: user.ClientSlug,
        planType: user.PlanType,
        username: user.Username,
        fullName: user.FullName,
        preferredLanguageCode: user.PreferredLanguageCode,
        roles,
        isSuperAdmin: user.ClientID === null && roles.includes('SuperAdmin'),
      },
      permissions,
    },
    message: 'Signed in successfully',
  })
})

// ── POST /api/auth/logout ────────────────────────────────────────────────────
auth.post('/logout', (c) => {
  clearAuthCookie(c)
  return c.json({ message: 'Signed out' })
})

// ── GET /api/auth/me (SelectMenuPermissionByUserID + permissions + shop info) ─
auth.get('/me', requireAuth, async (c) => {
  const authUser = c.get('authUser')!

  // Freshly query role-filtered SEC_Menu so sidebar immediately reflects RBAC updates
  let menus: Array<{
    MenuID: number
    ModuleID: number | null
    ModuleLabel: string | null
    SubModuleID: number | null
    SubModuleLabel: string | null
    ParentMenuID: number | null
    PageID: number | null
    PageName: string | null
    PageURL: string | null
    MenuName: string
    DisplayName: string
    IconClassName: string | null
    Sequence: number
    IsDeveloperMenu: number
  }> = []

  if (authUser.roleIds.length > 0) {
    const placeholders = authUser.roleIds.map(() => '?').join(',')
    const { results } = await c.env.DB.prepare(
      `SELECT DISTINCT
         m.MenuID,
         m.ModuleID,
         mod.Label AS ModuleLabel,
         m.SubModuleID,
         sm.Label AS SubModuleLabel,
         m.ParentMenuID,
         m.PageID,
         p.PageName,
         p.PageURL,
         m.MenuName,
         m.DisplayName,
         m.IconClassName,
         m.Sequence,
         m.IsDeveloperMenu
       FROM SEC_Menu m
       LEFT JOIN SEC_Module mod ON mod.ModuleID = m.ModuleID
       LEFT JOIN SEC_SubModule sm ON sm.SubModuleID = m.SubModuleID
       JOIN SEC_Page p ON p.PageID = m.PageID AND p.IsActive = 1
       JOIN SEC_RolePage rp ON rp.PageID = p.PageID AND rp.IsActive = 1 AND rp.RoleID IN (${placeholders})
       WHERE m.IsActive = 1
       ORDER BY m.Sequence ASC, m.MenuID ASC`
    )
      .bind(...authUser.roleIds)
      .all<typeof menus[number]>()
    // SuperAdmin (clientId === null) only navigates /super-admin/* portals; /owner/* routes require a bound ClientID
    menus = authUser.clientId === null
      ? results.filter((m) => !m.PageURL?.startsWith('/owner/'))
      : results
  }

  let shop: {
    ClientID: number
    Slug: string
    PlanType: string
    DefaultLanguageCode: string
    BusinessName: string | null
    CurrencySymbol: string | null
    Timezone: string | null
    AccentColor: string | null
    Monogram: string | null
  } | null = null

  if (authUser.clientId !== null) {
    shop = await c.env.DB.prepare(
      `SELECT cl.ClientID, cl.Slug, cl.PlanType, cl.DefaultLanguageCode,
              COALESCE(tr.BusinessName, trDef.BusinessName, cl.Slug) AS BusinessName,
              st.CurrencySymbol, st.Timezone, st.AccentColor, st.Monogram
       FROM SHP_Client cl
       LEFT JOIN SHP_Settings st ON st.ClientID = cl.ClientID
       LEFT JOIN SHP_ClientTranslation tr ON tr.ClientID = cl.ClientID AND tr.LanguageCode = ?
       LEFT JOIN SHP_ClientTranslation trDef ON trDef.ClientID = cl.ClientID AND trDef.LanguageCode = cl.DefaultLanguageCode
       WHERE cl.ClientID = ?`
    )
      .bind(authUser.preferredLanguageCode, authUser.clientId)
      .first<typeof shop>()
  }

  return c.json({
    data: {
      user: {
        userId: authUser.userId,
        clientId: authUser.clientId,
        username: authUser.username,
        fullName: authUser.fullName,
        preferredLanguageCode: authUser.preferredLanguageCode,
        roles: authUser.roles,
        isSuperAdmin: authUser.isSuperAdmin,
      },
      shop,
      menus,
      permissions: authUser.permissions,
    },
  })
})

// ── POST /api/auth/change-password ───────────────────────────────────────────
auth.post('/change-password', requireAuth, async (c) => {
  const authUser = c.get('authUser')!
  const body = await c.req.json().catch(() => null)
  const parsed = changePasswordSchema.safeParse(body)
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' }, 400)
  }

  const row = await c.env.DB.prepare(`SELECT PasswordHash FROM SEC_User WHERE UserID = ?`)
    .bind(authUser.userId)
    .first<{ PasswordHash: string }>()

  if (!row || !(await verifySecret(parsed.data.currentPassword, row.PasswordHash))) {
    return c.json({ error: 'Current password is incorrect' }, 400)
  }

  const nextHash = await hashSecret(parsed.data.newPassword)
  await c.env.DB.prepare(
    `UPDATE SEC_User
     SET PasswordHash = ?, TokenVersion = TokenVersion + 1, Modified = datetime('now'), ModifiedByUserID = ?
     WHERE UserID = ?`
  )
    .bind(nextHash, authUser.userId, authUser.userId)
    .run()

  // Re-issue fresh cookie so current user stays logged in while other sessions revoke
  const { roles, roleIds, permissions } = await loadUserPermissions(c.env.DB, authUser.userId)
  const freshUser = await c.env.DB.prepare(`SELECT TokenVersion FROM SEC_User WHERE UserID = ?`)
    .bind(authUser.userId)
    .first<{ TokenVersion: number }>()

  const newToken = await signAuthJwt(
    {
      userId: authUser.userId,
      clientId: authUser.clientId,
      tokenVersion: freshUser?.TokenVersion ?? authUser.tokenVersion + 1,
      roles,
      roleIds,
      permissions,
    },
    c.env.JWT_SECRET
  )
  setAuthCookie(c, newToken, c.env.APP_ENV === 'production')

  return c.json({ message: 'Password updated successfully' })
})

// ── POST /api/auth/recover-with-code (Offline Recovery Code, Zero Email) ─────
auth.post('/recover-with-code', async (c) => {
  const body = await c.req.json().catch(() => null)
  const parsed = recoverWithCodeSchema.safeParse(body)
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid recovery details' }, 400)
  }

  const user = await c.env.DB.prepare(
    `SELECT UserID, RecoveryCodeHash, IsActive FROM SEC_User WHERE LOWER(Username) = LOWER(?)`
  )
    .bind(parsed.data.username)
    .first<{ UserID: number; RecoveryCodeHash: string | null; IsActive: number }>()

  if (!user || user.IsActive !== 1) {
    return c.json({ error: 'Invalid username or recovery code' }, 400)
  }

  const ok = await verifySecret(parsed.data.recoveryCode.toUpperCase(), user.RecoveryCodeHash)
  if (!ok) {
    return c.json({ error: 'Invalid username or recovery code' }, 400)
  }

  const newHash = await hashSecret(parsed.data.newPassword)
  await c.env.DB.prepare(
    `UPDATE SEC_User
     SET PasswordHash = ?, FailedLoginAttempts = 0, LockedUntil = NULL,
         TokenVersion = TokenVersion + 1, Modified = datetime('now'), ModifiedByUserID = ?
     WHERE UserID = ?`
  )
    .bind(newHash, user.UserID, user.UserID)
    .run()

  return c.json({ message: 'Password reset using recovery code. You may now sign in.' })
})

// ── POST /api/auth/reset-with-token (WhatsApp-shared one-time reset token) ───
auth.post('/reset-with-token', async (c) => {
  const body = await c.req.json().catch(() => null)
  const parsed = resetWithTokenSchema.safeParse(body)
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid reset link' }, 400)
  }

  // Reset tokens are issued as "<userId>.<secret>" so lookup is O(1) and hash-verified
  const rawToken = parsed.data.token
  const dotIdx = rawToken.indexOf('.')
  if (dotIdx <= 0) {
    return c.json({ error: 'Invalid reset token format' }, 400)
  }

  const userId = Number(rawToken.slice(0, dotIdx))
  const secretPart = rawToken.slice(dotIdx + 1)
  if (!Number.isInteger(userId) || userId <= 0 || !secretPart) {
    return c.json({ error: 'Invalid reset token' }, 400)
  }

  const user = await c.env.DB.prepare(
    `SELECT UserID, ResetTokenHash, ResetExpiresAt, IsActive FROM SEC_User WHERE UserID = ?`
  )
    .bind(userId)
    .first<{ UserID: number; ResetTokenHash: string | null; ResetExpiresAt: string | null; IsActive: number }>()

  if (!user || user.IsActive !== 1 || !user.ResetTokenHash || !user.ResetExpiresAt) {
    return c.json({ error: 'Reset link is invalid or already used' }, 400)
  }

  const expMs = Date.parse(user.ResetExpiresAt.replace(' ', 'T') + (user.ResetExpiresAt.endsWith('Z') ? '' : 'Z'))
  if (Number.isNaN(expMs) || expMs < Date.now()) {
    return c.json({ error: 'Reset link has expired. Ask your Owner/Admin for a new link.' }, 400)
  }

  const valid = await verifySecret(secretPart, user.ResetTokenHash)
  if (!valid) {
    return c.json({ error: 'Reset link is invalid' }, 400)
  }

  const newHash = await hashSecret(parsed.data.newPassword)
  await c.env.DB.prepare(
    `UPDATE SEC_User
     SET PasswordHash = ?, ResetTokenHash = NULL, ResetExpiresAt = NULL,
         FailedLoginAttempts = 0, LockedUntil = NULL,
         TokenVersion = TokenVersion + 1, Modified = datetime('now'), ModifiedByUserID = ?
     WHERE UserID = ?`
  )
    .bind(newHash, user.UserID, user.UserID)
    .run()

  return c.json({ message: 'Password reset successfully. Please sign in with your new password.' })
})

export default auth
