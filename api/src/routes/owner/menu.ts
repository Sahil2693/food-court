import { Hono } from 'hono'
import { z } from 'zod'
import type { AppBindings } from '../../types'
import { requireClientUser, requirePermission } from '../../middleware/auth'
import { getShopClockAndCurrency, normalizeText, parsePositiveId, toDbFlag } from '../../lib/shop-context'

const menu = new Hono<AppBindings>()

menu.use('*', requireClientUser)

const categorySchema = z.object({
  Emoji: z.string().trim().max(16).optional().nullable(),
  SortOrder: z.number().int().default(0),
  IsActive: z.union([z.literal(0), z.literal(1), z.boolean()]).optional().default(1),
  Translations: z.record(z.string(), z.string().trim().min(1)).refine((m) => Object.keys(m).length > 0),
})

const itemSchema = z.object({
  CategoryID: z.number().int().positive(),
  Price: z.number().min(0),
  PrepTime: z.string().trim().max(40).optional().nullable(),
  IsJain: z.union([z.literal(0), z.literal(1), z.boolean()]).optional().default(0),
  IsBestseller: z.union([z.literal(0), z.literal(1), z.boolean()]).optional().default(0),
  IsSpicy: z.union([z.literal(0), z.literal(1), z.boolean()]).optional().default(0),
  ImgURL: z.string().trim().max(500).optional().nullable(),
  IsAvailable: z.union([z.literal(0), z.literal(1), z.boolean()]).optional().default(1),
  IsActive: z.union([z.literal(0), z.literal(1), z.boolean()]).optional().default(1),
  SortOrder: z.number().int().default(0),
  Translations: z.record(
    z.string(),
    z.object({
      Name: z.string().trim().min(1),
      ShortDesc: z.string().trim().optional().nullable(),
      FullDesc: z.string().trim().optional().nullable(),
    })
  ).refine((m) => Object.keys(m).length > 0),
})

const variantSchema = z.object({
  ItemID: z.number().int().positive(),
  Price: z.number().min(0),
  PortionMultiplier: z.number().positive().default(1.0),
  SortOrder: z.number().int().default(0),
  IsActive: z.union([z.literal(0), z.literal(1), z.boolean()]).optional().default(1),
  Translations: z.record(z.string(), z.string().trim().min(1)).refine((m) => Object.keys(m).length > 0),
})

const recipeSaveSchema = z.object({
  recipes: z.array(
    z.object({
      VariantID: z.number().int().positive().nullable().optional(),
      IngredientID: z.number().int().positive(),
      QuantityRequired: z.number().positive(),
      ShowOnMenu: z.union([z.literal(0), z.literal(1), z.boolean()]).optional().default(1),
    })
  ),
})

// ── CATEGORIES ───────────────────────────────────────────────────────────────
menu.get('/categories', requirePermission('Category_List', 'SelectPage'), async (c) => {
  const auth = c.get('authUser')!
  const clientId = auth.clientId!
  const { shop } = await getShopClockAndCurrency(c.env.DB, clientId)
  const lang = auth.preferredLanguageCode || shop?.DefaultLanguageCode || 'en'
  const defLang = shop?.DefaultLanguageCode || 'en'

  const { results: categories } = await c.env.DB.prepare(
    `SELECT cat.*,
            COALESCE(tReq.Name, tDef.Name, 'Category') AS Name,
            (SELECT COUNT(*) FROM MNU_Item i WHERE i.CategoryID = cat.CategoryID AND i.ClientID = cat.ClientID) AS ItemCount
     FROM MNU_Category cat
     LEFT JOIN MNU_CategoryTranslation tReq ON tReq.CategoryID = cat.CategoryID AND tReq.LanguageCode = ?
     LEFT JOIN MNU_CategoryTranslation tDef ON tDef.CategoryID = cat.CategoryID AND tDef.LanguageCode = ?
     WHERE cat.ClientID = ?
     ORDER BY cat.SortOrder ASC, cat.CategoryID ASC`
  )
    .bind(lang, defLang, clientId)
    .all<{ CategoryID: number }>()

  const { results: allTr } = await c.env.DB.prepare(
    `SELECT ct.CategoryID, ct.LanguageCode, ct.Name
     FROM MNU_CategoryTranslation ct
     JOIN MNU_Category cat ON cat.CategoryID = ct.CategoryID
     WHERE cat.ClientID = ?`
  )
    .bind(clientId)
    .all<{ CategoryID: number; LanguageCode: string; Name: string }>()

  const trMap = new Map<number, Record<string, string>>()
  for (const t of allTr) {
    const rec = trMap.get(t.CategoryID) ?? {}
    rec[t.LanguageCode] = t.Name
    trMap.set(t.CategoryID, rec)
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
      languages,
      categories: categories.map((cat) => ({ ...cat, Translations: trMap.get(cat.CategoryID) ?? {} })),
    },
  })
})

