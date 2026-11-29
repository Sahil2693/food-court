import { Hono } from 'hono'
import type { AppBindings } from '../../types'
import { requireClientUser, requirePermission } from '../../middleware/auth'
import { getShopClockAndCurrency } from '../../lib/shop-context'
import { addDaysToIsoDate } from '../../lib/time'

const dayEnd = new Hono<AppBindings>()

dayEnd.use('*', requireClientUser)

// ── GET /api/owner/day-end?date=YYYY-MM-DD ───────────────────────────────────
dayEnd.get('/', requirePermission('DayEnd_Summary', 'SelectPage'), async (c) => {
  const auth = c.get('authUser')!
  const clientId = auth.clientId!
  const { shop, clock } = await getShopClockAndCurrency(c.env.DB, clientId)
  const targetDate = (c.req.query('date') || clock.date).trim()
  const lang = auth.preferredLanguageCode || shop?.DefaultLanguageCode || 'en'
  const defLang = shop?.DefaultLanguageCode || 'en'

  const salesSummary = await c.env.DB.prepare(
    `SELECT
       COUNT(*) AS TotalOrders,
       SUM(CASE WHEN OrderStatus = 'completed' THEN 1 ELSE 0 END) AS CompletedOrders,
       SUM(CASE WHEN OrderStatus = 'cancelled' THEN 1 ELSE 0 END) AS CancelledOrders,
       SUM(CASE WHEN OrderStatus IN ('pending','preparing') THEN 1 ELSE 0 END) AS OpenOrders,
       COALESCE(SUM(CASE WHEN OrderStatus = 'completed' THEN Subtotal ELSE 0 END), 0) AS GrossSales,
       COALESCE(SUM(CASE WHEN OrderStatus = 'completed' THEN DiscountAmount ELSE 0 END), 0) AS TotalDiscounts,
       COALESCE(SUM(CASE WHEN OrderStatus = 'completed' THEN TotalAmount ELSE 0 END), 0) AS NetSales,
       COALESCE(SUM(CASE WHEN OrderStatus = 'completed' AND PaymentMode = 'cash' THEN TotalAmount ELSE 0 END), 0) AS CashSales,
       COALESCE(SUM(CASE WHEN OrderStatus = 'completed' AND PaymentMode = 'upi' THEN TotalAmount ELSE 0 END), 0) AS UpiSales,
       COALESCE(SUM(CASE WHEN OrderStatus = 'completed' AND PaymentMode = 'card' THEN TotalAmount ELSE 0 END), 0) AS CardSales,
       COALESCE(SUM(CASE WHEN OrderStatus = 'completed' AND PaymentMode = 'unpaid' THEN TotalAmount ELSE 0 END), 0) AS UnpaidSales,
       SUM(CASE WHEN OrderStatus = 'completed' AND IsRepeatCustomer = 1 THEN 1 ELSE 0 END) AS RepeatOrders
     FROM ORD_Order
     WHERE ClientID = ? AND OrderDate = ?`
  )
    .bind(clientId, targetDate)
    .first<{
      TotalOrders: number
      CompletedOrders: number
      CancelledOrders: number
      OpenOrders: number
      GrossSales: number
      TotalDiscounts: number
      NetSales: number
      CashSales: number
      UpiSales: number
      CardSales: number
      UnpaidSales: number
      RepeatOrders: number
    }>()

  // Consumed COGS + Wastage from INV_StockTransaction (net of order_restore)
  const stockCosts = await c.env.DB.prepare(
    `SELECT
       COALESCE(SUM(CASE WHEN Reason IN ('order_deduction','order_restore') THEN -ChangeQty * UnitCost ELSE 0 END), 0) AS ConsumedCOGS,
       COALESCE(SUM(CASE WHEN Reason = 'wastage' THEN ABS(ChangeQty) * UnitCost ELSE 0 END), 0) AS WastageCost,
       COALESCE(SUM(CASE WHEN Reason = 'restock' THEN ChangeQty * UnitCost ELSE 0 END), 0) AS RestockValue
     FROM INV_StockTransaction
     WHERE ClientID = ? AND TransactionDate = ?`
  )
    .bind(clientId, targetDate)
    .first<{ ConsumedCOGS: number; WastageCost: number; RestockValue: number }>()

  // Cash Expenses: separate StockTransactionID-linked restocks vs standalone operating expenses
  const expenseSummary = await c.env.DB.prepare(
    `SELECT
       COALESCE(SUM(Amount), 0) AS TotalCashOutExpenses,
       COALESCE(SUM(CASE WHEN StockTransactionID IS NULL THEN Amount ELSE 0 END), 0) AS OperatingExpenses,
       COALESCE(SUM(CASE WHEN StockTransactionID IS NOT NULL THEN Amount ELSE 0 END), 0) AS LinkedRestockExpenses
     FROM EXP_Expense
     WHERE ClientID = ? AND ExpenseDate = ?`
  )
    .bind(clientId, targetDate)
    .first<{
      TotalCashOutExpenses: number
      OperatingExpenses: number
      LinkedRestockExpenses: number
    }>()

  const netSales = salesSummary?.NetSales ?? 0
  const consumedCogs = Math.round((stockCosts?.ConsumedCOGS ?? 0) * 100) / 100
  const wastageCost = Math.round((stockCosts?.WastageCost ?? 0) * 100) / 100
  const operatingExpenses = Math.round((expenseSummary?.OperatingExpenses ?? 0) * 100) / 100

  // Accounting Net Profit = NetSales - ConsumedCOGS - WastageCost - OperatingExpenses (no double-count of linked restocks!)
  const accountingNetProfit = Math.round((netSales - consumedCogs - wastageCost - operatingExpenses) * 100) / 100
  // Cashflow Net = NetSales - TotalCashOutExpenses
  const cashflowNet = Math.round((netSales - (expenseSummary?.TotalCashOutExpenses ?? 0)) * 100) / 100

  // Tomorrow's Restock Needed: low-stock ingredients + rolling 7-day average daily consumption
  const sevenDaysAgo = addDaysToIsoDate(targetDate, -6)
  const { results: restockForecast } = await c.env.DB.prepare(
    `SELECT ing.IngredientID, ing.Unit, ing.CurrentStock, ing.MinThreshold, ing.AvgCostPerUnit,
            COALESCE(tReq.Name, tDef.Name, 'Ingredient') AS Name,
            COALESCE(
              (SELECT SUM(-tx.ChangeQty) / 7.0
               FROM INV_StockTransaction tx
               WHERE tx.ClientID = ing.ClientID
                 AND tx.IngredientID = ing.IngredientID
                 AND tx.Reason IN ('order_deduction','order_restore','wastage')
                 AND tx.TransactionDate BETWEEN ? AND ?),
              0
            ) AS AvgDailyUsage
     FROM INV_Ingredient ing
     LEFT JOIN INV_IngredientTranslation tReq ON tReq.IngredientID = ing.IngredientID AND tReq.LanguageCode = ?
     LEFT JOIN INV_IngredientTranslation tDef ON tDef.IngredientID = ing.IngredientID AND tDef.LanguageCode = ?
     WHERE ing.ClientID = ? AND ing.IsActive = 1
       AND (
         ing.CurrentStock <= ing.MinThreshold
         OR ing.CurrentStock < COALESCE(
              (SELECT SUM(-tx.ChangeQty) / 7.0 * 2
               FROM INV_StockTransaction tx
               WHERE tx.ClientID = ing.ClientID
                 AND tx.IngredientID = ing.IngredientID
                 AND tx.Reason IN ('order_deduction','order_restore','wastage')
                 AND tx.TransactionDate BETWEEN ? AND ?),
              0
            )
       )
     ORDER BY (ing.CurrentStock - ing.MinThreshold) ASC`
  )
    .bind(sevenDaysAgo, targetDate, lang, defLang, clientId, sevenDaysAgo, targetDate)
    .all<{
      IngredientID: number
      Unit: string
      CurrentStock: number
      MinThreshold: number
      AvgCostPerUnit: number
      Name: string
      AvgDailyUsage: number
    }>()

  const tomorrowRestockList = restockForecast.map((item) => {
    const targetBuffer = Math.max(item.MinThreshold * 1.5, item.AvgDailyUsage * 2)
    const suggestedBuyQty = Math.max(0, Math.ceil((targetBuffer - item.CurrentStock) * 100) / 100)
    return {
      ...item,
      AvgDailyUsage: Math.round(item.AvgDailyUsage * 100) / 100,
      SuggestedBuyQty: suggestedBuyQty,
      EstimatedBuyCost: Math.round(suggestedBuyQty * item.AvgCostPerUnit * 100) / 100,
    }
  })

  // Unmapped recipe count warning (from Progressive Recipe Truth)
  const unmappedRow = await c.env.DB.prepare(
    `SELECT COUNT(*) AS UnmappedItems
     FROM MNU_Item i
     WHERE i.ClientID = ? AND i.IsActive = 1
       AND NOT EXISTS (SELECT 1 FROM MNU_ItemIngredient ii WHERE ii.ItemID = i.ItemID AND ii.ClientID = i.ClientID)`
  )
    .bind(clientId)
    .first<{ UnmappedItems: number }>()

  return c.json({
    data: {
      date: targetDate,
      currencySymbol: shop?.CurrencySymbol ?? '₹',
      sales: salesSummary,
      costs: {
        ConsumedCOGS: consumedCogs,
        WastageCost: wastageCost,
        OperatingExpenses: operatingExpenses,
        LinkedRestockExpenses: Math.round((expenseSummary?.LinkedRestockExpenses ?? 0) * 100) / 100,
        TotalCashOutExpenses: Math.round((expenseSummary?.TotalCashOutExpenses ?? 0) * 100) / 100,
      },
      profit: {
        AccountingNetProfit: accountingNetProfit,
        CashflowNet: cashflowNet,
      },
      unmappedMenuItems: unmappedRow?.UnmappedItems ?? 0,
      tomorrowRestockList,
    },
  })
})

export default dayEnd
