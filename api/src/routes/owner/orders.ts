import { Hono } from 'hono'
import { z } from 'zod'
import type { AppBindings } from '../../types'
import { requireClientUser, requirePermission } from '../../middleware/auth'
import { getShopClockAndCurrency, parsePositiveId } from '../../lib/shop-context'

const orders = new Hono<AppBindings>()

orders.use('*', requireClientUser)

const statusSchema = z.object({
  OrderStatus: z.enum(['pending', 'preparing', 'completed', 'cancelled']),
  PaymentMode: z.enum(['cash', 'upi', 'card', 'unpaid']).optional(),
})

const paymentSchema = z.object({
  PaymentMode: z.enum(['cash', 'upi', 'card', 'unpaid']),
})

// ── GET /api/owner/orders ────────────────────────────────────────────────────
orders.get('/', requirePermission('Live_Orders', 'SelectPage'), async (c) => {
  const auth = c.get('authUser')!
  const clientId = auth.clientId!
  const { shop, clock } = await getShopClockAndCurrency(c.env.DB, clientId)
  const dateParam = (c.req.query('date') || clock.date).trim()
  const statusParam = (c.req.query('status') || 'all').trim()

  const conditions = ['o.ClientID = ?', 'o.OrderDate = ?']
  const params: unknown[] = [clientId, dateParam]

  if (['pending', 'preparing', 'completed', 'cancelled'].includes(statusParam)) {
    conditions.push('o.OrderStatus = ?')
    params.push(statusParam)
  }

  const { results: orderRows } = await c.env.DB.prepare(
    `SELECT o.*, u.FullName AS CompletedByName
     FROM ORD_Order o
     LEFT JOIN SEC_User u ON u.UserID = o.CompletedByUserID
     WHERE ${conditions.join(' AND ')}
     ORDER BY
       CASE o.OrderStatus
         WHEN 'pending' THEN 1
         WHEN 'preparing' THEN 2
         WHEN 'completed' THEN 3
         ELSE 4
       END ASC,
       o.OrderID DESC`
  )
    .bind(...params)
    .all<{ OrderID: number }>()

  let itemsByOrder = new Map<number, unknown[]>()
  if (orderRows.length > 0) {
    const ids = orderRows.map((o) => o.OrderID)
    const placeholders = ids.map(() => '?').join(',')
    const { results: items } = await c.env.DB.prepare(
      `SELECT OrderItemID, OrderID, ItemID, VariantID, ItemName, VariantLabel, Quantity, UnitPrice, LineTotal
       FROM ORD_OrderItem
       WHERE ClientID = ? AND OrderID IN (${placeholders})
       ORDER BY OrderItemID ASC`
    )
      .bind(clientId, ...ids)
      .all<{ OrderID: number }>()

    for (const item of items) {
      const list = itemsByOrder.get(item.OrderID) ?? []
      list.push(item)
      itemsByOrder.set(item.OrderID, list)
    }
  }

  const enriched = orderRows.map((o) => ({
    ...o,
    Items: itemsByOrder.get(o.OrderID) ?? [],
  }))

  // Also include current low-stock count for non-blocking banner atop Live Orders
  const lang = auth.preferredLanguageCode || shop?.DefaultLanguageCode || 'en'
  const defLang = shop?.DefaultLanguageCode || 'en'
  const { results: lowStock } = await c.env.DB.prepare(
    `SELECT ing.IngredientID, ing.Unit, ing.CurrentStock, ing.MinThreshold,
            COALESCE(tReq.Name, tDef.Name, 'Ingredient') AS Name
     FROM INV_Ingredient ing
     LEFT JOIN INV_IngredientTranslation tReq ON tReq.IngredientID = ing.IngredientID AND tReq.LanguageCode = ?
     LEFT JOIN INV_IngredientTranslation tDef ON tDef.IngredientID = ing.IngredientID AND tDef.LanguageCode = ?
     WHERE ing.ClientID = ? AND ing.IsActive = 1 AND ing.CurrentStock <= ing.MinThreshold
     ORDER BY (ing.CurrentStock - ing.MinThreshold) ASC`
  )
    .bind(lang, defLang, clientId)
    .all()

  return c.json({
    data: {
      date: dateParam,
      currencySymbol: shop?.CurrencySymbol ?? '₹',
      isOrdersPaused: shop?.IsOrdersPaused === 1,
      orders: enriched,
      lowStock,
    },
  })
})

