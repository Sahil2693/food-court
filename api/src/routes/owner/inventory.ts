import { Hono } from 'hono'
import { z } from 'zod'
import type { AppBindings } from '../../types'
import { requireClientUser, requirePermission } from '../../middleware/auth'
import { getShopClockAndCurrency, normalizeText, parsePositiveId, toDbFlag } from '../../lib/shop-context'

const inventory = new Hono<AppBindings>()

inventory.use('*', requireClientUser)

const ingredientSchema = z.object({
  Unit: z.enum(['g', 'kg', 'ml', 'L', 'pcs']),
  CurrentStock: z.number().min(0).default(0),
  MinThreshold: z.number().min(0).default(0),
  AvgCostPerUnit: z.number().min(0).default(0),
  IsActive: z.union([z.literal(0), z.literal(1), z.boolean()]).optional().default(1),
  Translations: z.record(z.string(), z.string().trim().min(1)).refine((m) => Object.keys(m).length > 0, {
    message: 'At least one language name is required',
  }),
})

const stockActionSchema = z.object({
  Quantity: z.number().positive('Quantity must be positive'),
  UnitCost: z.number().min(0).optional(),
  Notes: z.string().trim().max(300).optional().nullable(),
  LogExpense: z.boolean().optional().default(false),
  ExpensePaymentMode: z.enum(['cash', 'upi', 'card', 'bank']).optional().default('cash'),
  ExpenseAmount: z.number().positive().optional(),
})

const adjustSchema = z.object({
  NewStock: z.number().min(0, 'Stock cannot be negative'),
  Notes: z.string().trim().max(300).optional().nullable(),
})

// ── GET /api/owner/inventory ─────────────────────────────────────────────────
inventory.get('/', requirePermission('Ingredient_List', 'SelectPage'), async (c) => {
  const auth = c.get('authUser')!
  const clientId = auth.clientId!
  const { shop } = await getShopClockAndCurrency(c.env.DB, clientId)
  const lang = auth.preferredLanguageCode || shop?.DefaultLanguageCode || 'en'
  const defLang = shop?.DefaultLanguageCode || 'en'
  const search = (c.req.query('search') || '').trim().toLowerCase()
  const onlyLow = c.req.query('lowStock') === '1'

  const { results: rows } = await c.env.DB.prepare(
    `SELECT ing.*,
            COALESCE(tReq.Name, tDef.Name, 'Unnamed') AS Name
     FROM INV_Ingredient ing
     LEFT JOIN INV_IngredientTranslation tReq ON tReq.IngredientID = ing.IngredientID AND tReq.LanguageCode = ?
     LEFT JOIN INV_IngredientTranslation tDef ON tDef.IngredientID = ing.IngredientID AND tDef.LanguageCode = ?
     WHERE ing.ClientID = ?
     ORDER BY (ing.CurrentStock <= ing.MinThreshold) DESC, Name ASC`
  )
    .bind(lang, defLang, clientId)
    .all<{ IngredientID: number; Name: string; CurrentStock: number; MinThreshold: number; IsActive: number }>()

  const { results: allTr } = await c.env.DB.prepare(
    `SELECT it.IngredientID, it.LanguageCode, it.Name
     FROM INV_IngredientTranslation it
     JOIN INV_Ingredient ing ON ing.IngredientID = it.IngredientID
     WHERE ing.ClientID = ?`
  )
    .bind(clientId)
    .all<{ IngredientID: number; LanguageCode: string; Name: string }>()

  const trMap = new Map<number, Record<string, string>>()
  for (const t of allTr) {
    const rec = trMap.get(t.IngredientID) ?? {}
    rec[t.LanguageCode] = t.Name
    trMap.set(t.IngredientID, rec)
  }

  let data = rows.map((r) => ({
    ...r,
    IsLowStock: r.IsActive === 1 && r.CurrentStock <= r.MinThreshold,
    Translations: trMap.get(r.IngredientID) ?? {},
  }))

  if (search) {
    data = data.filter(
      (r) =>
        r.Name.toLowerCase().includes(search) ||
        Object.values(r.Translations).some((v) => v.toLowerCase().includes(search))
    )
  }
  if (onlyLow) {
    data = data.filter((r) => r.IsLowStock)
  }

  const { results: languages } = await c.env.DB.prepare(
    `SELECT cl.LanguageCode, l.Name, l.NativeName
     FROM SHP_ClientLanguage cl
     JOIN LOC_Language l ON l.LanguageCode = cl.LanguageCode
     WHERE cl.ClientID = ? AND cl.IsActive = 1
     ORDER BY cl.SortOrder ASC`
  )
    .bind(clientId)
    .all()

  return c.json({
    data: {
      currencySymbol: shop?.CurrencySymbol ?? '₹',
      languages,
      ingredients: data,
    },
  })
})

