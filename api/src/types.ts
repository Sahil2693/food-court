export type Env = {
  DB: D1Database
  ASSETS: Fetcher
  JWT_SECRET: string
  APP_ENV: string
}

export type PermissionMap = Record<string, string[]>

export type AuthUser = {
  userId: number
  clientId: number | null
  username: string
  fullName: string
  preferredLanguageCode: string
  roles: string[]
  roleIds: number[]
  tokenVersion: number
  isSuperAdmin: boolean
  permissions: PermissionMap
}

export type AppVariables = {
  userId?: number
  clientId?: number | null
  roles?: string[]
  authUser?: AuthUser
}

export type AppBindings = {
  Bindings: Env
  Variables: AppVariables
}
