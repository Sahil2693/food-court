import { createMiddleware } from 'hono/factory'
import { getCookie, setCookie, deleteCookie } from 'hono/cookie'
import { SignJWT, jwtVerify } from 'jose'
import type { AppBindings, AuthUser, PermissionMap } from '../types'

const AUTH_COOKIE_NAME = 'qr_auth_token'

function getJwtKey(secret: string | undefined): Uint8Array {
  return new TextEncoder().encode(secret || 'dev-secret-change-in-production')
}

export async function signAuthJwt(
  payload: {
    userId: number
    clientId: number | null
    tokenVersion: number
    roles: string[]
    roleIds: number[]
    permissions: PermissionMap
  },
  secret: string | undefined
): Promise<string> {
  return new SignJWT(payload as unknown as Record<string, unknown>)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(getJwtKey(secret))
}

export function setAuthCookie(c: Parameters<typeof setCookie>[0], token: string, isProd: boolean) {
  setCookie(c, AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'Lax',
    secure: isProd,
    path: '/',
    maxAge: 60 * 60 * 24 * 7,
  })
}

export function clearAuthCookie(c: Parameters<typeof deleteCookie>[0]) {
  deleteCookie(c, AUTH_COOKIE_NAME, { path: '/' })
}

export async function loadUserPermissions(db: D1Database, userId: number): Promise<{
  roles: string[]
  roleIds: number[]
  permissions: PermissionMap
}> {
  const { results: roleRows } = await db
    .prepare(
      `SELECT r.RoleID, r.RoleName
       FROM SEC_UserRole ur
       JOIN SEC_Role r ON r.RoleID = ur.RoleID
       WHERE ur.UserID = ? AND r.IsActive = 1
       ORDER BY r.RoleID ASC`
    )
    .bind(userId)
    .all<{ RoleID: number; RoleName: string }>()

  const roles = roleRows.map((r) => r.RoleName)
  const roleIds = roleRows.map((r) => r.RoleID)

  if (roleIds.length === 0) {
    return { roles: [], roleIds: [], permissions: {} }
  }

  const placeholders = roleIds.map(() => '?').join(',')

  // Effective permissions: pages active in SEC_RolePage AND SEC_Page,
  // with SEC_RolePageOperation.IsAllowed = 1 and SEC_Operation.IsActive = 1
  const { results: permRows } = await db
    .prepare(
      `SELECT DISTINCT p.PageName, o.OperationKey
       FROM SEC_RolePage rp
       JOIN SEC_Page p ON p.PageID = rp.PageID AND p.IsActive = 1
       JOIN SEC_RolePageOperation rpo ON rpo.RoleID = rp.RoleID AND rpo.PageID = rp.PageID AND rpo.IsAllowed = 1
       JOIN SEC_PageOperation po ON po.PageID = rp.PageID AND po.OperationID = rpo.OperationID AND po.IsActive = 1
       JOIN SEC_Operation o ON o.OperationID = po.OperationID AND o.IsActive = 1
       WHERE rp.RoleID IN (${placeholders}) AND rp.IsActive = 1`
    )
    .bind(...roleIds)
    .all<{ PageName: string; OperationKey: string }>()

  const permissions: PermissionMap = {}
  for (const row of permRows) {
    if (!permissions[row.PageName]) permissions[row.PageName] = []
    if (!permissions[row.PageName].includes(row.OperationKey)) {
      permissions[row.PageName].push(row.OperationKey)
    }
  }

  return { roles, roleIds, permissions }
}

