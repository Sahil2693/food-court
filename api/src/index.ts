import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { logger } from 'hono/logger'
import { prettyJSON } from 'hono/pretty-json'
import type { AppBindings } from './types'
import { requireAuth, requireSuperAdmin } from './middleware/auth'

// Core Auth & Public Customer Routes
import authRoutes from './routes/auth'
import publicRoutes from './routes/public'

// Owner & Staff Operational Routes
import ownerDashboardRoutes from './routes/owner/dashboard'
import ownerOrderRoutes from './routes/owner/orders'
import ownerInventoryRoutes from './routes/owner/inventory'
import ownerMenuRoutes from './routes/owner/menu'
import ownerExpenseRoutes from './routes/owner/expenses'
import ownerDayEndRoutes from './routes/owner/day-end'
import ownerReportRoutes from './routes/owner/reports'
import ownerSettingsRoutes from './routes/owner/settings'
import ownerStaffRoutes from './routes/owner/staff'

// SuperAdmin Routes
import roleRoutes from './routes/super-admin/roles'
import moduleRoutes from './routes/super-admin/modules'
import subModuleRoutes from './routes/super-admin/submodules'
import operationRoutes from './routes/super-admin/operations'
import pageRoutes from './routes/super-admin/pages'
import pageOperationRoutes from './routes/super-admin/page-operations'
import rolePageRoutes from './routes/super-admin/role-pages'
import rolePageOperationRoutes from './routes/super-admin/role-page-operations'
import menuRoutes from './routes/super-admin/menus'
import userRoutes from './routes/super-admin/users'
import clientRoutes from './routes/super-admin/clients'
import languageRoutes from './routes/super-admin/languages'

const app = new Hono<AppBindings>()

// ── Global middleware ─────────────────────────────────────────────────────────
app.use('*', logger())
app.use('*', prettyJSON())
app.use(
  '/api/*',
  cors({
    origin: ['http://localhost:5173', 'http://localhost:8787'],
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
  })
)

// ── Health check ──────────────────────────────────────────────────────────────
app.get('/api/health', (c) => {
  return c.json({
    status: 'ok',
    env: c.env.APP_ENV,
    timestamp: new Date().toISOString(),
  })
})

app.get('/api/health/db', async (c) => {
  try {
    const result = await c.env.DB.prepare(`SELECT COUNT(*) as count FROM LOC_Language`).first<{ count: number }>()
    return c.json({ status: 'ok', languages: result?.count ?? 0 })
  } catch (err) {
    return c.json({ status: 'error', message: String(err) }, 500)
  }
})

// ── Auth & Public Customer Storefront ─────────────────────────────────────────
app.route('/api/auth', authRoutes)
app.route('/api/public', publicRoutes)

// ── Owner & Staff Routes (Authenticated, ClientID-scoped + RBAC guarded) ──────
app.use('/api/owner/*', requireAuth)
app.route('/api/owner/dashboard', ownerDashboardRoutes)
app.route('/api/owner/orders', ownerOrderRoutes)
app.route('/api/owner/inventory', ownerInventoryRoutes)
app.route('/api/owner/menu', ownerMenuRoutes)
app.route('/api/owner/expenses', ownerExpenseRoutes)
app.route('/api/owner/day-end', ownerDayEndRoutes)
app.route('/api/owner/reports', ownerReportRoutes)
app.route('/api/owner/settings', ownerSettingsRoutes)
app.route('/api/owner/staff', ownerStaffRoutes)

// ── SuperAdmin Security, Tenants & Languages Routes (SuperAdmin-only) ─────────
app.use('/api/super-admin/*', requireAuth, requireSuperAdmin)
app.route('/api/super-admin/roles', roleRoutes)
app.route('/api/super-admin/modules', moduleRoutes)
app.route('/api/super-admin/submodules', subModuleRoutes)
app.route('/api/super-admin/operations', operationRoutes)
app.route('/api/super-admin/pages', pageRoutes)
app.route('/api/super-admin/page-operations', pageOperationRoutes)
app.route('/api/super-admin/role-pages', rolePageRoutes)
app.route('/api/super-admin/role-page-operations', rolePageOperationRoutes)
app.route('/api/super-admin/menus', menuRoutes)
app.route('/api/super-admin/users', userRoutes)
app.route('/api/super-admin/clients', clientRoutes)
app.route('/api/super-admin/languages', languageRoutes)

// ── Fallback: serve React SPA for all non-API routes ─────────────────────────
app.get('*', async (c) => {
  return c.env.ASSETS.fetch(c.req.raw)
})

export default app
