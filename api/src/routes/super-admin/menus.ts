import { Hono } from 'hono'
import { z } from 'zod'
import type { AppBindings } from '../../types'

const menus = new Hono<AppBindings>()

const menuPayloadSchema = z.object({
  MenuName: z
    .string()
    .trim()
    .min(2, 'Menu name must be at least 2 characters')
    .max(100, 'Menu name must be at most 100 characters'),
  DisplayName: z
    .string()
    .trim()
    .min(1, 'Display name is required')
    .max(100, 'Display name must be at most 100 characters'),
  MenuNo: z.number().int().positive().optional().nullable(),
  ModuleID: z.number().int().positive().optional().nullable(),
  SubModuleID: z.number().int().positive().optional().nullable(),
  ParentMenuID: z.number().int().positive().optional().nullable(),
  PageID: z.number().int().positive().optional().nullable(),
  IconClassName: z.string().trim().max(80).optional().nullable(),
  Sequence: z.number().int().optional().default(0),
  Description: z.string().trim().max(500).optional().nullable(),
  IsActive: z.union([z.literal(0), z.literal(1), z.boolean()]).optional().default(1),
  IsDeveloperMenu: z.union([z.literal(0), z.literal(1), z.boolean()]).optional().default(0),
  IsExternalURL: z.union([z.literal(0), z.literal(1), z.boolean()]).optional().default(0),
  IsForMobileApp: z.union([z.literal(0), z.literal(1), z.boolean()]).optional().default(0),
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

// ── GET /api/super-admin/menus (List with filters and child counts) ──────────
menus.get('/', async (c) => {
  const moduleId = parsePositiveId(c.req.query('moduleId'))
  const isActiveParam = c.req.query('isActive') ?? 'all'
  const isDevParam = c.req.query('isDeveloperMenu') ?? 'all'
  const search = (c.req.query('search') ?? '').trim()

  const conditions: string[] = []
  const params: unknown[] = []

  if (moduleId) {
    conditions.push(`m.ModuleID = ?`)
    params.push(moduleId)
  }

  if (isActiveParam === '1' || isActiveParam === '0') {
    conditions.push(`m.IsActive = ?`)
    params.push(Number(isActiveParam))
  }

  if (isDevParam === '1' || isDevParam === '0') {
    conditions.push(`m.IsDeveloperMenu = ?`)
    params.push(Number(isDevParam))
  }

  if (search.length > 0) {
    conditions.push(`(m.MenuName LIKE ? OR m.DisplayName LIKE ? OR COALESCE(m.Description, '') LIKE ?)`)
    const like = `%${search}%`
    params.push(like, like, like)
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''

  const sql = `
    SELECT
      m.MenuID,
      m.ModuleID,
      m.SubModuleID,
      m.ParentMenuID,
      m.PageID,
      m.MenuName,
      m.MenuNo,
      m.DisplayName,
      m.IconClassName,
      m.Sequence,
      m.IsActive,
      m.IsDeveloperMenu,
      m.IsExternalURL,
      m.IsForMobileApp,
      m.Description,
      m.Created,
      m.CreatedByUserID,
      m.Modified,
      m.ModifiedByUserID,
      mod.Label AS ModuleName,
      sm.Label AS SubModuleName,
      p.PageName AS PageName,
      p.PageURL AS PageURL,
      pm.DisplayName AS ParentDisplayName,
      cu.Username AS CreatedByUsername,
      mu.Username AS ModifiedByUsername,
      (SELECT COUNT(*) FROM SEC_Menu cm WHERE cm.ParentMenuID = m.MenuID) AS ChildCount
    FROM SEC_Menu m
    LEFT JOIN SEC_Module mod ON mod.ModuleID = m.ModuleID
    LEFT JOIN SEC_SubModule sm ON sm.SubModuleID = m.SubModuleID
    LEFT JOIN SEC_Page p ON p.PageID = m.PageID
    LEFT JOIN SEC_Menu pm ON pm.MenuID = m.ParentMenuID
    LEFT JOIN SEC_User cu ON cu.UserID = m.CreatedByUserID
    LEFT JOIN SEC_User mu ON mu.UserID = m.ModifiedByUserID
    ${whereClause}
    ORDER BY COALESCE(m.Sequence, 0) ASC, m.MenuID ASC
  `

  const { results } = await c.env.DB.prepare(sql).bind(...params).all()
  return c.json({ data: results })
})

// ── GET /api/super-admin/menus/:id (SelectPK / SelectView) ───────────────────
menus.get('/:id', async (c) => {
  const menuId = parsePositiveId(c.req.param('id'))
  if (!menuId) {
    return c.json({ error: 'Invalid menu ID' }, 400)
  }

  const item = await c.env.DB.prepare(
    `SELECT
      m.MenuID,
      m.ModuleID,
      m.SubModuleID,
      m.ParentMenuID,
      m.PageID,
      m.MenuName,
      m.MenuNo,
      m.DisplayName,
      m.IconClassName,
      m.Sequence,
      m.IsActive,
      m.IsDeveloperMenu,
      m.IsExternalURL,
      m.IsForMobileApp,
      m.Description,
      m.Created,
      m.CreatedByUserID,
      m.Modified,
      m.ModifiedByUserID,
      mod.Label AS ModuleName,
      sm.Label AS SubModuleName,
      p.PageName AS PageName,
      p.PageURL AS PageURL,
      pm.DisplayName AS ParentDisplayName,
      cu.Username AS CreatedByUsername,
      mu.Username AS ModifiedByUsername,
      (SELECT COUNT(*) FROM SEC_Menu cm WHERE cm.ParentMenuID = m.MenuID) AS ChildCount
    FROM SEC_Menu m
    LEFT JOIN SEC_Module mod ON mod.ModuleID = m.ModuleID
    LEFT JOIN SEC_SubModule sm ON sm.SubModuleID = m.SubModuleID
    LEFT JOIN SEC_Page p ON p.PageID = m.PageID
    LEFT JOIN SEC_Menu pm ON pm.MenuID = m.ParentMenuID
    LEFT JOIN SEC_User cu ON cu.UserID = m.CreatedByUserID
    LEFT JOIN SEC_User mu ON mu.UserID = m.ModifiedByUserID
    WHERE m.MenuID = ?`
  )
    .bind(menuId)
    .first()

  if (!item) {
    return c.json({ error: 'Menu not found' }, 404)
  }

  return c.json({ data: item })
})

// ── POST /api/super-admin/menus (Insert) ─────────────────────────────────────
menus.post('/', async (c) => {
  const body = await c.req.json().catch(() => null)
  const parsed = menuPayloadSchema.safeParse(body)
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid request payload' },
      400
    )
  }

  const menuName = parsed.data.MenuName.trim()
  const displayName = parsed.data.DisplayName.trim()
  const menuNo = parsed.data.MenuNo ?? null
  const moduleId = parsed.data.ModuleID ?? null
  const subModuleId = parsed.data.SubModuleID ?? null
  const parentMenuId = parsed.data.ParentMenuID ?? null
  const pageId = parsed.data.PageID ?? null
  const iconClassName = normalizeText(parsed.data.IconClassName)
  const sequence = parsed.data.Sequence ?? 0
  const description = normalizeText(parsed.data.Description)
  const isActive = toDbFlag(parsed.data.IsActive, 1)
  const isDeveloperMenu = toDbFlag(parsed.data.IsDeveloperMenu, 0)
  const isExternalURL = toDbFlag(parsed.data.IsExternalURL, 0)
  const isForMobileApp = toDbFlag(parsed.data.IsForMobileApp, 0)
  const actorId = c.get('userId') ?? null

  // Validate Foreign Keys if provided
  if (moduleId !== null) {
    const modExists = await c.env.DB.prepare(
      `SELECT ModuleID FROM SEC_Module WHERE ModuleID = ?`
    ).bind(moduleId).first()
    if (!modExists) return c.json({ error: 'Referenced module does not exist' }, 400)
  }

  if (subModuleId !== null) {
    const smExists = await c.env.DB.prepare(
      `SELECT SubModuleID FROM SEC_SubModule WHERE SubModuleID = ?`
    ).bind(subModuleId).first()
    if (!smExists) return c.json({ error: 'Referenced submodule does not exist' }, 400)
  }

  if (parentMenuId !== null) {
    const pmExists = await c.env.DB.prepare(
      `SELECT MenuID FROM SEC_Menu WHERE MenuID = ?`
    ).bind(parentMenuId).first()
    if (!pmExists) return c.json({ error: 'Referenced parent menu does not exist' }, 400)
  }

  if (pageId !== null) {
    const pageExists = await c.env.DB.prepare(
      `SELECT PageID FROM SEC_Page WHERE PageID = ?`
    ).bind(pageId).first()
    if (!pageExists) return c.json({ error: 'Referenced page does not exist' }, 400)
  }

  // Check unique MenuName
  const dupName = await c.env.DB.prepare(
    `SELECT MenuID FROM SEC_Menu WHERE MenuName = ? COLLATE NOCASE`
  ).bind(menuName).first<{ MenuID: number }>()
  if (dupName) {
    return c.json({ error: `Menu with name "${menuName}" already exists` }, 409)
  }

  // Check unique MenuNo if set
  if (menuNo !== null) {
    const dupNo = await c.env.DB.prepare(
      `SELECT MenuID FROM SEC_Menu WHERE MenuNo = ?`
    ).bind(menuNo).first<{ MenuID: number }>()
    if (dupNo) {
      return c.json({ error: `Menu with number ${menuNo} already exists` }, 409)
    }
  }

  const res = await c.env.DB.prepare(
    `INSERT INTO SEC_Menu (
      ModuleID, SubModuleID, ParentMenuID, PageID, MenuName, MenuNo,
      DisplayName, IconClassName, Sequence, IsActive, IsDeveloperMenu,
      IsExternalURL, IsForMobileApp, Description, CreatedByUserID, Modified, ModifiedByUserID
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL)`
  )
    .bind(
      moduleId,
      subModuleId,
      parentMenuId,
      pageId,
      menuName,
      menuNo,
      displayName,
      iconClassName,
      sequence,
      isActive,
      isDeveloperMenu,
      isExternalURL,
      isForMobileApp,
      description,
      actorId
    )
    .run()

  const created = await c.env.DB.prepare(
    `SELECT
      m.MenuID,
      m.ModuleID,
      m.SubModuleID,
      m.ParentMenuID,
      m.PageID,
      m.MenuName,
      m.MenuNo,
      m.DisplayName,
      m.IconClassName,
      m.Sequence,
      m.IsActive,
      m.IsDeveloperMenu,
      m.IsExternalURL,
      m.IsForMobileApp,
      m.Description,
      m.Created,
      m.CreatedByUserID,
      m.Modified,
      m.ModifiedByUserID,
      mod.Label AS ModuleName,
      sm.Label AS SubModuleName,
      p.PageName AS PageName,
      p.PageURL AS PageURL,
      pm.DisplayName AS ParentDisplayName
    FROM SEC_Menu m
    LEFT JOIN SEC_Module mod ON mod.ModuleID = m.ModuleID
    LEFT JOIN SEC_SubModule sm ON sm.SubModuleID = m.SubModuleID
    LEFT JOIN SEC_Page p ON p.PageID = m.PageID
    LEFT JOIN SEC_Menu pm ON pm.MenuID = m.ParentMenuID
    WHERE m.MenuID = ?`
  )
    .bind(res.meta.last_row_id)
    .first()

  return c.json({ data: created, message: 'Menu created successfully' }, 201)
})

// ── PUT /api/super-admin/menus/:id (Update) ─────────────────────────────────
menus.put('/:id', async (c) => {
  const menuId = parsePositiveId(c.req.param('id'))
  if (!menuId) {
    return c.json({ error: 'Invalid menu ID' }, 400)
  }

  const body = await c.req.json().catch(() => null)
  const parsed = menuPayloadSchema.safeParse(body)
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid request payload' },
      400
    )
  }

  const current = await c.env.DB.prepare(
    `SELECT MenuID, MenuName, DisplayName FROM SEC_Menu WHERE MenuID = ?`
  )
    .bind(menuId)
    .first<{ MenuID: number; MenuName: string; DisplayName: string }>()

  if (!current) {
    return c.json({ error: 'Menu not found' }, 404)
  }

  const menuName = parsed.data.MenuName.trim()
  const displayName = parsed.data.DisplayName.trim()
  const menuNo = parsed.data.MenuNo ?? null
  const moduleId = parsed.data.ModuleID ?? null
  const subModuleId = parsed.data.SubModuleID ?? null
  const parentMenuId = parsed.data.ParentMenuID ?? null
  const pageId = parsed.data.PageID ?? null
  const iconClassName = normalizeText(parsed.data.IconClassName)
  const sequence = parsed.data.Sequence ?? 0
  const description = normalizeText(parsed.data.Description)
  const isActive = toDbFlag(parsed.data.IsActive, 1)
  const isDeveloperMenu = toDbFlag(parsed.data.IsDeveloperMenu, 0)
  const isExternalURL = toDbFlag(parsed.data.IsExternalURL, 0)
  const isForMobileApp = toDbFlag(parsed.data.IsForMobileApp, 0)
  const actorId = c.get('userId') ?? null

  if (parentMenuId === menuId) {
    return c.json({ error: 'Menu cannot be its own parent' }, 400)
  }

  // Validate Foreign Keys if provided
  if (moduleId !== null) {
    const modExists = await c.env.DB.prepare(
      `SELECT ModuleID FROM SEC_Module WHERE ModuleID = ?`
    ).bind(moduleId).first()
    if (!modExists) return c.json({ error: 'Referenced module does not exist' }, 400)
  }

  if (subModuleId !== null) {
    const smExists = await c.env.DB.prepare(
      `SELECT SubModuleID FROM SEC_SubModule WHERE SubModuleID = ?`
    ).bind(subModuleId).first()
    if (!smExists) return c.json({ error: 'Referenced submodule does not exist' }, 400)
  }

  if (parentMenuId !== null) {
    const pmExists = await c.env.DB.prepare(
      `SELECT MenuID FROM SEC_Menu WHERE MenuID = ?`
    ).bind(parentMenuId).first()
    if (!pmExists) return c.json({ error: 'Referenced parent menu does not exist' }, 400)
  }

  if (pageId !== null) {
    const pageExists = await c.env.DB.prepare(
      `SELECT PageID FROM SEC_Page WHERE PageID = ?`
    ).bind(pageId).first()
    if (!pageExists) return c.json({ error: 'Referenced page does not exist' }, 400)
  }

  // Check unique MenuName excluding self
  const dupName = await c.env.DB.prepare(
    `SELECT MenuID FROM SEC_Menu WHERE MenuName = ? COLLATE NOCASE AND MenuID != ?`
  ).bind(menuName, menuId).first<{ MenuID: number }>()
  if (dupName) {
    return c.json({ error: `Menu with name "${menuName}" already exists` }, 409)
  }

  // Check unique MenuNo excluding self if set
  if (menuNo !== null) {
    const dupNo = await c.env.DB.prepare(
      `SELECT MenuID FROM SEC_Menu WHERE MenuNo = ? AND MenuID != ?`
    ).bind(menuNo, menuId).first<{ MenuID: number }>()
    if (dupNo) {
      return c.json({ error: `Menu with number ${menuNo} already exists` }, 409)
    }
  }

  await c.env.DB.prepare(
    `UPDATE SEC_Menu
     SET ModuleID = ?,
         SubModuleID = ?,
         ParentMenuID = ?,
         PageID = ?,
         MenuName = ?,
         MenuNo = ?,
         DisplayName = ?,
         IconClassName = ?,
         Sequence = ?,
         IsActive = ?,
         IsDeveloperMenu = ?,
         IsExternalURL = ?,
         IsForMobileApp = ?,
         Description = ?,
         Modified = datetime('now'),
         ModifiedByUserID = ?
     WHERE MenuID = ?`
  )
    .bind(
      moduleId,
      subModuleId,
      parentMenuId,
      pageId,
      menuName,
      menuNo,
      displayName,
      iconClassName,
      sequence,
      isActive,
      isDeveloperMenu,
      isExternalURL,
      isForMobileApp,
      description,
      actorId,
      menuId
    )
    .run()

  const updated = await c.env.DB.prepare(
    `SELECT
      m.MenuID,
      m.ModuleID,
      m.SubModuleID,
      m.ParentMenuID,
      m.PageID,
      m.MenuName,
      m.MenuNo,
      m.DisplayName,
      m.IconClassName,
      m.Sequence,
      m.IsActive,
      m.IsDeveloperMenu,
      m.IsExternalURL,
      m.IsForMobileApp,
      m.Description,
      m.Created,
      m.CreatedByUserID,
      m.Modified,
      m.ModifiedByUserID,
      mod.Label AS ModuleName,
      sm.Label AS SubModuleName,
      p.PageName AS PageName,
      p.PageURL AS PageURL,
      pm.DisplayName AS ParentDisplayName
    FROM SEC_Menu m
    LEFT JOIN SEC_Module mod ON mod.ModuleID = m.ModuleID
    LEFT JOIN SEC_SubModule sm ON sm.SubModuleID = m.SubModuleID
    LEFT JOIN SEC_Page p ON p.PageID = m.PageID
    LEFT JOIN SEC_Menu pm ON pm.MenuID = m.ParentMenuID
    WHERE m.MenuID = ?`
  )
    .bind(menuId)
    .first()

  return c.json({ data: updated, message: 'Menu updated successfully' })
})

