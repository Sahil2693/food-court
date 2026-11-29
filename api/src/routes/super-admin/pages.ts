import { Hono } from 'hono'
import { z } from 'zod'
import type { AppBindings } from '../../types'

const pages = new Hono<AppBindings>()

const pagePayloadSchema = z.object({
  SubModuleID: z.number().int().positive('SubModuleID must be a positive integer'),
  PageName: z
    .string()
    .trim()
    .min(2, 'Page name must be at least 2 characters')
    .max(100, 'Page name must be at most 100 characters'),
  PageNo: z.number().int().positive('Page number must be a positive integer'),
  PageURL: z
    .string()
    .trim()
    .max(200, 'Page URL must be at most 200 characters')
    .optional()
    .nullable(),
  Description: z
    .string()
    .trim()
    .max(500, 'Description must be at most 500 characters')
    .optional()
    .nullable(),
  IsActive: z.union([z.literal(0), z.literal(1), z.boolean()]).optional().default(1),
})

const statusSchema = z.object({
  IsActive: z.union([z.literal(0), z.literal(1), z.boolean()]),
})

function toDbFlag(val: 0 | 1 | boolean | undefined, fallback: 0 | 1 = 1): 0 | 1 {
  if (val === undefined) return fallback
  if (typeof val === 'boolean') return val ? 1 : 0
  return val === 1 ? 1 : 0
}

function normalizeText(val: string | null | undefined): string | null {
  if (val === undefined || val === null) return null
  const trimmed = val.trim()
  return trimmed.length > 0 ? trimmed : null
}

function parsePositiveId(raw: string | undefined): number | null {
  if (!raw) return null
  const num = Number(raw)
  return Number.isInteger(num) && num > 0 ? num : null
}

// ── GET /api/super-admin/pages/combo (SelectComboBox) ─────────────────────────
pages.get('/combo', async (c) => {
  const subModuleId = parsePositiveId(c.req.query('subModuleId'))

  const conditions = ['IsActive = 1']
  const params: unknown[] = []

  if (subModuleId) {
    conditions.push('SubModuleID = ?')
    params.push(subModuleId)
  }

  const sql = `
    SELECT PageID, PageName, PageURL
    FROM SEC_Page
    WHERE ${conditions.join(' AND ')}
    ORDER BY PageNo ASC, PageID ASC
  `

  const { results } = await c.env.DB.prepare(sql).bind(...params).all()
  return c.json({ data: results })
})

