import { Hono } from 'hono'
import { z } from 'zod'
import type { AppBindings } from '../../types'

const rolePages = new Hono<AppBindings>()

const bulkRolePageSchema = z.object({
  roleId: z.number().int().positive('roleId must be a positive integer'),
  pageIds: z.array(z.number().int().positive('Page ID must be a positive integer')),
})

const statusSchema = z.object({
  IsActive: z.union([z.literal(0), z.literal(1), z.boolean()]),
})

function toDbFlag(val: 0 | 1 | boolean | undefined, fallback: 0 | 1 = 1): 0 | 1 {
  if (val === undefined) return fallback
  if (typeof val === 'boolean') return val ? 1 : 0
  return val === 1 ? 1 : 0
}

function parsePositiveId(raw: string | undefined): number | null {
  if (!raw) return null
  const num = Number(raw)
  return Number.isInteger(num) && num > 0 ? num : null
}

interface PageRow {
  moduleId: number
  moduleLabel: string
  moduleSort: number
  subModuleId: number
  subModuleLabel: string
  subModuleSort: number
  pageId: number
  pageName: string
  pageUrl: string | null
  pageNo: number
  rolePageId: number | null
  isActive: number
}

interface PageNode {
  pageId: number
  pageName: string
  pageUrl: string | null
  rolePageId: number | null
  isActive: number
}

interface SubModuleNode {
  subModuleId: number
  subModuleLabel: string
  pages: PageNode[]
}

interface ModuleNode {
  moduleId: number
  moduleLabel: string
  subModules: SubModuleNode[]
}

// ── GET /api/super-admin/role-pages/summary (Role permission stats) ──────────
rolePages.get('/summary', async (c) => {
  const roleId = parsePositiveId(c.req.query('roleId'))
  if (!roleId) {
    return c.json({ error: 'Valid roleId query parameter is required' }, 400)
  }

  const role = await c.env.DB.prepare(
    `SELECT RoleID, RoleName FROM SEC_Role WHERE RoleID = ?`
  )
    .bind(roleId)
    .first<{ RoleID: number; RoleName: string }>()

  if (!role) {
    return c.json({ error: 'Role not found' }, 404)
  }

  const totalRes = await c.env.DB.prepare(
    `SELECT COUNT(*) AS totalPages FROM SEC_Page WHERE IsActive = 1`
  ).first<{ totalPages: number }>()

  const activeRes = await c.env.DB.prepare(
    `SELECT COUNT(*) AS activePages FROM SEC_RolePage WHERE RoleID = ? AND IsActive = 1`
  )
    .bind(roleId)
    .first<{ activePages: number }>()

  return c.json({
    data: {
      roleId: role.RoleID,
      roleName: role.RoleName,
      totalPages: totalRes?.totalPages ?? 0,
      activePages: activeRes?.activePages ?? 0,
    },
  })
})

// ── GET /api/super-admin/role-pages (Hierarchical tree of pages with active status)
rolePages.get('/', async (c) => {
  const roleId = parsePositiveId(c.req.query('roleId'))
  if (!roleId) {
    return c.json({ error: 'Valid roleId query parameter is required' }, 400)
  }

  const role = await c.env.DB.prepare(
    `SELECT RoleID, RoleName FROM SEC_Role WHERE RoleID = ?`
  )
    .bind(roleId)
    .first<{ RoleID: number; RoleName: string }>()

  if (!role) {
    return c.json({ error: 'Role not found' }, 404)
  }

  const sql = `
    SELECT
      m.ModuleID AS moduleId,
      m.Label AS moduleLabel,
      m.SortOrder AS moduleSort,
      sm.SubModuleID AS subModuleId,
      sm.Label AS subModuleLabel,
      sm.SortOrder AS subModuleSort,
      p.PageID AS pageId,
      p.PageName AS pageName,
      p.PageURL AS pageUrl,
      p.PageNo AS pageNo,
      rp.RolePageID AS rolePageId,
      COALESCE(rp.IsActive, 0) AS isActive
    FROM SEC_Module m
    JOIN SEC_SubModule sm ON sm.ModuleID = m.ModuleID AND sm.IsActive = 1
    JOIN SEC_Page p ON p.SubModuleID = sm.SubModuleID AND p.IsActive = 1
    LEFT JOIN SEC_RolePage rp ON rp.PageID = p.PageID AND rp.RoleID = ?
    WHERE m.IsActive = 1
    ORDER BY m.SortOrder ASC, m.ModuleID ASC, sm.SortOrder ASC, sm.SubModuleID ASC, p.PageNo ASC, p.PageID ASC
  `

  const { results } = await c.env.DB.prepare(sql).bind(roleId).all<PageRow>()

  const moduleMap = new Map<number, ModuleNode>()
  const subModuleMap = new Map<number, SubModuleNode>()

  for (const row of results ?? []) {
    let mod = moduleMap.get(row.moduleId)
    if (!mod) {
      mod = {
        moduleId: row.moduleId,
        moduleLabel: row.moduleLabel,
        subModules: [],
      }
      moduleMap.set(row.moduleId, mod)
    }

    let subMod = subModuleMap.get(row.subModuleId)
    if (!subMod) {
      subMod = {
        subModuleId: row.subModuleId,
        subModuleLabel: row.subModuleLabel,
        pages: [],
      }
      subModuleMap.set(row.subModuleId, subMod)
      mod.subModules.push(subMod)
    }

    subMod.pages.push({
      pageId: row.pageId,
      pageName: row.pageName,
      pageUrl: row.pageUrl,
      rolePageId: row.rolePageId,
      isActive: row.isActive,
    })
  }

  return c.json({ data: Array.from(moduleMap.values()) })
})