// Authenticates user from cookie or Bearer header and verifies live TokenVersion + IsActive
export const requireAuth = createMiddleware<AppBindings>(async (c, next) => {
  const authHeader = c.req.header('Authorization')
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null
  const token = bearerToken || getCookie(c, AUTH_COOKIE_NAME)

  if (!token) {
    return c.json({ error: 'Authentication required' }, 401)
  }

  try {
    const { payload } = await jwtVerify(token, getJwtKey(c.env.JWT_SECRET))
    const userId = Number(payload.userId)
    const tokenVersion = Number(payload.tokenVersion)

    if (!Number.isInteger(userId) || userId <= 0) {
      return c.json({ error: 'Invalid session token' }, 401)
    }

    const userRow = await c.env.DB.prepare(
      `SELECT u.UserID, u.ClientID, u.Username, u.FullName, u.PreferredLanguageCode, u.TokenVersion, u.IsActive,
              cl.IsActive AS ClientIsActive, cl.PlanType, cl.ExpiresAt
       FROM SEC_User u
       LEFT JOIN SHP_Client cl ON cl.ClientID = u.ClientID
       WHERE u.UserID = ?`
    )
      .bind(userId)
      .first<{
        UserID: number
        ClientID: number | null
        Username: string
        FullName: string
        PreferredLanguageCode: string
        TokenVersion: number
        IsActive: number
        ClientIsActive: number | null
      }>()

    if (!userRow || userRow.IsActive !== 1 || userRow.TokenVersion !== tokenVersion) {
      clearAuthCookie(c)
      return c.json({ error: 'Session expired or revoked. Please log in again.' }, 401)
    }

    if (userRow.ClientID !== null && userRow.ClientIsActive !== 1) {
      return c.json({ error: 'This shop account is currently inactive. Contact platform admin.' }, 403)
    }

    const roles = Array.isArray(payload.roles) ? (payload.roles as string[]) : []
    const roleIds = Array.isArray(payload.roleIds) ? (payload.roleIds as number[]) : []
    const permissions = (payload.permissions && typeof payload.permissions === 'object'
      ? payload.permissions
      : {}) as PermissionMap

    const authUser: AuthUser = {
      userId: userRow.UserID,
      clientId: userRow.ClientID,
      username: userRow.Username,
      fullName: userRow.FullName,
      preferredLanguageCode: userRow.PreferredLanguageCode,
      roles,
      roleIds,
      tokenVersion: userRow.TokenVersion,
      isSuperAdmin: userRow.ClientID === null && roles.includes('SuperAdmin'),
      permissions,
    }

    c.set('userId', authUser.userId)
    c.set('clientId', authUser.clientId)
    c.set('roles', authUser.roles)
    c.set('authUser', authUser)

    await next()
  } catch {
    return c.json({ error: 'Invalid or expired authentication token' }, 401)
  }
})

export const requireSuperAdmin = createMiddleware<AppBindings>(async (c, next) => {
  const auth = c.get('authUser')
  if (!auth || !auth.isSuperAdmin) {
    return c.json({ error: 'SuperAdmin access required' }, 403)
  }
  await next()
})

export const requireClientUser = createMiddleware<AppBindings>(async (c, next) => {
  const auth = c.get('authUser')
  if (!auth || auth.clientId === null) {
    return c.json({ error: 'Shop user account required (ClientID missing)' }, 403)
  }
  await next()
})

export function requirePermission(pageName: string, operationKey: string) {
  return createMiddleware<AppBindings>(async (c, next) => {
    const auth = c.get('authUser')
    if (!auth) {
      return c.json({ error: 'Authentication required' }, 401)
    }
    if (auth.isSuperAdmin) {
      await next()
      return
    }
    if (auth.roleIds.length === 0) {
      return c.json({ error: `Permission denied: ${operationKey} on ${pageName}` }, 403)
    }

    const placeholders = auth.roleIds.map(() => '?').join(',')
    const allowed = await c.env.DB.prepare(
      `SELECT 1 AS ok
       FROM SEC_RolePage rp
       JOIN SEC_Page p ON p.PageID = rp.PageID AND p.IsActive = 1
       JOIN SEC_RolePageOperation rpo ON rpo.RoleID = rp.RoleID AND rpo.PageID = rp.PageID AND rpo.IsAllowed = 1
       JOIN SEC_PageOperation po ON po.PageID = rp.PageID AND po.OperationID = rpo.OperationID AND po.IsActive = 1
       JOIN SEC_Operation o ON o.OperationID = po.OperationID AND o.IsActive = 1
       WHERE rp.RoleID IN (${placeholders})
         AND rp.IsActive = 1
         AND p.PageName = ?
         AND o.OperationKey = ?
       LIMIT 1`
    )
      .bind(...auth.roleIds, pageName, operationKey)
      .first<{ ok: number }>()

    if (!allowed) {
      return c.json(
        { error: `Permission denied: ${operationKey} on ${pageName}` },
        403
      )
    }
    await next()
  })
}
