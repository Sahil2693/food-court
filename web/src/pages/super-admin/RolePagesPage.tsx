import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, getApiErrorMessage } from '@/lib/api'
import { useAuthStore } from '@/stores/authStore'

type RoleComboItem = {
  RoleID: number
  RoleName: string
}

type FlatPageItem = {
  PageID: number
  PageName: string
  PageNo?: number
  PageURL?: string | null
  ModuleID: number
  ModuleName?: string | null
  ModuleLabel?: string | null
  SubModuleID: number
  SubModuleName?: string | null
  SubModuleLabel?: string | null
}

type GroupedSubModule = {
  SubModuleID: number
  SubModuleLabel: string
  Pages: FlatPageItem[]
}

type GroupedModule = {
  ModuleID: number
  ModuleLabel: string
  SubModules: GroupedSubModule[]
}

export default function RolePagesPage() {
  const [roles, setRoles] = useState<RoleComboItem[]>([])
  const [selectedRoleId, setSelectedRoleId] = useState<number | ''>('')
  const [selectedRole, setSelectedRole] = useState<RoleComboItem | null>(null)

  const [allPages, setAllPages] = useState<FlatPageItem[]>([])
  const [checkedPageIds, setCheckedPageIds] = useState<Set<number>>(new Set())
  const [initialPageIds, setInitialPageIds] = useState<Set<number>>(new Set())

  const [loadingRoles, setLoadingRoles] = useState(true)
  const [loadingPages, setLoadingPages] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text })
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev))
    }, 3500)
  }

  // Fetch Roles for combo
  const fetchRoles = useCallback(async () => {
    setLoadingRoles(true)
    try {
      const res = await api.get<{ data?: RoleComboItem[] } | RoleComboItem[]>('/super-admin/roles/combo')
      const data = Array.isArray(res.data) ? res.data : (res.data?.data ?? [])
      setRoles(data)
    } catch {
      try {
        const res = await api.get<{ data?: RoleComboItem[] } | RoleComboItem[]>('/super-admin/roles?isActive=1')
        const data = Array.isArray(res.data) ? res.data : (res.data?.data ?? [])
        setRoles(data)
      } catch (err) {
        setError(getApiErrorMessage(err, 'Failed to load roles'))
      }
    } finally {
      setLoadingRoles(false)
    }
  }, [])

  // Fetch all pages to establish hierarchy tree
  const fetchAllPages = useCallback(async () => {
    try {
      const res = await api.get<{ data?: FlatPageItem[] } | FlatPageItem[]>('/super-admin/pages')
      const data = Array.isArray(res.data) ? res.data : (res.data?.data ?? [])
      setAllPages(data)
    } catch {
      // Fallback
    }
  }, [])

  useEffect(() => {
    fetchRoles()
    fetchAllPages()
  }, [fetchRoles, fetchAllPages])

  // Build grouped tree of Module -> SubModule -> Pages
  const tree: GroupedModule[] = useMemo(() => {
    const moduleMap = new Map<number, GroupedModule>()

    allPages.forEach((page) => {
      const modId = page.ModuleID || 0
      const modLabel = page.ModuleLabel || page.ModuleName || `Module #${modId}`
      const subId = page.SubModuleID || 0
      const subLabel = page.SubModuleLabel || page.SubModuleName || `SubModule #${subId}`

      if (!moduleMap.has(modId)) {
        moduleMap.set(modId, {
          ModuleID: modId,
          ModuleLabel: modLabel,
          SubModules: [],
        })
      }

      const mod = moduleMap.get(modId)!
      let sub = mod.SubModules.find((s) => s.SubModuleID === subId)
      if (!sub) {
        sub = {
          SubModuleID: subId,
          SubModuleLabel: subLabel,
          Pages: [],
        }
        mod.SubModules.push(sub)
      }

      sub.Pages.push(page)
    })

    return Array.from(moduleMap.values())
  }, [allPages])

  // Load role's assigned pages
  const fetchRolePages = useCallback(async (roleId: number) => {
    setLoadingPages(true)
    setError(null)
    try {
      const res = await api.get<any>('/super-admin/role-pages', {
        params: { roleId },
      })
      const resData = res.data?.data ?? res.data

      const mapped = new Set<number>()

      if (Array.isArray(resData)) {
        resData.forEach((item: any) => {
          if (typeof item === 'number') {
            mapped.add(item)
          } else if (Array.isArray(item.subModules)) {
            // Backend hierarchical module -> subModules -> pages response
            item.subModules.forEach((sm: any) => {
              ;(sm.pages || []).forEach((pg: any) => {
                if (pg.isActive === 1 || pg.isActive === true) {
                  mapped.add(pg.pageId)
                }
              })
            })
          } else if (item.PageID) {
            if (
              item.IsActive === 1 ||
              item.IsActive === true ||
              item.IsMapped === 1 ||
              item.IsMapped === true ||
              item.isAllowed === 1 ||
              item.isAllowed === true
            ) {
              mapped.add(item.PageID)
            }
          }
        })
      } else if (resData && typeof resData === 'object') {
        if (Array.isArray(resData.pageIds)) {
          resData.pageIds.forEach((id: number) => mapped.add(id))
        }
      }

      setCheckedPageIds(mapped)
      setInitialPageIds(new Set(mapped))
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load pages for role'))
    } finally {
      setLoadingPages(false)
    }
  }, [])

  const handleRoleChange = (roleIdStr: string) => {
    if (!roleIdStr) {
      setSelectedRoleId('')
      setSelectedRole(null)
      setCheckedPageIds(new Set())
      setInitialPageIds(new Set())
      return
    }
    const roleId = Number(roleIdStr)
    setSelectedRoleId(roleId)
    const found = roles.find((r) => r.RoleID === roleId) || null
    setSelectedRole(found)
    fetchRolePages(roleId)
  }

  const handleTogglePage = (pageId: number) => {
    setCheckedPageIds((prev) => {
      const next = new Set(prev)
      if (next.has(pageId)) {
        next.delete(pageId)
      } else {
        next.add(pageId)
      }
      return next
    })
  }

  // Toggle all pages inside a SubModule
  const handleToggleSubModule = (sub: GroupedSubModule) => {
    const subPageIds = sub.Pages.map((p) => p.PageID)
    const allChecked = subPageIds.every((id) => checkedPageIds.has(id))

    setCheckedPageIds((prev) => {
      const next = new Set(prev)
      if (allChecked) {
        subPageIds.forEach((id) => next.delete(id))
      } else {
        subPageIds.forEach((id) => next.add(id))
      }
      return next
    })
  }

  // Toggle all pages inside a Module
  const handleToggleModule = (mod: GroupedModule) => {
    const modPageIds: number[] = []
    mod.SubModules.forEach((sub) => {
      sub.Pages.forEach((p) => modPageIds.push(p.PageID))
    })
    const allChecked = modPageIds.length > 0 && modPageIds.every((id) => checkedPageIds.has(id))

    setCheckedPageIds((prev) => {
      const next = new Set(prev)
      if (allChecked) {
        modPageIds.forEach((id) => next.delete(id))
      } else {
        modPageIds.forEach((id) => next.add(id))
      }
      return next
    })
  }

  // Global Select All Pages
  const handleToggleSelectAll = () => {
    if (checkedPageIds.size === allPages.length) {
      setCheckedPageIds(new Set())
    } else {
      setCheckedPageIds(new Set(allPages.map((p) => p.PageID)))
    }
  }

  const handleReset = () => {
    setCheckedPageIds(new Set(initialPageIds))
  }

  const handleOneClickToggle = async (page: FlatPageItem) => {
    if (!selectedRoleId) return
    const currentlyShown = checkedPageIds.has(page.PageID)
    const nextState = currentlyShown ? 0 : 1

    // Optimistic update
    setCheckedPageIds((prev) => {
      const next = new Set(prev)
      if (nextState === 1) next.add(page.PageID)
      else next.delete(page.PageID)
      return next
    })

    try {
      await api.post('/super-admin/role-pages/toggle', {
        roleId: Number(selectedRoleId),
        pageId: page.PageID,
        isActive: nextState,
      })
      setInitialPageIds((prev) => {
        const next = new Set(prev)
        if (nextState === 1) next.add(page.PageID)
        else next.delete(page.PageID)
        return next
      })
      await useAuthStore.getState().fetchMe()
      showToast(
        'success',
        `"${page.PageName}" ${nextState === 1 ? 'shown' : 'stopped'} for "${selectedRole?.RoleName}"`
      )
    } catch (err) {
      // Revert optimistic update on failure
      setCheckedPageIds((prev) => {
        const next = new Set(prev)
        if (currentlyShown) next.add(page.PageID)
        else next.delete(page.PageID)
        return next
      })
      showToast('error', getApiErrorMessage(err, 'Could not toggle menu visibility'))
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedRoleId) {
      setError('Please select a role first.')
      return
    }

    setSaving(true)
    setError(null)
    try {
      const payload = {
        roleId: Number(selectedRoleId),
        pageIds: Array.from(checkedPageIds),
      }
      await api.post('/super-admin/role-pages/bulk', payload)
      setInitialPageIds(new Set(checkedPageIds))
      await useAuthStore.getState().fetchMe()
      showToast('success', `Saved ${checkedPageIds.size} page access permission(s) for "${selectedRole?.RoleName}"`)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to save role pages'))
      showToast('error', getApiErrorMessage(err, 'Failed to save role pages'))
    } finally {
      setSaving(false)
    }
  }

  const totalPagesCount = allPages.length
  const totalCheckedCount = checkedPageIds.size
  const isAllGlobalSelected = totalPagesCount > 0 && totalCheckedCount === totalPagesCount
  const isSomeGlobalSelected = totalCheckedCount > 0 && totalCheckedCount < totalPagesCount

  return (
    <div className="space-y-5 max-w-6xl mx-auto">
      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl shadow-lg text-sm font-medium border ${
            toast.type === 'success'
              ? 'bg-emerald-600 text-white border-emerald-500'
              : 'bg-rose-600 text-white border-rose-500'
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* Page Header & Breadcrumb */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <h1 className="text-2xl font-bold text-slate-900">Role Page Access</h1>
        <div className="text-xs sm:text-sm text-slate-500 flex items-center gap-2">
          <Link to="/" className="text-rose-600 hover:underline font-medium">
            Home
          </Link>
          <span>•</span>
          <span className="text-slate-700 font-medium">Role Page</span>
        </div>
      </div>

      {/* Role Selector Card */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
        <div className="border-b border-slate-100 pb-3">
          <span className="text-sm font-semibold text-rose-600">Select Role</span>
          <p className="text-xs text-slate-500 mt-0.5">
            Choose a role to configure visible screens and navigation access.
          </p>
        </div>

        <div className="max-w-md">
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Role Name <span className="text-rose-600">*</span>
          </label>
          <select
            value={selectedRoleId}
            onChange={(e) => handleRoleChange(e.target.value)}
            disabled={loadingRoles}
            className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 disabled:bg-slate-100"
          >
            <option value="">-- Select a Role --</option>
            {roles.map((r) => (
              <option key={r.RoleID} value={r.RoleID}>
                {r.RoleName}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* Role Pages Grouped Tree */}
      {selectedRoleId ? (
        <form onSubmit={handleSubmit} className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          {/* Header */}
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-slate-900">
                Screen Access for role "{selectedRole?.RoleName}"
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-100 text-rose-700">
                {totalCheckedCount} / {totalPagesCount} pages
              </span>
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={isAllGlobalSelected}
                ref={(el) => {
                  if (el) el.indeterminate = isSomeGlobalSelected
                }}
                onChange={handleToggleSelectAll}
                className="w-4 h-4 rounded accent-rose-600"
              />
              <span>Select All Pages</span>
            </label>
          </div>

          {/* Tree View */}
          <div className="p-5 divide-y divide-slate-100">
            {loadingPages ? (
              <div className="py-12 text-center text-slate-400 text-sm">
                Loading role page permissions...
              </div>
            ) : tree.length === 0 ? (
              <div className="py-12 text-center text-slate-400 text-sm">
                No pages configured in the system.
              </div>
            ) : (
              tree.map((mod) => {
                // Calculate module stats
                const modPageIds: number[] = []
                mod.SubModules.forEach((s) => s.Pages.forEach((p) => modPageIds.push(p.PageID)))
                const modCheckedCount = modPageIds.filter((id) => checkedPageIds.has(id)).length
                const modAllChecked = modPageIds.length > 0 && modCheckedCount === modPageIds.length
                const modSomeChecked = modCheckedCount > 0 && modCheckedCount < modPageIds.length

                return (
                  <div key={mod.ModuleID} className="py-4 first:pt-0 last:pb-0 space-y-3">
                    {/* Module Row */}
                    <div className="flex items-center justify-between bg-slate-50 border border-slate-200/80 rounded-xl px-4 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <span className="font-bold text-sm text-slate-900">
                          {mod.ModuleLabel}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700">
                          {modCheckedCount}/{modPageIds.length}
                        </span>
                      </div>

                      <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={modAllChecked}
                          ref={(el) => {
                            if (el) el.indeterminate = modSomeChecked
                          }}
                          onChange={() => handleToggleModule(mod)}
                          className="w-4 h-4 rounded accent-rose-600"
                        />
                        <span>Select All Module</span>
                      </label>
                    </div>

                    {/* SubModules Container */}
                    <div className="pl-4 sm:pl-6 space-y-3">
                      {mod.SubModules.map((sub) => {
                        const subPageIds = sub.Pages.map((p) => p.PageID)
                        const subCheckedCount = subPageIds.filter((id) => checkedPageIds.has(id)).length
                        const subAllChecked = subPageIds.length > 0 && subCheckedCount === subPageIds.length
                        const subSomeChecked = subCheckedCount > 0 && subCheckedCount < subPageIds.length

                        return (
                          <div key={sub.SubModuleID} className="bg-white rounded-lg border border-slate-200/70 p-3.5 space-y-2.5">
                            {/* SubModule Row */}
                            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                              <div className="flex items-center gap-2">
                                <span className="font-semibold text-xs text-rose-700">
                                  {sub.SubModuleLabel}
                                </span>
                                <span className="px-1.5 py-0.2 rounded text-[10px] font-semibold bg-slate-100 text-slate-600">
                                  {subCheckedCount}/{subPageIds.length}
                                </span>
                              </div>

                              <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 cursor-pointer select-none">
                                <input
                                  type="checkbox"
                                  checked={subAllChecked}
                                  ref={(el) => {
                                    if (el) el.indeterminate = subSomeChecked
                                  }}
                                  onChange={() => handleToggleSubModule(sub)}
                                  className="w-3.5 h-3.5 rounded accent-rose-600"
                                />
                                <span>Select All</span>
                              </label>
                            </div>

                            {/* Page Rows */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pl-2">
                              {sub.Pages.map((page, idx) => {
                                const isChecked = checkedPageIds.has(page.PageID)
                                return (
                                  <div
                                    key={page.PageID}
                                    className={`flex items-center justify-between gap-2 p-2 rounded-lg border transition ${
                                      isChecked
                                        ? 'border-rose-200 bg-rose-50/30 text-slate-900'
                                        : 'border-slate-100 bg-slate-50/40 text-slate-500'
                                    }`}
                                  >
                                    <label className="min-w-0 flex-1 flex items-center gap-2.5 cursor-pointer select-none">
                                      <input
                                        type="checkbox"
                                        checked={isChecked}
                                        onChange={() => handleTogglePage(page.PageID)}
                                        className="w-4 h-4 rounded accent-rose-600 shrink-0"
                                      />
                                      <div className="min-w-0 flex-1 text-xs">
                                        <div className="font-medium truncate">
                                          {idx + 1}. {page.PageName}
                                        </div>
                                        {page.PageURL && (
                                          <div className="font-mono text-[10px] text-slate-400 truncate">
                                            {page.PageURL}
                                          </div>
                                        )}
                                      </div>
                                    </label>
                                    <button
                                      type="button"
                                      onClick={() => handleOneClickToggle(page)}
                                      title="Click once to immediately show or stop this menu for the selected role"
                                      className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-bold transition ${
                                        isChecked
                                          ? 'bg-emerald-100 text-emerald-700 hover:bg-rose-100 hover:text-rose-700'
                                          : 'bg-slate-200 text-slate-600 hover:bg-emerald-100 hover:text-emerald-700'
                                      }`}
                                    >
                                      {isChecked ? 'Shown' : 'Stopped'}
                                    </button>
                                  </div>
                                )
                              })}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )
              })
            )}
          </div>

          {/* Footer Bar */}
          <div className="px-5 py-4 border-t border-slate-200 bg-slate-50/50 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <label className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={isAllGlobalSelected}
                  ref={(el) => {
                    if (el) el.indeterminate = isSomeGlobalSelected
                  }}
                  onChange={handleToggleSelectAll}
                  className="w-4 h-4 rounded accent-rose-600"
                />
                <span>Select All Roles / Pages</span>
              </label>
              <span className="text-xs text-slate-400">
                ({totalCheckedCount} of {totalPagesCount} pages selected)
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleReset}
                disabled={saving}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium transition"
              >
                Reset
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-sm font-semibold shadow-sm transition"
              >
                {saving ? 'Saving...' : 'Save Role Pages'}
              </button>
            </div>
          </div>
        </form>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-12 text-center text-slate-400 text-sm">
          Please select a Role above to view and assign page permissions.
        </div>
      )}
    </div>
  )
}