menu.post('/categories', requirePermission('Category_List', 'Insert'), async (c) => {
  const auth = c.get('authUser')!
  const clientId = auth.clientId!
  const body = await c.req.json().catch(() => null)
  const parsed = categorySchema.safeParse(body)
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid category' }, 400)

  const { Emoji, SortOrder, IsActive, Translations } = parsed.data
  const res = await c.env.DB.prepare(
    `INSERT INTO MNU_Category (ClientID, Emoji, SortOrder, IsActive, CreatedByUserID)
     VALUES (?, ?, ?, ?, ?)`
  )
    .bind(clientId, normalizeText(Emoji), SortOrder, toDbFlag(IsActive, 1), auth.userId)
    .run()

  const catId = Number(res.meta.last_row_id)
  const stmts = Object.entries(Translations).map(([lang, name]) =>
    c.env.DB.prepare(
      `INSERT INTO MNU_CategoryTranslation (CategoryID, LanguageCode, Name, CreatedByUserID)
       VALUES (?, ?, ?, ?)`
    ).bind(catId, lang, name.trim(), auth.userId)
  )
  await c.env.DB.batch(stmts)

  return c.json({ data: { CategoryID: catId }, message: 'Category created' }, 201)
})

menu.put('/categories/:id', requirePermission('Category_List', 'Update'), async (c) => {
  const auth = c.get('authUser')!
  const clientId = auth.clientId!
  const catId = parsePositiveId(c.req.param('id'))
  if (!catId) return c.json({ error: 'Invalid category ID' }, 400)

  const body = await c.req.json().catch(() => null)
  const parsed = categorySchema.safeParse(body)
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid category' }, 400)

  const exists = await c.env.DB.prepare(`SELECT CategoryID FROM MNU_Category WHERE CategoryID = ? AND ClientID = ?`)
    .bind(catId, clientId)
    .first()
  if (!exists) return c.json({ error: 'Category not found' }, 404)

  const { Emoji, SortOrder, IsActive, Translations } = parsed.data
  const stmts: D1PreparedStatement[] = [
    c.env.DB.prepare(
      `UPDATE MNU_Category
       SET Emoji = ?, SortOrder = ?, IsActive = ?, Modified = datetime('now'), ModifiedByUserID = ?
       WHERE CategoryID = ? AND ClientID = ?`
    ).bind(normalizeText(Emoji), SortOrder, toDbFlag(IsActive, 1), auth.userId, catId, clientId),
  ]

  for (const [lang, name] of Object.entries(Translations)) {
    stmts.push(
      c.env.DB.prepare(
        `INSERT INTO MNU_CategoryTranslation (CategoryID, LanguageCode, Name, CreatedByUserID)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(CategoryID, LanguageCode) DO UPDATE SET
           Name = excluded.Name, Modified = datetime('now'), ModifiedByUserID = excluded.CreatedByUserID`
      ).bind(catId, lang, name.trim(), auth.userId)
    )
  }

  await c.env.DB.batch(stmts)
  return c.json({ message: 'Category updated' })
})

