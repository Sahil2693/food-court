import { Hono } from 'hono'
import { z } from 'zod'
import type { AppBindings } from '../../types'
import { requireClientUser, requirePermission } from '../../middleware/auth'
import { getShopClockAndCurrency, normalizeText, parsePositiveId } from '../../lib/shop-context'

const expenses = new Hono<AppBindings>()

expenses.use('*', requireClientUser)

const expenseSchema = z.object({
  Title: z.string().trim().min(2, 'Title is required').max(150),
  Category: z.enum(['raw_material', 'utilities', 'packaging', 'staff', 'other']),
  PaymentMode: z.enum(['cash', 'upi', 'card', 'bank']),
  Amount: z.number().positive('Amount must be greater than 0'),
  ExpenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date (YYYY-MM-DD)').optional(),
  Notes: z.string().trim().max(400).optional().nullable(),
})

// ── GET /api/owner/expenses ──────────────────────────────────────────────────
expenses.get('/', requirePermission('Expense_List', 'SelectPage'), async (c) => {
  const auth = c.get('authUser')!
  const clientId = auth.clientId!
  const { shop, clock } = await getShopClockAndCurrency(c.env.DB, clientId)
  const from = c.req.query('from') || clock.date
  const to = c.req.query('to') || clock.date
  const category = (c.req.query('category') || 'all').trim()

  const conditions = ['e.ClientID = ?', 'e.ExpenseDate >= ?', 'e.ExpenseDate <= ?']
  const params: unknown[] = [clientId, from, to]

  if (['raw_material', 'utilities', 'packaging', 'staff', 'other'].includes(category)) {
    conditions.push('e.Category = ?')
    params.push(category)
  }

  const { results } = await c.env.DB.prepare(
    `SELECT e.*, u.FullName AS RecordedByName
     FROM EXP_Expense e
     LEFT JOIN SEC_User u ON u.UserID = e.CreatedByUserID
     WHERE ${conditions.join(' AND ')}
     ORDER BY e.ExpenseDate DESC, e.ExpenseID DESC`
  )
    .bind(...params)
    .all()

  return c.json({
    data: {
      from,
      to,
      currencySymbol: shop?.CurrencySymbol ?? '₹',
      expenses: results,
    },
  })
})

// ── POST /api/owner/expenses ─────────────────────────────────────────────────
expenses.post('/', requirePermission('Expense_List', 'Insert'), async (c) => {
  const auth = c.get('authUser')!
  const clientId = auth.clientId!
  const body = await c.req.json().catch(() => null)
  const parsed = expenseSchema.safeParse(body)
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid expense' }, 400)

  const { clock } = await getShopClockAndCurrency(c.env.DB, clientId)
  const d = parsed.data

  const res = await c.env.DB.prepare(
    `INSERT INTO EXP_Expense (
       ClientID, Title, Category, PaymentMode, Amount, ExpenseDate, Notes, CreatedByUserID
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      clientId,
      d.Title,
      d.Category,
      d.PaymentMode,
      d.Amount,
      d.ExpenseDate ?? clock.date,
      normalizeText(d.Notes),
      auth.userId
    )
    .run()

  return c.json({ data: { ExpenseID: Number(res.meta.last_row_id) }, message: 'Expense recorded' }, 201)
})

// ── PUT /api/owner/expenses/:id ──────────────────────────────────────────────
expenses.put('/:id', requirePermission('Expense_List', 'Update'), async (c) => {
  const auth = c.get('authUser')!
  const expenseId = parsePositiveId(c.req.param('id'))
  if (!expenseId) return c.json({ error: 'Invalid expense ID' }, 400)

  const body = await c.req.json().catch(() => null)
  const parsed = expenseSchema.safeParse(body)
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid expense' }, 400)

  const d = parsed.data
  const res = await c.env.DB.prepare(
    `UPDATE EXP_Expense
     SET Title = ?, Category = ?, PaymentMode = ?, Amount = ?,
         ExpenseDate = COALESCE(?, ExpenseDate), Notes = ?,
         Modified = datetime('now'), ModifiedByUserID = ?
     WHERE ExpenseID = ? AND ClientID = ?`
  )
    .bind(d.Title, d.Category, d.PaymentMode, d.Amount, d.ExpenseDate ?? null, normalizeText(d.Notes), auth.userId, expenseId, auth.clientId!)
    .run()

  if ((res.meta.changes ?? 0) === 0) return c.json({ error: 'Expense not found' }, 404)
  return c.json({ message: 'Expense updated' })
})

// ── DELETE /api/owner/expenses/:id ───────────────────────────────────────────
expenses.delete('/:id', requirePermission('Expense_List', 'Delete'), async (c) => {
  const auth = c.get('authUser')!
  const expenseId = parsePositiveId(c.req.param('id'))
  if (!expenseId) return c.json({ error: 'Invalid expense ID' }, 400)

  const row = await c.env.DB.prepare(
    `SELECT ExpenseID, StockTransactionID FROM EXP_Expense WHERE ExpenseID = ? AND ClientID = ?`
  )
    .bind(expenseId, auth.clientId!)
    .first<{ ExpenseID: number; StockTransactionID: number | null }>()
  if (!row) return c.json({ error: 'Expense not found' }, 404)

  await c.env.DB.prepare(`DELETE FROM EXP_Expense WHERE ExpenseID = ? AND ClientID = ?`)
    .bind(expenseId, auth.clientId!)
    .run()

  return c.json({ message: 'Expense deleted' })
})

export default expenses