// ── GET /api/super-admin/pages (SelectPage) ───────────────────────────────────
pages.get('/', async (c) => {
  const subModuleId = parsePositiveId(c.req.query('subModuleId'))
  const moduleId = parsePositiveId(c.req.query('moduleId'))
  const search = (c.req.query('search') ?? '').trim()
  const isActiveParam = c.req.query('isActive') ?? 'all'

  const conditions: string[] = []
  const params: unknown[] = []

  if (subModuleId) {
    conditions.push(`p.SubModuleID = ?`)
    params.push(subModuleId)
  }

  if (moduleId) {
    conditions.push(`sm.ModuleID = ?`)
    params.push(moduleId)
  }

  if (search.length > 0) {
    conditions.push(`(p.PageName LIKE ? OR COALESCE(p.PageURL, '') LIKE ? OR COALESCE(p.Description, '') LIKE ?)`)
    const like = `%${search}%`
    params.push(like, like, like)
  }

  if (isActiveParam === '1' || isActiveParam === '0') {
    conditions.push(`p.IsActive = ?`)
    params.push(Number(isActiveParam))
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''

  const sql = `
    SELECT
      p.PageID,
      p.SubModuleID,
      sm.Label AS SubModuleName,
      sm.ModuleID,
      m.Label AS ModuleName,
      p.PageName,
      p.PageNo,
      p.PageURL,
      p.Description,
      p.IsActive,
      p.Created,
      p.CreatedByUserID,
      p.Modified,
      p.ModifiedByUserID,
      cu.Username AS CreatedByUsername,
      mu.Username AS ModifiedByUsername,
      (SELECT COUNT(*) FROM SEC_PageOperation po WHERE po.PageID = p.PageID AND po.IsActive = 1) AS OperationCount,
      (SELECT COUNT(*) FROM SEC_RolePage rp WHERE rp.PageID = p.PageID AND rp.IsActive = 1) AS RoleCount
    FROM SEC_Page p
    JOIN SEC_SubModule sm ON sm.SubModuleID = p.SubModuleID
    JOIN SEC_Module m ON m.ModuleID = sm.ModuleID
    LEFT JOIN SEC_User cu ON cu.UserID = p.CreatedByUserID
    LEFT JOIN SEC_User mu ON mu.UserID = p.ModifiedByUserID
    ${whereClause}
    ORDER BY p.PageNo ASC, p.PageID ASC
  `

  const { results } = await c.env.DB.prepare(sql).bind(...params).all()
  return c.json({ data: results })
})

// ── GET /api/super-admin/pages/:id (SelectPK / SelectView) ────────────────────
pages.get('/:id', async (c) => {
  const pageId = parsePositiveId(c.req.param('id'))
  if (!pageId) {
    return c.json({ error: 'Invalid page ID' }, 400)
  }

  const item = await c.env.DB.prepare(
    `SELECT
      p.PageID,
      p.SubModuleID,
      sm.Label AS SubModuleName,
      sm.ModuleID,
      m.Label AS ModuleName,
      p.PageName,
      p.PageNo,
      p.PageURL,
      p.Description,
      p.IsActive,
      p.Created,
      p.CreatedByUserID,
      p.Modified,
      p.ModifiedByUserID,
      cu.Username AS CreatedByUsername,
      mu.Username AS ModifiedByUsername,
      (SELECT COUNT(*) FROM SEC_PageOperation po WHERE po.PageID = p.PageID AND po.IsActive = 1) AS OperationCount,
      (SELECT COUNT(*) FROM SEC_RolePage rp WHERE rp.PageID = p.PageID AND rp.IsActive = 1) AS RoleCount
    FROM SEC_Page p
    JOIN SEC_SubModule sm ON sm.SubModuleID = p.SubModuleID
    JOIN SEC_Module m ON m.ModuleID = sm.ModuleID
    LEFT JOIN SEC_User cu ON cu.UserID = p.CreatedByUserID
    LEFT JOIN SEC_User mu ON mu.UserID = p.ModifiedByUserID
    WHERE p.PageID = ?`
  )
    .bind(pageId)
    .first()

  if (!item) {
    return c.json({ error: 'Page not found' }, 404)
  }

  return c.json({ data: item })
})

// ── POST /api/super-admin/pages (Insert) ──────────────────────────────────────
pages.post('/', async (c) => {
  const body = await c.req.json().catch(() => null)
  const parsed = pagePayloadSchema.safeParse(body)
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid request payload' },
      400
    )
  }

  const subModuleId = parsed.data.SubModuleID
  const pageName = parsed.data.PageName.trim()
  const pageNo = parsed.data.PageNo
  const pageURL = normalizeText(parsed.data.PageURL)
  const description = normalizeText(parsed.data.Description)
  const isActive = toDbFlag(parsed.data.IsActive, 1)
  const actorId = c.get('userId') ?? null

  const subModuleExists = await c.env.DB.prepare(
    `SELECT SubModuleID FROM SEC_SubModule WHERE SubModuleID = ?`
  )
    .bind(subModuleId)
    .first()

  if (!subModuleExists) {
    return c.json({ error: 'Referenced submodule does not exist' }, 400)
  }

  const duplicateName = await c.env.DB.prepare(
    `SELECT PageID FROM SEC_Page WHERE PageName = ? COLLATE NOCASE`
  )
    .bind(pageName)
    .first<{ PageID: number }>()

  if (duplicateName) {
    return c.json({ error: `Page with name "${pageName}" already exists` }, 409)
  }

  const duplicateNo = await c.env.DB.prepare(
    `SELECT PageID FROM SEC_Page WHERE PageNo = ?`
  )
    .bind(pageNo)
    .first<{ PageID: number }>()

  if (duplicateNo) {
    return c.json({ error: `Page with number ${pageNo} already exists` }, 409)
  }

  const res = await c.env.DB.prepare(
    `INSERT INTO SEC_Page (SubModuleID, PageName, PageNo, PageURL, Description, IsActive, CreatedByUserID, Modified, ModifiedByUserID)
     VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL)`
  )
    .bind(subModuleId, pageName, pageNo, pageURL, description, isActive, actorId)
    .run()

  const created = await c.env.DB.prepare(
    `SELECT
      p.PageID,
      p.SubModuleID,
      sm.Label AS SubModuleName,
      sm.ModuleID,
      m.Label AS ModuleName,
      p.PageName,
      p.PageNo,
      p.PageURL,
      p.Description,
      p.IsActive,
      p.Created,
      p.CreatedByUserID,
      p.Modified,
      p.ModifiedByUserID
    FROM SEC_Page p
    JOIN SEC_SubModule sm ON sm.SubModuleID = p.SubModuleID
    JOIN SEC_Module m ON m.ModuleID = sm.ModuleID
    WHERE p.PageID = ?`
  )
    .bind(res.meta.last_row_id)
    .first()

  return c.json({ data: created, message: 'Page created successfully' }, 201)
})