// ── ITEMS, VARIANTS & RECIPES ────────────────────────────────────────────────
menu.get('/items', requirePermission('Menu_Item_List', 'SelectPage'), async (c) => {
  const auth = c.get('authUser')!
  const clientId = auth.clientId!
  const { shop } = await getShopClockAndCurrency(c.env.DB, clientId)
  const lang = auth.preferredLanguageCode || shop?.DefaultLanguageCode || 'en'
  const defLang = shop?.DefaultLanguageCode || 'en'

  const { results: items } = await c.env.DB.prepare(
    `SELECT i.*,
            COALESCE(tReq.Name, tDef.Name, 'Item') AS Name,
            COALESCE(tReq.ShortDesc, tDef.ShortDesc) AS ShortDesc,
            COALESCE(catReq.Name, catDef.Name, 'Category') AS CategoryName
     FROM MNU_Item i
     LEFT JOIN MNU_ItemTranslation tReq ON tReq.ItemID = i.ItemID AND tReq.LanguageCode = ?
     LEFT JOIN MNU_ItemTranslation tDef ON tDef.ItemID = i.ItemID AND tDef.LanguageCode = ?
     LEFT JOIN MNU_CategoryTranslation catReq ON catReq.CategoryID = i.CategoryID AND catReq.LanguageCode = ?
     LEFT JOIN MNU_CategoryTranslation catDef ON catDef.CategoryID = i.CategoryID AND catDef.LanguageCode = ?
     WHERE i.ClientID = ?
     ORDER BY i.CategoryID ASC, i.SortOrder ASC, i.ItemID ASC`
  )
    .bind(lang, defLang, lang, defLang, clientId)
    .all<{ ItemID: number; Price: number }>()

  const { results: allItemTr } = await c.env.DB.prepare(
    `SELECT it.ItemID, it.LanguageCode, it.Name, it.ShortDesc, it.FullDesc
     FROM MNU_ItemTranslation it
     JOIN MNU_Item i ON i.ItemID = it.ItemID
     WHERE i.ClientID = ?`
  )
    .bind(clientId)
    .all<{ ItemID: number; LanguageCode: string; Name: string; ShortDesc: string | null; FullDesc: string | null }>()

  const itemTrMap = new Map<number, Record<string, { Name: string; ShortDesc: string; FullDesc: string }>>()
  for (const t of allItemTr) {
    const rec = itemTrMap.get(t.ItemID) ?? {}
    rec[t.LanguageCode] = { Name: t.Name, ShortDesc: t.ShortDesc ?? '', FullDesc: t.FullDesc ?? '' }
    itemTrMap.set(t.ItemID, rec)
  }

  const { results: variants } = await c.env.DB.prepare(
    `SELECT v.*, COALESCE(vtReq.Label, vtDef.Label, 'Regular') AS Label
     FROM MNU_ItemVariant v
     LEFT JOIN MNU_ItemVariantTranslation vtReq ON vtReq.VariantID = v.VariantID AND vtReq.LanguageCode = ?
     LEFT JOIN MNU_ItemVariantTranslation vtDef ON vtDef.VariantID = v.VariantID AND vtDef.LanguageCode = ?
     WHERE v.ClientID = ?
     ORDER BY v.SortOrder ASC, v.VariantID ASC`
  )
    .bind(lang, defLang, clientId)
    .all<{ VariantID: number; ItemID: number }>()

  const { results: allVarTr } = await c.env.DB.prepare(
    `SELECT vt.VariantID, vt.LanguageCode, vt.Label
     FROM MNU_ItemVariantTranslation vt
     JOIN MNU_ItemVariant v ON v.VariantID = vt.VariantID
     WHERE v.ClientID = ?`
  )
    .bind(clientId)
    .all<{ VariantID: number; LanguageCode: string; Label: string }>()

  const varTrMap = new Map<number, Record<string, string>>()
  for (const t of allVarTr) {
    const rec = varTrMap.get(t.VariantID) ?? {}
    rec[t.LanguageCode] = t.Label
    varTrMap.set(t.VariantID, rec)
  }

  const { results: recipes } = await c.env.DB.prepare(
    `SELECT ii.ItemIngredientID, ii.ItemID, ii.VariantID, ii.IngredientID, ii.QuantityRequired, ii.ShowOnMenu,
            ing.Unit, ing.AvgCostPerUnit,
            COALESCE(itReq.Name, itDef.Name, 'Ingredient') AS IngredientName
     FROM MNU_ItemIngredient ii
     JOIN INV_Ingredient ing ON ing.IngredientID = ii.IngredientID AND ing.ClientID = ii.ClientID
     LEFT JOIN INV_IngredientTranslation itReq ON itReq.IngredientID = ing.IngredientID AND itReq.LanguageCode = ?
     LEFT JOIN INV_IngredientTranslation itDef ON itDef.IngredientID = ing.IngredientID AND itDef.LanguageCode = ?
     WHERE ii.ClientID = ?`
  )
    .bind(lang, defLang, clientId)
    .all<{ ItemID: number; VariantID: number | null; QuantityRequired: number; AvgCostPerUnit: number }>()

  const varsByItem = new Map<number, unknown[]>()
  for (const v of variants) {
    const list = varsByItem.get(v.ItemID) ?? []
    list.push({ ...v, Translations: varTrMap.get(v.VariantID) ?? {} })
    varsByItem.set(v.ItemID, list)
  }

  const recipesByItem = new Map<number, typeof recipes>()
  for (const r of recipes) {
    const list = recipesByItem.get(r.ItemID) ?? []
    list.push(r)
    recipesByItem.set(r.ItemID, list)
  }

  const enriched = items.map((item) => {
    const itemRecipes = recipesByItem.get(item.ItemID) ?? []
    const baseCost = itemRecipes
      .filter((r) => r.VariantID === null)
      .reduce((sum, r) => sum + r.QuantityRequired * r.AvgCostPerUnit, 0)
    return {
      ...item,
      Translations: itemTrMap.get(item.ItemID) ?? {},
      Variants: varsByItem.get(item.ItemID) ?? [],
      Recipes: itemRecipes,
      EstimatedRecipeCost: Math.round(baseCost * 100) / 100,
    }
  })

  return c.json({ data: { currencySymbol: shop?.CurrencySymbol ?? '₹', items: enriched } })
})