// ── POST /api/owner/inventory (Create Ingredient + Translations) ─────────────
inventory.post('/', requirePermission('Ingredient_List', 'Insert'), async (c) => {
  const auth = c.get('authUser')!
  const clientId = auth.clientId!
  const body = await c.req.json().catch(() => null)
  const parsed = ingredientSchema.safeParse(body)
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid ingredient input' }, 400)
  }

  const { Unit, CurrentStock, MinThreshold, AvgCostPerUnit, IsActive, Translations } = parsed.data
  const res = await c.env.DB.prepare(
    `INSERT INTO INV_Ingredient (
       ClientID, Unit, CurrentStock, MinThreshold, AvgCostPerUnit, IsActive, CreatedByUserID
     ) VALUES (?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(clientId, Unit, CurrentStock, MinThreshold, AvgCostPerUnit, toDbFlag(IsActive, 1), auth.userId)
    .run()

  const ingId = Number(res.meta.last_row_id)
  const trStmts = Object.entries(Translations).map(([lang, name]) =>
    c.env.DB.prepare(
      `INSERT INTO INV_IngredientTranslation (IngredientID, LanguageCode, Name, CreatedByUserID)
       VALUES (?, ?, ?, ?)`
    ).bind(ingId, lang, name.trim(), auth.userId)
  )

  if (CurrentStock > 0) {
    const { clock } = await getShopClockAndCurrency(c.env.DB, clientId)
    trStmts.push(
      c.env.DB.prepare(
        `INSERT INTO INV_StockTransaction (
           ClientID, IngredientID, TransactionDate, ChangeQty, Reason, UnitCost, Notes, CreatedByUserID
         ) VALUES (?, ?, ?, ?, 'restock', ?, 'Opening stock on creation', ?)`
      ).bind(clientId, ingId, clock.date, CurrentStock, AvgCostPerUnit, auth.userId)
    )
  }

  await c.env.DB.batch(trStmts)
  return c.json({ data: { IngredientID: ingId }, message: 'Ingredient created' }, 201)
})

// ── PUT /api/owner/inventory/:id ─────────────────────────────────────────────
inventory.put('/:id', requirePermission('Ingredient_List', 'Update'), async (c) => {
  const auth = c.get('authUser')!
  const clientId = auth.clientId!
  const ingId = parsePositiveId(c.req.param('id'))
  if (!ingId) return c.json({ error: 'Invalid ingredient ID' }, 400)

  const body = await c.req.json().catch(() => null)
  const parsed = ingredientSchema.safeParse(body)
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid ingredient input' }, 400)
  }

  const existing = await c.env.DB.prepare(
    `SELECT IngredientID FROM INV_Ingredient WHERE IngredientID = ? AND ClientID = ?`
  )
    .bind(ingId, clientId)
    .first()
  if (!existing) return c.json({ error: 'Ingredient not found' }, 404)

  const { Unit, MinThreshold, AvgCostPerUnit, IsActive, Translations } = parsed.data

  const batch: D1PreparedStatement[] = [
    c.env.DB.prepare(
      `UPDATE INV_Ingredient
       SET Unit = ?, MinThreshold = ?, AvgCostPerUnit = ?, IsActive = ?,
           Modified = datetime('now'), ModifiedByUserID = ?
       WHERE IngredientID = ? AND ClientID = ?`
    ).bind(Unit, MinThreshold, AvgCostPerUnit, toDbFlag(IsActive, 1), auth.userId, ingId, clientId),
  ]

  for (const [lang, name] of Object.entries(Translations)) {
    batch.push(
      c.env.DB.prepare(
        `INSERT INTO INV_IngredientTranslation (IngredientID, LanguageCode, Name, CreatedByUserID)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(IngredientID, LanguageCode) DO UPDATE SET
           Name = excluded.Name, Modified = datetime('now'), ModifiedByUserID = excluded.CreatedByUserID`
      ).bind(ingId, lang, name.trim(), auth.userId)
    )
  }

  await c.env.DB.batch(batch)
  return c.json({ message: 'Ingredient updated' })
})

// ── POST /api/owner/inventory/:id/restock (Updates weighted AvgCost + optional EXP_Expense) ─
inventory.post('/:id/restock', requirePermission('Ingredient_List', 'RestockInventory'), async (c) => {
  const auth = c.get('authUser')!
  const clientId = auth.clientId!
  const ingId = parsePositiveId(c.req.param('id'))
  if (!ingId) return c.json({ error: 'Invalid ingredient ID' }, 400)

  const body = await c.req.json().catch(() => null)
  const parsed = stockActionSchema.safeParse(body)
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid restock payload' }, 400)
  }

  const { shop, clock } = await getShopClockAndCurrency(c.env.DB, clientId)
  const defLang = shop?.DefaultLanguageCode || 'en'

  const ing = await c.env.DB.prepare(
    `SELECT ing.IngredientID, ing.CurrentStock, ing.AvgCostPerUnit, ing.Unit,
            COALESCE(t.Name, 'Ingredient') AS Name
     FROM INV_Ingredient ing
     LEFT JOIN INV_IngredientTranslation t ON t.IngredientID = ing.IngredientID AND t.LanguageCode = ?
     WHERE ing.IngredientID = ? AND ing.ClientID = ?`
  )
    .bind(defLang, ingId, clientId)
    .first<{ IngredientID: number; CurrentStock: number; AvgCostPerUnit: number; Unit: string; Name: string }>()

  if (!ing) return c.json({ error: 'Ingredient not found' }, 404)

  const { Quantity, UnitCost, Notes, LogExpense, ExpensePaymentMode, ExpenseAmount } = parsed.data
  const effectiveUnitCost = UnitCost ?? ing.AvgCostPerUnit

  // Weighted moving average cost calculation
  const existingPositive = Math.max(0, ing.CurrentStock)
  const totalQty = existingPositive + Quantity
  const nextAvgCost =
    totalQty > 0
      ? Math.round(((existingPositive * ing.AvgCostPerUnit + Quantity * effectiveUnitCost) / totalQty) * 10000) / 10000
      : effectiveUnitCost

  await c.env.DB.prepare(
    `UPDATE INV_Ingredient
     SET CurrentStock = CurrentStock + ?, AvgCostPerUnit = ?,
         Modified = datetime('now'), ModifiedByUserID = ?
     WHERE IngredientID = ? AND ClientID = ?`
  )
    .bind(Quantity, nextAvgCost, auth.userId, ingId, clientId)
    .run()

  const txRes = await c.env.DB.prepare(
    `INSERT INTO INV_StockTransaction (
       ClientID, IngredientID, TransactionDate, ChangeQty, Reason, UnitCost, Notes, CreatedByUserID
     ) VALUES (?, ?, ?, ?, 'restock', ?, ?, ?)`
  )
    .bind(
      clientId,
      ingId,
      clock.date,
      Quantity,
      effectiveUnitCost,
      normalizeText(Notes) ?? `Restocked ${Quantity} ${ing.Unit}`,
      auth.userId
    )
    .run()

  const txId = Number(txRes.meta.last_row_id)

  if (LogExpense) {
    const amount = ExpenseAmount ?? Math.round(Quantity * effectiveUnitCost * 100) / 100
    if (amount > 0) {
      await c.env.DB.prepare(
        `INSERT INTO EXP_Expense (
           ClientID, Title, Category, PaymentMode, Amount, ExpenseDate, StockTransactionID, Notes, CreatedByUserID
         ) VALUES (?, ?, 'raw_material', ?, ?, ?, ?, ?, ?)`
      )
        .bind(
          clientId,
          `Restock: ${ing.Name} (+${Quantity} ${ing.Unit})`,
          ExpensePaymentMode,
          amount,
          clock.date,
          txId,
          normalizeText(Notes),
          auth.userId
        )
        .run()
    }
  }

  return c.json({
    data: { TransactionID: txId, NewStock: ing.CurrentStock + Quantity, AvgCostPerUnit: nextAvgCost },
    message: `Restocked +${Quantity} ${ing.Unit} of ${ing.Name}`,
  })
})

// ── POST /api/owner/inventory/:id/wastage ────────────────────────────────────
inventory.post('/:id/wastage', requirePermission('Ingredient_List', 'Update'), async (c) => {
  const auth = c.get('authUser')!
  const clientId = auth.clientId!
  const ingId = parsePositiveId(c.req.param('id'))
  if (!ingId) return c.json({ error: 'Invalid ingredient ID' }, 400)

  const body = await c.req.json().catch(() => null)
  const parsed = stockActionSchema.safeParse(body)
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid wastage payload' }, 400)
  }

  const ing = await c.env.DB.prepare(
    `SELECT IngredientID, CurrentStock, AvgCostPerUnit, Unit FROM INV_Ingredient WHERE IngredientID = ? AND ClientID = ?`
  )
    .bind(ingId, clientId)
    .first<{ IngredientID: number; CurrentStock: number; AvgCostPerUnit: number; Unit: string }>()
  if (!ing) return c.json({ error: 'Ingredient not found' }, 404)

  const { clock } = await getShopClockAndCurrency(c.env.DB, clientId)
  const qty = parsed.data.Quantity

  await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE INV_Ingredient
       SET CurrentStock = CurrentStock - ?, Modified = datetime('now'), ModifiedByUserID = ?
       WHERE IngredientID = ? AND ClientID = ?`
    ).bind(qty, auth.userId, ingId, clientId),
    c.env.DB.prepare(
      `INSERT INTO INV_StockTransaction (
         ClientID, IngredientID, TransactionDate, ChangeQty, Reason, UnitCost, Notes, CreatedByUserID
       ) VALUES (?, ?, ?, ?, 'wastage', ?, ?, ?)`
    ).bind(
      clientId,
      ingId,
      clock.date,
      -qty,
      ing.AvgCostPerUnit,
      normalizeText(parsed.data.Notes) ?? `Wastage / spoilage (-${qty} ${ing.Unit})`,
      auth.userId
    ),
  ])

  return c.json({ message: `Logged wastage of ${qty} ${ing.Unit}` })
})

