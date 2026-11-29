import { Hono } from 'hono'
import type { AppBindings } from '../../types'
import { requireClientUser, requirePermission } from '../../middleware/auth'
import { getShopClockAndCurrency } from '../../lib/shop-context'
import { addDaysToIsoDate } from '../../lib/time'

const reports = new Hono<AppBindings>()

reports.use('*', requireClientUser)

// ── GET /api/owner/reports?from=YYYY-MM-DD&to=YYYY-MM-DD ─────────────────────
reports.get('/', requirePermission('Reports_All', 'SelectPage'), async (c) => {
  const auth = c.get('authUser')!
  const clientId = auth.clientId!
  const { shop, clock } = await getShopClockAndCurrency(c.env.DB, clientId)
  const to = (c.req.query('to') || clock.date).trim()
  const from = (c.req.query('from') || addDaysToIsoDate(to, -29)).trim()
  const lang = auth.preferredLanguageCode || shop?.DefaultLanguageCode || 'en'
  const defLang = shop?.DefaultLanguageCode || 'en'

  const { results: dailySales } = await c.env.DB.prepare(
    `SELECT OrderDate,
            COUNT(*) AS OrdersCount,
            SUM(CASE WHEN OrderStatus = 'completed' THEN 1 ELSE 0 END) AS CompletedCount,
            COALESCE(SUM(CASE WHEN OrderStatus = 'completed' THEN TotalAmount ELSE 0 END), 0) AS Revenue,
            COALESCE(SUM(CASE WHEN OrderStatus = 'completed' THEN DiscountAmount ELSE 0 END), 0) AS Discounts,
            SUM(CASE WHEN OrderStatus = 'completed' AND IsRepeatCustomer = 1 THEN 1 ELSE 0 END) AS RepeatCount
     FROM ORD_Order
     WHERE ClientID = ? AND OrderDate BETWEEN ? AND ?
     GROUP BY OrderDate
     ORDER BY OrderDate DESC`
  )
    .bind(clientId, from, to)
    .all()

  const { results: topDishes } = await c.env.DB.prepare(
    `SELECT oi.ItemID, oi.ItemName,
            SUM(oi.Quantity) AS UnitsSold,
            COALESCE(SUM(oi.LineTotal), 0) AS GrossRevenue
     FROM ORD_OrderItem oi
     JOIN ORD_Order o ON o.OrderID = oi.OrderID AND o.ClientID = oi.ClientID
     WHERE o.ClientID = ? AND o.OrderStatus = 'completed' AND o.OrderDate BETWEEN ? AND ?
     GROUP BY oi.ItemID, oi.ItemName
     ORDER BY UnitsSold DESC, GrossRevenue DESC
     LIMIT 15`
  )
    .bind(clientId, from, to)
    .all()

  const { results: stockConsumption } = await c.env.DB.prepare(
    `SELECT ing.IngredientID, ing.Unit,
            COALESCE(tReq.Name, tDef.Name, 'Ingredient') AS IngredientName,
            COALESCE(SUM(CASE WHEN tx.Reason IN ('order_deduction','order_restore') THEN -tx.ChangeQty ELSE 0 END), 0) AS OrderUsedQty,
            COALESCE(SUM(CASE WHEN tx.Reason = 'restock' THEN tx.ChangeQty ELSE 0 END), 0) AS RestockedQty,
            COALESCE(SUM(CASE WHEN tx.Reason = 'wastage' THEN ABS(tx.ChangeQty) ELSE 0 END), 0) AS WastageQty,
            COALESCE(SUM(CASE WHEN tx.Reason IN ('order_deduction','order_restore','wastage') THEN ABS(tx.ChangeQty) * tx.UnitCost ELSE 0 END), 0) AS ConsumedCost
     FROM INV_StockTransaction tx
     JOIN INV_Ingredient ing ON ing.IngredientID = tx.IngredientID AND ing.ClientID = tx.ClientID
     LEFT JOIN INV_IngredientTranslation tReq ON tReq.IngredientID = ing.IngredientID AND tReq.LanguageCode = ?
     LEFT JOIN INV_IngredientTranslation tDef ON tDef.IngredientID = ing.IngredientID AND tDef.LanguageCode = ?
     WHERE tx.ClientID = ? AND tx.TransactionDate BETWEEN ? AND ?
     GROUP BY ing.IngredientID, ing.Unit, IngredientName
     ORDER BY ConsumedCost DESC`
  )
    .bind(lang, defLang, clientId, from, to)
    .all()

  const { results: expenseByCategory } = await c.env.DB.prepare(
    `SELECT Category,
            COUNT(*) AS Entries,
            COALESCE(SUM(Amount), 0) AS TotalAmount,
            COALESCE(SUM(CASE WHEN StockTransactionID IS NULL THEN Amount ELSE 0 END), 0) AS OperatingAmount
     FROM EXP_Expense
     WHERE ClientID = ? AND ExpenseDate BETWEEN ? AND ?
     GROUP BY Category
     ORDER BY TotalAmount DESC`
  )
    .bind(clientId, from, to)
    .all()

  return c.json({
    data: {
      from,
      to,
      currencySymbol: shop?.CurrencySymbol ?? '₹',
      dailySales,
      topDishes,
      stockConsumption,
      expenseByCategory,
    },
  })
})

export default reports