menu.post('/items', requirePermission('Menu_Item_List', 'Insert'), async (c) => {
  const auth = c.get('authUser')!
  const clientId = auth.clientId!
  const body = await c.req.json().catch(() => null)
  const parsed = itemSchema.safeParse(body)
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid item input' }, 400)

  const d = parsed.data
  const catOk = await c.env.DB.prepare(`SELECT CategoryID FROM MNU_Category WHERE CategoryID = ? AND ClientID = ?`)
    .bind(d.CategoryID, clientId)
    .first()
  if (!catOk) return c.json({ error: 'Selected category does not belong to this shop' }, 400)

  const res = await c.env.DB.prepare(
    `INSERT INTO MNU_Item (
       ClientID, CategoryID, Price, PrepTime, IsJain, IsBestseller, IsSpicy,
       ImgURL, IsAvailable, IsActive, SortOrder, CreatedByUserID
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      clientId,
      d.CategoryID,
      d.Price,
      normalizeText(d.PrepTime),
      toDbFlag(d.IsJain, 0),
      toDbFlag(d.IsBestseller, 0),
      toDbFlag(d.IsSpicy, 0),
      normalizeText(d.ImgURL),
      toDbFlag(d.IsAvailable, 1),
      toDbFlag(d.IsActive, 1),
      d.SortOrder,
      auth.userId
    )
    .run()

  const itemId = Number(res.meta.last_row_id)
  const stmts = Object.entries(d.Translations).map(([lang, tr]) =>
    c.env.DB.prepare(
      `INSERT INTO MNU_ItemTranslation (ItemID, LanguageCode, Name, ShortDesc, FullDesc, CreatedByUserID)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).bind(itemId, lang, tr.Name.trim(), normalizeText(tr.ShortDesc), normalizeText(tr.FullDesc), auth.userId)
  )
  await c.env.DB.batch(stmts)

  return c.json({ data: { ItemID: itemId }, message: 'Menu item created' }, 201)
})

