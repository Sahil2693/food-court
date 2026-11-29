import { create } from 'zustand'
import { api } from '@/lib/api'

export type AuthUserInfo = {
  userId: number
  clientId: number | null
  username: string
  fullName: string
  preferredLanguageCode: string
  roles: string[]
  isSuperAdmin: boolean
}

export type AuthShopInfo = {
  ClientID: number
  Slug: string
  PlanType: string
  DefaultLanguageCode: string
  BusinessName: string | null
  CurrencySymbol: string | null
  Timezone: string | null
  AccentColor: string | null
  Monogram: string | null
}

export type DynamicMenuItem = {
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
}

type AuthState = {
  user: AuthUserInfo | null
  shop: AuthShopInfo | null
  menus: DynamicMenuItem[]
  permissions: Record<string, string[]>
  initialized: boolean
  loading: boolean
  fetchMe: () => Promise<AuthUserInfo | null>
  login: (username: string, password: string) => Promise<AuthUserInfo>
  logout: () => Promise<void>
  hasPermission: (pageName: string, operationKey?: string) => boolean
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  shop: null,
  menus: [],
  permissions: {},
  initialized: false,
  loading: false,

  fetchMe: async () => {
    set({ loading: true })
    try {
      const res = await api.get<{
        data: {
          user: AuthUserInfo
          shop: AuthShopInfo | null
          menus: DynamicMenuItem[]
          permissions: Record<string, string[]>
        }
      }>('/auth/me')
      const { user, shop, menus, permissions } = res.data.data
      set({ user, shop, menus, permissions, initialized: true, loading: false })
      return user
    } catch {
      set({ user: null, shop: null, menus: [], permissions: {}, initialized: true, loading: false })
      return null
    }
  },

  login: async (username: string, password: string) => {
    await api.post('/auth/login', { username, password })
    const user = await get().fetchMe()
    if (!user) throw new Error('Failed to load user session')
    return user
  },

  logout: async () => {
    try {
      await api.post('/auth/logout')
    } finally {
      set({ user: null, shop: null, menus: [], permissions: {}, initialized: true })
    }
  },

  hasPermission: (pageName: string, operationKey = 'SelectPage') => {
    const { user, permissions } = get()
    if (!user) return false
    if (user.isSuperAdmin) return true
    const ops = permissions[pageName]
    return Array.isArray(ops) && ops.includes(operationKey)
  },
}))
