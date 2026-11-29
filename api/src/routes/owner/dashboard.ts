import { Hono } from 'hono'
import { z } from 'zod'
import type { AppBindings } from '../../types'
import { requireClientUser, requirePermission } from '../../middleware/auth'
import { getShopClockAndCurrency, toDbFlag } from '../../lib/shop-context'

const dashboard = new Hono<AppBindings>()

dashboard.use('*', requireClientUser)

// ── GET /api/owner/dashboard ─────────────────────────────────────────────────
dashboard.get('/', requirePermission('Dashboard', 'SelectPage'), async (c) => {
  const auth = c.get('authUser')!
  const clientId = auth.clientId!
  const { shop, clock } = await getShopClockAndCurrency(c.env.DB, clientId)
  const lang = auth.preferredLanguageCode || shop?.DefaultLanguageCode || 'en'
  const defLang = shop?.DefaultLanguageCode || 'en'

  const branding = await c.env.DB.prepare(
    `SELECT st.Monogram, st.AccentColor,
            COALESCE(tReq.BusinessName, tDef.BusinessName, cl.Slug) AS BusinessName,
            COALESCE(tReq.Tagline, tDef.Tagline, '') AS Tagline
     FROM SHP_Client cl
     JOIN SHP_Settings st ON st.ClientID = cl.ClientID
     LEFT JOIN SHP_ClientTranslation tReq ON tReq.ClientID = cl.ClientID AND tReq.LanguageCode = ?
     LEFT JOIN SHP_ClientTranslation tDef ON tDef.ClientID = cl.ClientID AND tDef.LanguageCode = ?
     WHERE cl.ClientID = ?`
  )
    .bind(lang, defLang, clientId)
    .first<{
      Monogram: string | null
      AccentColor: string | null
      BusinessName: string | null
      Tagline: string | null
    }>()

  const summary = await c.env.DB.prepare(
    `SELECT
       COUNT(*) AS TotalOrders,
       SUM(CASE WHEN OrderStatus = 'pending' THEN 1 ELSE 0 END) AS PendingOrders,
       SUM(CASE WHEN OrderStatus = 'preparing' THEN 1 ELSE 0 END) AS PreparingOrders,
       SUM(CASE WHEN OrderStatus = 'completed' THEN 1 ELSE 0 END) AS CompletedOrders,
       SUM(CASE WHEN OrderStatus = 'cancelled' THEN 1 ELSE 0 END) AS CancelledOrders,
       COALESCE(SUM(CASE WHEN OrderStatus != 'cancelled' THEN TotalAmount ELSE 0 END), 0) AS TodaySales,
       COALESCE(SUM(CASE WHEN OrderStatus = 'completed' THEN TotalAmount ELSE 0 END), 0) AS CompletedRevenue
     FROM ORD_Order
     WHERE ClientID = ? AND OrderDate = ?`
  )
    .bind(clientId, clock.date)
    .first()

  const { results: lowStockItems } = await c.env.DB.prepare(
    `SELECT ing.IngredientID, ing.Unit, ing.CurrentStock, ing.MinThreshold, ing.AvgCostPerUnit,
            COALESCE(tReq.Name, tDef.Name, 'Ingredient') AS Name
     FROM INV_Ingredient ing
     LEFT JOIN INV_IngredientTranslation tReq ON tReq.IngredientID = ing.IngredientID AND tReq.LanguageCode = ?
     LEFT JOIN INV_IngredientTranslation tDef ON tDef.IngredientID = ing.IngredientID AND tDef.LanguageCode = ?
     WHERE ing.ClientID = ? AND ing.IsActive = 1 AND ing.CurrentStock <= ing.MinThreshold
     ORDER BY (ing.CurrentStock - ing.MinThreshold) ASC`
  )
    .bind(lang, defLang, clientId)
    .all()

  const { results: recentOrders } = await c.env.DB.prepare(
    `SELECT OrderID, OrderNumber, OrderStatus, PaymentMode, TotalAmount, TableOrNote, Created
     FROM ORD_Order
     WHERE ClientID = ? AND OrderDate = ?
     ORDER BY OrderID DESC
     LIMIT 8`
  )
    .bind(clientId, clock.date)
    .all()

  const expenseToday = await c.env.DB.prepare(
    `SELECT COALESCE(SUM(Amount), 0) AS TodayExpenses
     FROM EXP_Expense
     WHERE ClientID = ? AND ExpenseDate = ?`
  )
    .bind(clientId, clock.date)
    .first<{ TodayExpenses: number }>()

  return c.json({
    data: {
      localDate: clock.date,
      localTime: clock.time,
      shop: {
        Slug: shop?.Slug,
        BusinessName: branding?.BusinessName ?? shop?.Slug ?? '',
        Tagline: branding?.Tagline ?? '',
        Monogram: branding?.Monogram ?? 'QR',
        AccentColor: branding?.AccentColor ?? '#D97706',
        CurrencySymbol: shop?.CurrencySymbol ?? '₹',
        IsOrdersPaused: shop?.IsOrdersPaused ?? 0,
        OrderStartTime: shop?.OrderStartTime,
        OrderEndTime: shop?.OrderEndTime,
        PlanType: shop?.PlanType,
      },
      summary: {
        ...(summary as object),
        TodayExpenses: expenseToday?.TodayExpenses ?? 0,
        LowStockCount: lowStockItems.length,
      },
      lowStockItems,
      recentOrders,
    },
  })
})

// ── PATCH /api/owner/dashboard/pause-orders (Quick rush-hour kill-switch) ────
dashboard.patch(
  '/pause-orders',
  requirePermission('Live_Orders', 'UpdateOrderStatus'),
  async (c) => {
    const auth = c.get('authUser')!
    const body = await c.req.json().catch(() => null)
    const parsed = z
      .object({ IsOrdersPaused: z.union([z.literal(0), z.literal(1), z.boolean()]) })
      .safeParse(body)
    if (!parsed.success) {
      return c.json({ error: 'IsOrdersPaused flag is required' }, 400)
    }

    const flag = toDbFlag(parsed.data.IsOrdersPaused, 0)
    await c.env.DB.prepare(
      `UPDATE SHP_Settings
       SET IsOrdersPaused = ?, Modified = datetime('now'), ModifiedByUserID = ?
       WHERE ClientID = ?`
    )
      .bind(flag, auth.userId, auth.clientId!)
      .run()

    return c.json({
      data: { IsOrdersPaused: flag },
      message: flag === 1 ? 'Online orders paused (Menu is now view-only)' : 'Online orders resumed',
    })
  }
)

export default dashboard