// ── PUT /api/super-admin/pages/:id (Update) ───────────────────────────────────
pages.put('/:id', async (c) => {
  const pageId = parsePositiveId(c.req.param('id'))
  if (!pageId) {
    return c.json({ error: 'Invalid page ID' }, 400)
  }

  const body = await c.req.json().catch(() => null)
  const parsed = pagePayloadSchema.safeParse(body)
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid request payload' },
      400
    )
  }

  const current = await c.env.DB.prepare(
    `SELECT PageID, PageName FROM SEC_Page WHERE PageID = ?`
  )
    .bind(pageId)
    .first<{ PageID: number; PageName: string }>()

  if (!current) {
    return c.json({ error: 'Page not found' }, 404)
  }

  const subModuleId = parsed.data.SubModuleID
  const pageName = parsed.data.PageName.trim()
  const pageNo = parsed.data.PageNo
  const pageURL = normalizeText(parsed.data.PageURL)
  const description = normalizeText(parsed.data.Description)
  const isActive = toDbFlag(parsed.data.IsActive, 1)
  const actorId = c.get('userId') ?? null

  const subModuleExists = await c.env.DB.prepare(
    `SELECT SubModuleID FROM SEC_SubModule WHERE SubModuleID = ?`
  )
    .bind(subModuleId)
    .first()

  if (!subModuleExists) {
    return c.json({ error: 'Referenced submodule does not exist' }, 400)
  }

  const duplicateName = await c.env.DB.prepare(
    `SELECT PageID FROM SEC_Page WHERE PageName = ? COLLATE NOCASE AND PageID != ?`
  )
    .bind(pageName, pageId)
    .first<{ PageID: number }>()

  if (duplicateName) {
    return c.json({ error: `Page with name "${pageName}" already exists` }, 409)
  }

  const duplicateNo = await c.env.DB.prepare(
    `SELECT PageID FROM SEC_Page WHERE PageNo = ? AND PageID != ?`
  )
    .bind(pageNo, pageId)
    .first<{ PageID: number }>()

  if (duplicateNo) {
    return c.json({ error: `Page with number ${pageNo} already exists` }, 409)
  }

  await c.env.DB.prepare(
    `UPDATE SEC_Page
     SET SubModuleID = ?,
         PageName = ?,
         PageNo = ?,
         PageURL = ?,
         Description = ?,
         IsActive = ?,
         Modified = datetime('now'),
         ModifiedByUserID = ?
     WHERE PageID = ?`
  )
    .bind(subModuleId, pageName, pageNo, pageURL, description, isActive, actorId, pageId)
    .run()

  const updated = await c.env.DB.prepare(
    `SELECT
      p.PageID,
      p.SubModuleID,
      sm.Label AS SubModuleName,
      sm.ModuleID,
      m.Label AS ModuleName,
      p.PageName,
      p.PageNo,
      p.PageURL,
      p.Description,
      p.IsActive,
      p.Created,
      p.CreatedByUserID,
      p.Modified,
      p.ModifiedByUserID
    FROM SEC_Page p
    JOIN SEC_SubModule sm ON sm.SubModuleID = p.SubModuleID
    JOIN SEC_Module m ON m.ModuleID = sm.ModuleID
    WHERE p.PageID = ?`
  )
    .bind(pageId)
    .first()

  return c.json({ data: updated, message: 'Page updated successfully' })
})