// ── PATCH /api/super-admin/menus/:id/status (Quick Active Toggle) ────────────
menus.patch('/:id/status', async (c) => {
  const menuId = parsePositiveId(c.req.param('id'))
  if (!menuId) {
    return c.json({ error: 'Invalid menu ID' }, 400)
  }

  const body = await c.req.json().catch(() => null)
  const parsed = statusSchema.safeParse(body)
  if (!parsed.success) {
    return c.json({ error: 'Invalid IsActive value' }, 400)
  }

  const current = await c.env.DB.prepare(
    `SELECT MenuID, DisplayName FROM SEC_Menu WHERE MenuID = ?`
  )
    .bind(menuId)
    .first<{ MenuID: number; DisplayName: string }>()

  if (!current) {
    return c.json({ error: 'Menu not found' }, 404)
  }

  const isActive = toDbFlag(parsed.data.IsActive)
  const actorId = c.get('userId') ?? null

  await c.env.DB.prepare(
    `UPDATE SEC_Menu
     SET IsActive = ?, Modified = datetime('now'), ModifiedByUserID = ?
     WHERE MenuID = ?`
  )
    .bind(isActive, actorId, menuId)
    .run()

  return c.json({
    data: { MenuID: menuId, IsActive: isActive },
    message: isActive === 1 ? 'Menu activated' : 'Menu deactivated',
  })
})