// ── POST /api/super-admin/role-pages/bulk (Bulk assign pages to role) ─────────
rolePages.post('/bulk', async (c) => {
  const body = await c.req.json().catch(() => null)
  const parsed = bulkRolePageSchema.safeParse(body)
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid request payload' },
      400
    )
  }

  const { roleId, pageIds } = parsed.data
  const actorId = c.get('userId') ?? null

  const role = await c.env.DB.prepare(
    `SELECT RoleID, RoleName FROM SEC_Role WHERE RoleID = ?`
  )
    .bind(roleId)
    .first<{ RoleID: number; RoleName: string }>()

  if (!role) {
    return c.json({ error: 'Role not found' }, 404)
  }

  const existingRows = await c.env.DB.prepare(
    `SELECT RolePageID, PageID, IsActive FROM SEC_RolePage WHERE RoleID = ?`
  )
    .bind(roleId)
    .all<{ RolePageID: number; PageID: number; IsActive: number }>()

  const existingMap = new Map<number, { rolePageId: number; isActive: number }>()
  for (const row of existingRows.results ?? []) {
    existingMap.set(row.PageID, {
      rolePageId: row.RolePageID,
      isActive: row.IsActive,
    })
  }

  const selectedSet = new Set(pageIds)
  const statements: D1PreparedStatement[] = []

  // Assign or reactivate pages
  for (const pId of pageIds) {
    const existing = existingMap.get(pId)
    if (existing) {
      if (existing.isActive !== 1) {
        statements.push(
          c.env.DB.prepare(
            `UPDATE SEC_RolePage
             SET IsActive = 1, Modified = datetime('now'), ModifiedByUserID = ?
             WHERE RoleID = ? AND PageID = ?`
          ).bind(actorId, roleId, pId)
        )
      }
    } else {
      statements.push(
        c.env.DB.prepare(
          `INSERT INTO SEC_RolePage (RoleID, PageID, IsActive, CreatedByUserID, Modified, ModifiedByUserID)
           VALUES (?, ?, 1, ?, NULL, NULL)`
        ).bind(roleId, pId, actorId)
      )
    }
  }

  // Deactivate unselected pages cleanly (preserving SEC_RolePageOperation settings so 1-click re-enable restores them)
  for (const [pId, val] of existingMap.entries()) {
    if (!selectedSet.has(pId) && val.isActive !== 0) {
      statements.push(
        c.env.DB.prepare(
          `UPDATE SEC_RolePage
           SET IsActive = 0, Modified = datetime('now'), ModifiedByUserID = ?
           WHERE RoleID = ? AND PageID = ?`
        ).bind(actorId, roleId, pId)
      )
    }
  }

  if (statements.length > 0) {
    await c.env.DB.batch(statements)
  }

  return c.json({
    data: { roleId, assignedCount: pageIds.length },
    message: 'Role pages updated successfully',
  })
})

// ── POST /api/super-admin/role-pages/toggle (1-click Show/Stop a menu page for a role)
rolePages.post('/toggle', async (c) => {
  const body = await c.req.json().catch(() => null)
  const parsed = z
    .object({
      roleId: z.number().int().positive(),
      pageId: z.number().int().positive(),
      isActive: z.union([z.literal(0), z.literal(1), z.boolean()]),
    })
    .safeParse(body)

  if (!parsed.success) {
    return c.json({ error: 'Invalid roleId, pageId, or isActive value' }, 400)
  }

  const { roleId, pageId } = parsed.data
  const flag = toDbFlag(parsed.data.isActive, 1)
  const actorId = c.get('userId') ?? null

  await c.env.DB.prepare(
    `INSERT INTO SEC_RolePage (RoleID, PageID, IsActive, CreatedByUserID, Modified, ModifiedByUserID)
     VALUES (?, ?, ?, ?, datetime('now'), ?)
     ON CONFLICT(RoleID, PageID) DO UPDATE SET
       IsActive = excluded.IsActive,
       Modified = datetime('now'),
       ModifiedByUserID = excluded.ModifiedByUserID`
  )
    .bind(roleId, pageId, flag, actorId, actorId)
    .run()

  return c.json({
    data: { roleId, pageId, isActive: flag },
    message: flag === 1 ? 'Menu shown for role' : 'Menu stopped for role',
  })
})

// ── PATCH /api/super-admin/role-pages/:id/status (Toggle single role-page mapping)
rolePages.patch('/:id/status', async (c) => {
  const rolePageId = parsePositiveId(c.req.param('id'))
  if (!rolePageId) {
    return c.json({ error: 'Invalid role page ID' }, 400)
  }

  const body = await c.req.json().catch(() => null)
  const parsed = statusSchema.safeParse(body)
  if (!parsed.success) {
    return c.json({ error: 'Invalid IsActive value' }, 400)
  }

  const current = await c.env.DB.prepare(
    `SELECT RolePageID, RoleID, PageID, IsActive
     FROM SEC_RolePage WHERE RolePageID = ?`
  )
    .bind(rolePageId)
    .first<{ RolePageID: number; RoleID: number; PageID: number; IsActive: number }>()

  if (!current) {
    return c.json({ error: 'Role page mapping not found' }, 404)
  }

  const isActive = toDbFlag(parsed.data.IsActive)
  const actorId = c.get('userId') ?? null

  await c.env.DB.prepare(
    `UPDATE SEC_RolePage
     SET IsActive = ?, Modified = datetime('now'), ModifiedByUserID = ?
     WHERE RolePageID = ?`
  )
    .bind(isActive, actorId, rolePageId)
    .run()

  return c.json({
    data: { RolePageID: rolePageId, IsActive: isActive },
    message: isActive === 1 ? 'Role page activated' : 'Role page stopped',
  })
})

export default rolePages