// ── POST /api/owner/inventory/:id/adjust (Physical stock count reconciliation) ─
inventory.post('/:id/adjust', requirePermission('Ingredient_List', 'Update'), async (c) => {
  const auth = c.get('authUser')!
  const clientId = auth.clientId!
  const ingId = parsePositiveId(c.req.param('id'))
  if (!ingId) return c.json({ error: 'Invalid ingredient ID' }, 400)

  const body = await c.req.json().catch(() => null)
  const parsed = adjustSchema.safeParse(body)
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid stock count' }, 400)

  const ing = await c.env.DB.prepare(
    `SELECT IngredientID, CurrentStock, AvgCostPerUnit FROM INV_Ingredient WHERE IngredientID = ? AND ClientID = ?`
  )
    .bind(ingId, clientId)
    .first<{ IngredientID: number; CurrentStock: number; AvgCostPerUnit: number }>()
  if (!ing) return c.json({ error: 'Ingredient not found' }, 404)

  const delta = Math.round((parsed.data.NewStock - ing.CurrentStock) * 10000) / 10000
  if (delta === 0) return c.json({ message: 'Stock already matches entered count' })

  const { clock } = await getShopClockAndCurrency(c.env.DB, clientId)
  await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE INV_Ingredient
       SET CurrentStock = ?, Modified = datetime('now'), ModifiedByUserID = ?
       WHERE IngredientID = ? AND ClientID = ?`
    ).bind(parsed.data.NewStock, auth.userId, ingId, clientId),
    c.env.DB.prepare(
      `INSERT INTO INV_StockTransaction (
         ClientID, IngredientID, TransactionDate, ChangeQty, Reason, UnitCost, Notes, CreatedByUserID
       ) VALUES (?, ?, ?, ?, 'adjustment', ?, ?, ?)`
    ).bind(
      clientId,
      ingId,
      clock.date,
      delta,
      ing.AvgCostPerUnit,
      normalizeText(parsed.data.Notes) ?? 'Physical stock adjustment',
      auth.userId
    ),
  ])

  return c.json({ message: 'Stock adjusted successfully' })
})

// ── GET /api/owner/inventory/transactions (Stock Ledger) ─────────────────────
inventory.get('/transactions', requirePermission('Stock_Ledger', 'SelectPage'), async (c) => {
  const auth = c.get('authUser')!
  const clientId = auth.clientId!
  const { shop } = await getShopClockAndCurrency(c.env.DB, clientId)
  const lang = auth.preferredLanguageCode || shop?.DefaultLanguageCode || 'en'
  const defLang = shop?.DefaultLanguageCode || 'en'
  const reason = (c.req.query('reason') || 'all').trim()
  const dateFrom = c.req.query('from')
  const dateTo = c.req.query('to')

  const conditions = ['tx.ClientID = ?']
  const params: unknown[] = [lang, defLang, clientId]

  if (['order_deduction', 'order_restore', 'restock', 'wastage', 'adjustment'].includes(reason)) {
    conditions.push('tx.Reason = ?')
    params.push(reason)
  }
  if (dateFrom) {
    conditions.push('tx.TransactionDate >= ?')
    params.push(dateFrom)
  }
  if (dateTo) {
    conditions.push('tx.TransactionDate <= ?')
    params.push(dateTo)
  }

  const { results } = await c.env.DB.prepare(
    `SELECT tx.*, ing.Unit,
            COALESCE(tReq.Name, tDef.Name, 'Ingredient') AS IngredientName,
            ord.OrderNumber,
            u.FullName AS ActorName
     FROM INV_StockTransaction tx
     JOIN INV_Ingredient ing ON ing.IngredientID = tx.IngredientID AND ing.ClientID = tx.ClientID
     LEFT JOIN INV_IngredientTranslation tReq ON tReq.IngredientID = ing.IngredientID AND tReq.LanguageCode = ?
     LEFT JOIN INV_IngredientTranslation tDef ON tDef.IngredientID = ing.IngredientID AND tDef.LanguageCode = ?
     LEFT JOIN ORD_Order ord ON ord.OrderID = tx.ReferenceOrderID AND ord.ClientID = tx.ClientID
     LEFT JOIN SEC_User u ON u.UserID = tx.CreatedByUserID
     WHERE ${conditions.join(' AND ')}
     ORDER BY tx.TransactionID DESC
     LIMIT 250`
  )
    .bind(...params)
    .all()

  return c.json({ data: results, currencySymbol: shop?.CurrencySymbol ?? '₹' })
})

export default inventory