// ── DELETE /api/super-admin/menus/:id (Delete - respects ON DELETE RESTRICT) ─
menus.delete('/:id', async (c) => {
  const menuId = parsePositiveId(c.req.param('id'))
  if (!menuId) {
    return c.json({ error: 'Invalid menu ID' }, 400)
  }

  const current = await c.env.DB.prepare(
    `SELECT MenuID, DisplayName FROM SEC_Menu WHERE MenuID = ?`
  )
    .bind(menuId)
    .first<{ MenuID: number; DisplayName: string }>()

  if (!current) {
    return c.json({ error: 'Menu not found' }, 404)
  }

  const refs = await c.env.DB.prepare(
    `SELECT COUNT(*) AS childRefs FROM SEC_Menu WHERE ParentMenuID = ?`
  )
    .bind(menuId)
    .first<{ childRefs: number }>()

  const childRefs = refs?.childRefs ?? 0
  if (childRefs > 0) {
    return c.json(
      {
        error: `Cannot delete menu "${current.DisplayName}" because it has ${childRefs} child menu item(s). Reassign or delete children first, or deactivate it.`,
        canDeactivate: true,
      },
      409
    )
  }

  await c.env.DB.prepare(`DELETE FROM SEC_Menu WHERE MenuID = ?`).bind(menuId).run()
  return c.json({ message: `Menu "${current.DisplayName}" deleted permanently` })
})

export default menus