menu.put('/items/:id', requirePermission('Menu_Item_List', 'Update'), async (c) => {
  const auth = c.get('authUser')!
  const clientId = auth.clientId!
  const itemId = parsePositiveId(c.req.param('id'))
  if (!itemId) return c.json({ error: 'Invalid item ID' }, 400)

  const body = await c.req.json().catch(() => null)
  const parsed = itemSchema.safeParse(body)
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid item input' }, 400)

  const d = parsed.data
  const existing = await c.env.DB.prepare(`SELECT ItemID FROM MNU_Item WHERE ItemID = ? AND ClientID = ?`)
    .bind(itemId, clientId)
    .first()
  if (!existing) return c.json({ error: 'Menu item not found' }, 404)

  const stmts: D1PreparedStatement[] = [
    c.env.DB.prepare(
      `UPDATE MNU_Item
       SET CategoryID = ?, Price = ?, PrepTime = ?, IsJain = ?, IsBestseller = ?, IsSpicy = ?,
           ImgURL = ?, IsAvailable = ?, IsActive = ?, SortOrder = ?,
           Modified = datetime('now'), ModifiedByUserID = ?
       WHERE ItemID = ? AND ClientID = ?`
    ).bind(
      d.CategoryID,
      d.Price,
      normalizeText(d.PrepTime),
      toDbFlag(d.IsJain, 0),
      toDbFlag(d.IsBestseller, 0),
      toDbFlag(d.IsSpicy, 0),
      normalizeText(d.ImgURL),
      toDbFlag(d.IsAvailable, 1),
      toDbFlag(d.IsActive, 1),
      d.SortOrder,
      auth.userId,
      itemId,
      clientId
    ),
  ]

  for (const [lang, tr] of Object.entries(d.Translations)) {
    stmts.push(
      c.env.DB.prepare(
        `INSERT INTO MNU_ItemTranslation (ItemID, LanguageCode, Name, ShortDesc, FullDesc, CreatedByUserID)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(ItemID, LanguageCode) DO UPDATE SET
           Name = excluded.Name,
           ShortDesc = excluded.ShortDesc,
           FullDesc = excluded.FullDesc,
           Modified = datetime('now'),
           ModifiedByUserID = excluded.CreatedByUserID`
      ).bind(itemId, lang, tr.Name.trim(), normalizeText(tr.ShortDesc), normalizeText(tr.FullDesc), auth.userId)
    )
  }

  await c.env.DB.batch(stmts)
  return c.json({ message: 'Menu item updated' })
})

// 1-tap Sold-Out / Available toggle
menu.patch('/items/:id/availability', requirePermission('Menu_Item_List', 'Update'), async (c) => {
  const auth = c.get('authUser')!
  const itemId = parsePositiveId(c.req.param('id'))
  if (!itemId) return c.json({ error: 'Invalid item ID' }, 400)

  const body = await c.req.json().catch(() => null)
  const parsed = z
    .object({ IsAvailable: z.union([z.literal(0), z.literal(1), z.boolean()]) })
    .safeParse(body)
  if (!parsed.success) return c.json({ error: 'IsAvailable required' }, 400)

  const flag = toDbFlag(parsed.data.IsAvailable, 1)
  await c.env.DB.prepare(
    `UPDATE MNU_Item SET IsAvailable = ?, Modified = datetime('now'), ModifiedByUserID = ?
     WHERE ItemID = ? AND ClientID = ?`
  )
    .bind(flag, auth.userId, itemId, auth.clientId!)
    .run()

  return c.json({ data: { IsAvailable: flag }, message: flag === 1 ? 'Marked Available' : 'Marked Sold Out' })
})