// ── PATCH /api/owner/orders/:id/status (Atomic StockDeducted / order_restore) ─
orders.patch('/:id/status', requirePermission('Live_Orders', 'UpdateOrderStatus'), async (c) => {
  const auth = c.get('authUser')!
  const clientId = auth.clientId!
  const orderId = parsePositiveId(c.req.param('id'))
  if (!orderId) return c.json({ error: 'Invalid order ID' }, 400)

  const body = await c.req.json().catch(() => null)
  const parsed = statusSchema.safeParse(body)
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid status payload' }, 400)
  }

  const { clock } = await getShopClockAndCurrency(c.env.DB, clientId)

  const order = await c.env.DB.prepare(
    `SELECT OrderID, OrderNumber, OrderStatus, PaymentMode, StockDeducted
     FROM ORD_Order
     WHERE OrderID = ? AND ClientID = ?`
  )
    .bind(orderId, clientId)
    .first<{
      OrderID: number
      OrderNumber: string
      OrderStatus: string
      PaymentMode: string
      StockDeducted: number
    }>()

  if (!order) {
    return c.json({ error: 'Order not found' }, 404)
  }

  const nextStatus = parsed.data.OrderStatus
  const nextPayment = parsed.data.PaymentMode ?? order.PaymentMode
  const batch: D1PreparedStatement[] = []

  // Resolve recipe consumption for this order whenever completing or restoring
  const computeOrderIngredientUsage = async () => {
    const { results: lines } = await c.env.DB.prepare(
      `SELECT oi.ItemID, oi.VariantID, oi.Quantity, COALESCE(v.PortionMultiplier, 1.0) AS PortionMultiplier
       FROM ORD_OrderItem oi
       LEFT JOIN MNU_ItemVariant v ON v.VariantID = oi.VariantID AND v.ClientID = oi.ClientID
       WHERE oi.OrderID = ? AND oi.ClientID = ?`
    )
      .bind(orderId, clientId)
      .all<{ ItemID: number; VariantID: number | null; Quantity: number; PortionMultiplier: number }>()

    const { results: recipes } = await c.env.DB.prepare(
      `SELECT ii.ItemID, ii.VariantID, ii.IngredientID, ii.QuantityRequired, i.AvgCostPerUnit
       FROM MNU_ItemIngredient ii
       JOIN INV_Ingredient i ON i.IngredientID = ii.IngredientID AND i.ClientID = ii.ClientID
       WHERE ii.ClientID = ?`
    )
      .bind(clientId)
      .all<{
        ItemID: number
        VariantID: number | null
        IngredientID: number
        QuantityRequired: number
        AvgCostPerUnit: number
      }>()

    const qtyByIngredient = new Map<number, { qty: number; unitCost: number }>()
    for (const line of lines) {
      const varSpecific = recipes.filter((r) => r.ItemID === line.ItemID && r.VariantID === line.VariantID)
      const baseRows = recipes.filter((r) => r.ItemID === line.ItemID && r.VariantID === null)
      const usedRows = varSpecific.length > 0 ? varSpecific : baseRows
      const mult = varSpecific.length > 0 ? 1 : line.PortionMultiplier

      for (const r of usedRows) {
        const delta = Math.round(r.QuantityRequired * mult * line.Quantity * 10000) / 10000
        if (delta <= 0) continue
        const existing = qtyByIngredient.get(r.IngredientID)
        qtyByIngredient.set(r.IngredientID, {
          qty: (existing?.qty ?? 0) + delta,
          unitCost: r.AvgCostPerUnit,
        })
      }
    }
    return qtyByIngredient
  }

  let nextStockDeducted = order.StockDeducted

  if (nextStatus === 'completed' && order.StockDeducted === 0) {
    const usage = await computeOrderIngredientUsage()
    for (const [ingredientId, info] of usage.entries()) {
      batch.push(
        c.env.DB.prepare(
          `UPDATE INV_Ingredient
           SET CurrentStock = CurrentStock - ?, Modified = datetime('now'), ModifiedByUserID = ?
           WHERE IngredientID = ? AND ClientID = ?`
        ).bind(info.qty, auth.userId, ingredientId, clientId)
      )
      batch.push(
        c.env.DB.prepare(
          `INSERT INTO INV_StockTransaction (
             ClientID, IngredientID, TransactionDate, ChangeQty, Reason, UnitCost, ReferenceOrderID, Notes, CreatedByUserID
           ) VALUES (?, ?, ?, ?, 'order_deduction', ?, ?, ?, ?)`
        ).bind(
          clientId,
          ingredientId,
          clock.date,
          -info.qty,
          info.unitCost,
          orderId,
          `Auto-deducted for ${order.OrderNumber}`,
          auth.userId
        )
      )
    }
    nextStockDeducted = 1
  } else if (nextStatus === 'cancelled' && order.StockDeducted === 1) {
    // Restore exact quantities that were previously deducted for this order
    const { results: priorDeductions } = await c.env.DB.prepare(
      `SELECT IngredientID, SUM(ChangeQty) AS NetChange, MAX(UnitCost) AS UnitCost
       FROM INV_StockTransaction
       WHERE ClientID = ? AND ReferenceOrderID = ? AND Reason IN ('order_deduction', 'order_restore')
       GROUP BY IngredientID`
    )
      .bind(clientId, orderId)
      .all<{ IngredientID: number; NetChange: number; UnitCost: number }>()

    for (const row of priorDeductions) {
      if (row.NetChange < 0) {
        const restoreQty = Math.abs(row.NetChange)
        batch.push(
          c.env.DB.prepare(
            `UPDATE INV_Ingredient
             SET CurrentStock = CurrentStock + ?, Modified = datetime('now'), ModifiedByUserID = ?
             WHERE IngredientID = ? AND ClientID = ?`
          ).bind(restoreQty, auth.userId, row.IngredientID, clientId)
        )
        batch.push(
          c.env.DB.prepare(
            `INSERT INTO INV_StockTransaction (
               ClientID, IngredientID, TransactionDate, ChangeQty, Reason, UnitCost, ReferenceOrderID, Notes, CreatedByUserID
             ) VALUES (?, ?, ?, ?, 'order_restore', ?, ?, ?, ?)`
          ).bind(
            clientId,
            row.IngredientID,
            clock.date,
            restoreQty,
            row.UnitCost,
            orderId,
            `Auto-restored on cancellation of ${order.OrderNumber}`,
            auth.userId
          )
        )
      }
    }
    nextStockDeducted = 0
  }

  batch.push(
    c.env.DB.prepare(
      `UPDATE ORD_Order
       SET OrderStatus = ?,
           PaymentMode = ?,
           StockDeducted = ?,
           CompletedByUserID = CASE WHEN ? = 'completed' THEN ? ELSE CompletedByUserID END,
           CompletedAt = CASE WHEN ? = 'completed' AND CompletedAt IS NULL THEN datetime('now') ELSE CompletedAt END,
           Modified = datetime('now'),
           ModifiedByUserID = ?
       WHERE OrderID = ? AND ClientID = ?`
    ).bind(
      nextStatus,
      nextPayment,
      nextStockDeducted,
      nextStatus,
      auth.userId,
      nextStatus,
      auth.userId,
      orderId,
      clientId
    )
  )

  await c.env.DB.batch(batch)

  return c.json({
    data: { OrderID: orderId, OrderStatus: nextStatus, PaymentMode: nextPayment, StockDeducted: nextStockDeducted },
    message: `Order ${order.OrderNumber} moved to ${nextStatus}`,
  })
})

// ── PATCH /api/owner/orders/:id/payment ──────────────────────────────────────
orders.patch('/:id/payment', requirePermission('Live_Orders', 'Update'), async (c) => {
  const auth = c.get('authUser')!
  const orderId = parsePositiveId(c.req.param('id'))
  if (!orderId) return c.json({ error: 'Invalid order ID' }, 400)

  const body = await c.req.json().catch(() => null)
  const parsed = paymentSchema.safeParse(body)
  if (!parsed.success) return c.json({ error: 'Invalid payment mode' }, 400)

  const res = await c.env.DB.prepare(
    `UPDATE ORD_Order
     SET PaymentMode = ?, Modified = datetime('now'), ModifiedByUserID = ?
     WHERE OrderID = ? AND ClientID = ?`
  )
    .bind(parsed.data.PaymentMode, auth.userId, orderId, auth.clientId!)
    .run()

  if ((res.meta.changes ?? 0) === 0) return c.json({ error: 'Order not found' }, 404)

  return c.json({ message: 'Payment mode updated' })
})

export default orders
