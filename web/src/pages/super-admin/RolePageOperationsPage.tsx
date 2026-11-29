import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, getApiErrorMessage } from '@/lib/api'

type RoleComboItem = {
  RoleID: number
  RoleName: string
}

type PageComboItem = {
  PageID: number
  PageName: string
  PageNo?: number
  ModuleID?: number
  ModuleName?: string | null
  ModuleLabel?: string | null
  SubModuleID?: number
  SubModuleName?: string | null
  SubModuleLabel?: string | null
}

type OperationItem = {
  OperationID: number
  OperationKey: string
  Label: string
  SortOrder?: number
  IsAllowed?: 0 | 1 | boolean
}

export default function RolePageOperationsPage() {
  const [roles, setRoles] = useState<RoleComboItem[]>([])
  const [pages, setPages] = useState<PageComboItem[]>([])

  const [selectedRoleId, setSelectedRoleId] = useState<number | ''>('')
  const [selectedPageId, setSelectedPageId] = useState<number | ''>('')

  const [selectedRole, setSelectedRole] = useState<RoleComboItem | null>(null)
  const [selectedPage, setSelectedPage] = useState<PageComboItem | null>(null)

  const [availableOps, setAvailableOps] = useState<OperationItem[]>([])
  const [allowedOpIds, setAllowedOpIds] = useState<Set<number>>(new Set())
  const [initialOpIds, setInitialOpIds] = useState<Set<number>>(new Set())

  const [loadingCombos, setLoadingCombos] = useState(true)
  const [loadingOps, setLoadingOps] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text })
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev))
    }, 3500)
  }

  // Load Roles and Pages
  const fetchCombos = useCallback(async () => {
    setLoadingCombos(true)
    try {
      const [rolesRes, pagesRes] = await Promise.all([
        api.get<{ data?: RoleComboItem[] } | RoleComboItem[]>('/super-admin/roles/combo').catch(() =>
          api.get<{ data?: RoleComboItem[] } | RoleComboItem[]>('/super-admin/roles?isActive=1')
        ),
        api.get<{ data?: PageComboItem[] } | PageComboItem[]>('/super-admin/pages/combo').catch(() =>
          api.get<{ data?: PageComboItem[] } | PageComboItem[]>('/super-admin/pages')
        ),
      ])

      const rolesData = Array.isArray(rolesRes.data) ? rolesRes.data : (rolesRes.data?.data ?? [])
      const pagesData = Array.isArray(pagesRes.data) ? pagesRes.data : (pagesRes.data?.data ?? [])

      setRoles(rolesData)
      setPages(pagesData)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to initialize role and page selectors'))
    } finally {
      setLoadingCombos(false)
    }
  }, [])

  useEffect(() => {
    fetchCombos()
  }, [fetchCombos])

  // Fetch operations matrix when both role and page are selected
  const fetchRolePageOperations = useCallback(async (roleId: number, pageId: number) => {
    setLoadingOps(true)
    setError(null)
    try {
      const res = await api.get<any>('/super-admin/role-page-operations', {
        params: { roleId, pageId },
      })
      const resData = res.data?.data ?? res.data

      let opsList: OperationItem[] = []
      const allowedSet = new Set<number>()

      if (Array.isArray(resData)) {
        resData.forEach((item: any) => {
          if (item.OperationID) {
            opsList.push({
              OperationID: item.OperationID,
              OperationKey: item.OperationKey || `Op_${item.OperationID}`,
              Label: item.Label || item.OperationKey || `Operation #${item.OperationID}`,
              SortOrder: item.SortOrder,
            })
            if (
              item.IsAllowed === 1 ||
              item.IsAllowed === true ||
              item.isAllowed === 1 ||
              item.isAllowed === true ||
              item.IsActive === 1 ||
              item.IsActive === true
            ) {
              allowedSet.add(item.OperationID)
            }
          }
        })
      } else if (resData && typeof resData === 'object') {
        if (Array.isArray(resData.operations)) {
          opsList = resData.operations
        }
        if (Array.isArray(resData.operationIds)) {
          resData.operationIds.forEach((id: number) => allowedSet.add(id))
        } else if (Array.isArray(resData.allowedOperationIds)) {
          resData.allowedOperationIds.forEach((id: number) => allowedSet.add(id))
        }
      }

      // If no operations returned from role-page-operations, attempt fetching page operations
      if (opsList.length === 0) {
        try {
          const poRes = await api.get<any>('/super-admin/page-operations', { params: { pageId } })
          const poData = poRes.data?.data ?? poRes.data
          if (Array.isArray(poData)) {
            opsList = poData.map((item: any) => ({
              OperationID: item.OperationID,
              OperationKey: item.OperationKey,
              Label: item.Label,
              SortOrder: item.SortOrder,
            }))
          }
        } catch {
          // fallback to all operations
          try {
            const allOpsRes = await api.get<any>('/super-admin/operations')
            const allOpsData = allOpsRes.data?.data ?? allOpsRes.data
            if (Array.isArray(allOpsData)) {
              opsList = allOpsData
            }
          } catch {
            // ignore
          }
        }
      }

      setAvailableOps(opsList)
      setAllowedOpIds(allowedSet)
      setInitialOpIds(new Set(allowedSet))
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load permissions matrix'))
    } finally {
      setLoadingOps(false)
    }
  }, [])

  useEffect(() => {
    if (selectedRoleId && selectedPageId) {
      fetchRolePageOperations(Number(selectedRoleId), Number(selectedPageId))
    } else {
      setAvailableOps([])
      setAllowedOpIds(new Set())
      setInitialOpIds(new Set())
    }
  }, [selectedRoleId, selectedPageId, fetchRolePageOperations])

  const handleRoleChange = (val: string) => {
    const num = Number(val) || ''
    setSelectedRoleId(num)
    setSelectedRole(num ? roles.find((r) => r.RoleID === num) || null : null)
  }

  const handlePageChange = (val: string) => {
    const num = Number(val) || ''
    setSelectedPageId(num)
    setSelectedPage(num ? pages.find((p) => p.PageID === num) || null : null)
  }

  const handleToggleOperation = (opId: number) => {
    setAllowedOpIds((prev) => {
      const next = new Set(prev)
      if (next.has(opId)) {
        next.delete(opId)
      } else {
        next.add(opId)
      }
      return next
    })
  }

  const handleToggleSelectAll = () => {
    if (allowedOpIds.size === availableOps.length) {
      setAllowedOpIds(new Set())
    } else {
      setAllowedOpIds(new Set(availableOps.map((o) => o.OperationID)))
    }
  }

  const handleReset = () => {
    setAllowedOpIds(new Set(initialOpIds))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedRoleId || !selectedPageId) {
      setError('Please select both a Role and a Page.')
      return
    }

    setSaving(true)
    setError(null)
    try {
      const payload = {
        roleId: Number(selectedRoleId),
        pageId: Number(selectedPageId),
        operationIds: Array.from(allowedOpIds),
      }
      await api.post('/super-admin/role-page-operations/bulk', payload)
      setInitialOpIds(new Set(allowedOpIds))
      showToast(
        'success',
        `Saved permissions (${allowedOpIds.size} allowed) for "${selectedRole?.RoleName}" on "${selectedPage?.PageName}"`
      )
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to save granular permissions'))
      showToast('error', getApiErrorMessage(err, 'Failed to save granular permissions'))
    } finally {
      setSaving(false)
    }
  }

  const getPageModuleName = () => {
    if (!selectedPage) return 'Security'
    return selectedPage.ModuleLabel || selectedPage.ModuleName || 'Security'
  }

  const getPageSubModuleName = () => {
    if (!selectedPage) return 'Security Configuration'
    return selectedPage.SubModuleLabel || selectedPage.SubModuleName || 'Security Configuration'
  }

  const allSelected = availableOps.length > 0 && allowedOpIds.size === availableOps.length
  const someSelected = allowedOpIds.size > 0 && allowedOpIds.size < availableOps.length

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
        <h1 className="text-2xl font-bold text-slate-900">Role Page Operation</h1>
        <div className="text-xs sm:text-sm text-slate-500 flex items-center gap-2">
          <Link to="/" className="text-rose-600 hover:underline font-medium">
            Home
          </Link>
          <span>•</span>
          <Link to="/super-admin/role-pages" className="text-rose-600 hover:underline font-medium">
            Role Page
          </Link>
          <span>•</span>
          <span className="text-slate-700 font-medium">Role Page Operation</span>
        </div>
      </div>

      {/* Selectors Card */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
        <div className="border-b border-slate-100 pb-3">
          <span className="text-sm font-semibold text-rose-600">Select Role and Page</span>
          <p className="text-xs text-slate-500 mt-0.5">
            Choose both a Role and a Page to configure granular operation-level permissions.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Role <span className="text-rose-600">*</span>
            </label>
            <select
              value={selectedRoleId}
              onChange={(e) => handleRoleChange(e.target.value)}
              disabled={loadingCombos}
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

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Page <span className="text-rose-600">*</span>
            </label>
            <select
              value={selectedPageId}
              onChange={(e) => handlePageChange(e.target.value)}
              disabled={loadingCombos}
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 disabled:bg-slate-100"
            >
              <option value="">-- Select a Page --</option>
              {pages.map((p) => (
                <option key={p.PageID} value={p.PageID}>
                  {p.PageName} {p.PageNo ? `(#${p.PageNo})` : ''}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* Permissions Matrix */}
      {selectedRoleId && selectedPageId ? (
        <form onSubmit={handleSubmit} className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          {/* Section Header */}
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-slate-900">
                {getPageModuleName()} &gt; {getPageSubModuleName()} ({selectedPage?.PageName})
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-100 text-rose-700">
                {allowedOpIds.size} / {availableOps.length}
              </span>
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={allSelected}
                ref={(el) => {
                  if (el) el.indeterminate = someSelected
                }}
                onChange={handleToggleSelectAll}
                className="w-4 h-4 rounded accent-rose-600"
              />
              <span>Select All Operations</span>
            </label>
          </div>

          {/* Matrix Content */}
          <div className="p-5">
            {loadingOps ? (
              <div className="py-12 text-center text-slate-400 text-sm">
                Loading operation permissions...
              </div>
            ) : availableOps.length === 0 ? (
              <div className="py-12 text-center text-slate-400 text-sm">
                No operations found for this page.
              </div>
            ) : (
              <div className="space-y-4">
                {/* Horizontal row style as specified in reference */}
                <div className="bg-slate-50/80 border border-slate-200 rounded-xl p-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200/80 pb-3 mb-3">
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
                      <span className="w-6 h-6 rounded-md bg-slate-200 text-slate-800 flex items-center justify-center text-[11px]">
                        1
                      </span>
                      <span>{selectedPage?.PageName}</span>
                      <span className="text-slate-400 font-normal">|</span>
                      <span className="text-slate-500 font-normal">
                        Role: <strong className="text-slate-800">{selectedRole?.RoleName}</strong>
                      </span>
                    </div>
                    <span className="text-xs text-slate-500">
                      {allowedOpIds.size} of {availableOps.length} enabled
                    </span>
                  </div>

                  {/* Inline Checkbox Group */}
                  <div className="flex flex-wrap gap-2.5 sm:gap-3">
                    {availableOps.map((op) => {
                      const isAllowed = allowedOpIds.has(op.OperationID)
                      return (
                        <label
                          key={op.OperationID}
                          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border text-xs font-medium cursor-pointer transition select-none ${
                            isAllowed
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-300 shadow-xs'
                              : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isAllowed}
                            onChange={() => handleToggleOperation(op.OperationID)}
                            className="w-4 h-4 rounded accent-emerald-600"
                          />
                          <span className="font-semibold">{op.OperationKey}</span>
                          <span className="text-[11px] text-slate-400 hidden md:inline">
                            ({op.Label})
                          </span>
                        </label>
                      )
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Footer Bar */}
          <div className="px-5 py-4 border-t border-slate-200 bg-slate-50/50 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <label className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={allSelected}
                  ref={(el) => {
                    if (el) el.indeterminate = someSelected
                  }}
                  onChange={handleToggleSelectAll}
                  className="w-4 h-4 rounded accent-rose-600"
                />
                <span>Select All Operations</span>
              </label>
              <span className="text-xs text-slate-400">
                ({allowedOpIds.size} of {availableOps.length} granted)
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
                {saving ? 'Saving...' : 'Save Permissions'}
              </button>
            </div>
          </div>
        </form>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-12 text-center text-slate-400 text-sm">
          Please select both a Role and a Page above to view and assign granular CRUD permissions.
        </div>
      )}
    </div>
  )
}