// ── VARIANTS ─────────────────────────────────────────────────────────────────
menu.post('/variants', requirePermission('Menu_Item_List', 'Insert'), async (c) => {
  const auth = c.get('authUser')!
  const clientId = auth.clientId!
  const body = await c.req.json().catch(() => null)
  const parsed = variantSchema.safeParse(body)
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid variant' }, 400)

  const d = parsed.data
  const itemOk = await c.env.DB.prepare(`SELECT ItemID FROM MNU_Item WHERE ItemID = ? AND ClientID = ?`)
    .bind(d.ItemID, clientId)
    .first()
  if (!itemOk) return c.json({ error: 'Item not found' }, 404)

  const res = await c.env.DB.prepare(
    `INSERT INTO MNU_ItemVariant (ClientID, ItemID, Price, PortionMultiplier, SortOrder, IsActive, CreatedByUserID)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(clientId, d.ItemID, d.Price, d.PortionMultiplier, d.SortOrder, toDbFlag(d.IsActive, 1), auth.userId)
    .run()

  const varId = Number(res.meta.last_row_id)
  const stmts = Object.entries(d.Translations).map(([lang, label]) =>
    c.env.DB.prepare(
      `INSERT INTO MNU_ItemVariantTranslation (VariantID, LanguageCode, Label, CreatedByUserID)
       VALUES (?, ?, ?, ?)`
    ).bind(varId, lang, label.trim(), auth.userId)
  )
  await c.env.DB.batch(stmts)
  return c.json({ data: { VariantID: varId }, message: 'Variant created' }, 201)
})

menu.put('/variants/:id', requirePermission('Menu_Item_List', 'Update'), async (c) => {
  const auth = c.get('authUser')!
  const clientId = auth.clientId!
  const varId = parsePositiveId(c.req.param('id'))
  if (!varId) return c.json({ error: 'Invalid variant ID' }, 400)

  const body = await c.req.json().catch(() => null)
  const parsed = variantSchema.safeParse(body)
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid variant' }, 400)

  const d = parsed.data
  const stmts: D1PreparedStatement[] = [
    c.env.DB.prepare(
      `UPDATE MNU_ItemVariant
       SET Price = ?, PortionMultiplier = ?, SortOrder = ?, IsActive = ?,
           Modified = datetime('now'), ModifiedByUserID = ?
       WHERE VariantID = ? AND ClientID = ?`
    ).bind(d.Price, d.PortionMultiplier, d.SortOrder, toDbFlag(d.IsActive, 1), auth.userId, varId, clientId),
  ]
  for (const [lang, label] of Object.entries(d.Translations)) {
    stmts.push(
      c.env.DB.prepare(
        `INSERT INTO MNU_ItemVariantTranslation (VariantID, LanguageCode, Label, CreatedByUserID)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(VariantID, LanguageCode) DO UPDATE SET
           Label = excluded.Label, Modified = datetime('now'), ModifiedByUserID = excluded.CreatedByUserID`
      ).bind(varId, lang, label.trim(), auth.userId)
    )
  }
  await c.env.DB.batch(stmts)
  return c.json({ message: 'Variant updated' })
})

// ── RECIPES (MNU_ItemIngredient sync) ────────────────────────────────────────
menu.put('/items/:id/recipes', requirePermission('Menu_Item_List', 'Update'), async (c) => {
  const auth = c.get('authUser')!
  const clientId = auth.clientId!
  const itemId = parsePositiveId(c.req.param('id'))
  if (!itemId) return c.json({ error: 'Invalid item ID' }, 400)

  const body = await c.req.json().catch(() => null)
  const parsed = recipeSaveSchema.safeParse(body)
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid recipe payload' }, 400)

  const itemOk = await c.env.DB.prepare(`SELECT ItemID FROM MNU_Item WHERE ItemID = ? AND ClientID = ?`)
    .bind(itemId, clientId)
    .first()
  if (!itemOk) return c.json({ error: 'Menu item not found' }, 404)

  const stmts: D1PreparedStatement[] = [
    c.env.DB.prepare(`DELETE FROM MNU_ItemIngredient WHERE ClientID = ? AND ItemID = ?`).bind(clientId, itemId),
  ]

  for (const r of parsed.data.recipes) {
    stmts.push(
      c.env.DB.prepare(
        `INSERT INTO MNU_ItemIngredient (
           ClientID, ItemID, VariantID, IngredientID, QuantityRequired, ShowOnMenu, CreatedByUserID
         ) VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        clientId,
        itemId,
        r.VariantID ?? null,
        r.IngredientID,
        r.QuantityRequired,
        toDbFlag(r.ShowOnMenu, 1),
        auth.userId
      )
    )
  }

  await c.env.DB.batch(stmts)
  return c.json({ message: 'Recipe ingredients updated' })
})

export default menu