// ── PATCH /api/super-admin/pages/:id/status (Quick Active Toggle) ─────────────
pages.patch('/:id/status', async (c) => {
  const pageId = parsePositiveId(c.req.param('id'))
  if (!pageId) {
    return c.json({ error: 'Invalid page ID' }, 400)
  }

  const body = await c.req.json().catch(() => null)
  const parsed = statusSchema.safeParse(body)
  if (!parsed.success) {
    return c.json({ error: 'Invalid IsActive value' }, 400)
  }

  const current = await c.env.DB.prepare(
    `SELECT PageID, PageName FROM SEC_Page WHERE PageID = ?`
  )
    .bind(pageId)
    .first<{ PageID: number; PageName: string }>()

  if (!current) {
    return c.json({ error: 'Page not found' }, 404)
  }

  const isActive = toDbFlag(parsed.data.IsActive)
  const actorId = c.get('userId') ?? null

  await c.env.DB.prepare(
    `UPDATE SEC_Page
     SET IsActive = ?, Modified = datetime('now'), ModifiedByUserID = ?
     WHERE PageID = ?`
  )
    .bind(isActive, actorId, pageId)
    .run()

  return c.json({
    data: { PageID: pageId, IsActive: isActive },
    message: isActive === 1 ? 'Page activated' : 'Page deactivated',
  })
})

// ── DELETE /api/super-admin/pages/:id (Delete - respects ON DELETE RESTRICT) ──
pages.delete('/:id', async (c) => {
  const pageId = parsePositiveId(c.req.param('id'))
  if (!pageId) {
    return c.json({ error: 'Invalid page ID' }, 400)
  }

  const current = await c.env.DB.prepare(
    `SELECT PageID, PageName FROM SEC_Page WHERE PageID = ?`
  )
    .bind(pageId)
    .first<{ PageID: number; PageName: string }>()

  if (!current) {
    return c.json({ error: 'Page not found' }, 404)
  }

  const refs = await c.env.DB.prepare(
    `SELECT
       (SELECT COUNT(*) FROM SEC_PageOperation WHERE PageID = ?) AS pageOpRefs,
       (SELECT COUNT(*) FROM SEC_RolePage WHERE PageID = ?) AS rolePageRefs,
       (SELECT COUNT(*) FROM SEC_Menu WHERE PageID = ?) AS menuRefs`
  )
    .bind(pageId, pageId, pageId)
    .first<{ pageOpRefs: number; rolePageRefs: number; menuRefs: number }>()

  const totalRefs = (refs?.pageOpRefs ?? 0) + (refs?.rolePageRefs ?? 0) + (refs?.menuRefs ?? 0)
  if (totalRefs > 0) {
    return c.json(
      {
        error: `Cannot delete page "${current.PageName}" because it is linked to ${refs?.pageOpRefs ?? 0} operation mapping(s), ${refs?.rolePageRefs ?? 0} role permission(s), and ${refs?.menuRefs ?? 0} menu item(s). Deactivate it instead.`,
        canDeactivate: true,
      },
      409
    )
  }

  await c.env.DB.prepare(`DELETE FROM SEC_Page WHERE PageID = ?`).bind(pageId).run()
  return c.json({ message: `Page "${current.PageName}" deleted permanently` })
})

export default pages
