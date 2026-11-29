import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, getApiErrorMessage } from '@/lib/api'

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
  IsActive?: 0 | 1 | boolean
  IsMapped?: 0 | 1 | boolean
}

export default function PageOperationsPage() {
  const [pages, setPages] = useState<PageComboItem[]>([])
  const [selectedPageId, setSelectedPageId] = useState<number | ''>('')
  const [selectedPage, setSelectedPage] = useState<PageComboItem | null>(null)

  const [allOperations, setAllOperations] = useState<OperationItem[]>([])
  const [checkedOpIds, setCheckedOpIds] = useState<Set<number>>(new Set())
  const [initialOpIds, setInitialOpIds] = useState<Set<number>>(new Set())

  const [loadingPages, setLoadingPages] = useState(true)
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

  // Load pages for combo
  const fetchPages = useCallback(async () => {
    setLoadingPages(true)
    try {
      const res = await api.get<{ data?: PageComboItem[] } | PageComboItem[]>('/super-admin/pages/combo')
      const data = Array.isArray(res.data) ? res.data : (res.data?.data ?? [])
      setPages(data)
    } catch {
      // fallback to /pages
      try {
        const res = await api.get<{ data?: PageComboItem[] } | PageComboItem[]>('/super-admin/pages')
        const data = Array.isArray(res.data) ? res.data : (res.data?.data ?? [])
        setPages(data)
      } catch (err) {
        setError(getApiErrorMessage(err, 'Failed to load pages'))
      }
    } finally {
      setLoadingPages(false)
    }
  }, [])

  // Load all operations master list
  const fetchOperationsMaster = useCallback(async () => {
    try {
      const res = await api.get<{ data?: OperationItem[] } | OperationItem[]>('/super-admin/operations')
      const data = Array.isArray(res.data) ? res.data : (res.data?.data ?? [])
      if (data.length > 0) {
        setAllOperations(data)
      }
    } catch {
      // Silently ignore; will also try combo or page-operations
    }
  }, [])

  useEffect(() => {
    fetchPages()
    fetchOperationsMaster()
  }, [fetchPages, fetchOperationsMaster])

  // When selectedPageId changes, load mapped operations for that page
  const fetchPageOperations = useCallback(async (pageId: number) => {
    setLoadingOps(true)
    setError(null)
    try {
      const res = await api.get<any>(`/super-admin/page-operations`, {
        params: { pageId },
      })
      const resData = res.data?.data ?? res.data

      let mappedIds = new Set<number>()
      let opsList: OperationItem[] = []

      if (Array.isArray(resData)) {
        // If array of operations with isMapped flag or mapped records
        resData.forEach((item: any) => {
          if (item.OperationID) {
            opsList.push({
              OperationID: item.OperationID,
              OperationKey: item.OperationKey || `Op_${item.OperationID}`,
              Label: item.Label || item.OperationKey || `Operation #${item.OperationID}`,
              SortOrder: item.SortOrder,
            })
            if (item.IsMapped === 1 || item.IsMapped === true || item.IsActive === 1 || item.IsActive === true) {
              mappedIds.add(item.OperationID)
            }
          }
        })
      } else if (resData && typeof resData === 'object') {
        if (Array.isArray(resData.operations)) {
          opsList = resData.operations
        }
        if (Array.isArray(resData.operationIds)) {
          mappedIds = new Set(resData.operationIds)
        } else if (Array.isArray(resData.selectedOperationIds)) {
          mappedIds = new Set(resData.selectedOperationIds)
        }
      }

      // If page-operations didn't return full list of operations, use master list
      if (opsList.length > 0) {
        setAllOperations(opsList)
      }

      setCheckedOpIds(mappedIds)
      setInitialOpIds(new Set(mappedIds))
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load page operations'))
    } finally {
      setLoadingOps(false)
    }
  }, [])

  const handlePageChange = (newPageIdStr: string) => {
    if (!newPageIdStr) {
      setSelectedPageId('')
      setSelectedPage(null)
      setCheckedOpIds(new Set())
      setInitialOpIds(new Set())
      return
    }
    const pageId = Number(newPageIdStr)
    setSelectedPageId(pageId)
    const found = pages.find((p) => p.PageID === pageId) || null
    setSelectedPage(found)
    fetchPageOperations(pageId)
  }

  const handleToggleOperation = (opId: number) => {
    setCheckedOpIds((prev) => {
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
    if (checkedOpIds.size === allOperations.length) {
      setCheckedOpIds(new Set())
    } else {
      setCheckedOpIds(new Set(allOperations.map((o) => o.OperationID)))
    }
  }

  const handleReset = () => {
    setCheckedOpIds(new Set(initialOpIds))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedPageId) {
      setError('Please select a page first.')
      return
    }

    setSaving(true)
    setError(null)
    try {
      const payload = {
        pageId: Number(selectedPageId),
        operationIds: Array.from(checkedOpIds),
      }
      await api.post('/super-admin/page-operations/bulk', payload)
      setInitialOpIds(new Set(checkedOpIds))
      showToast('success', `Saved ${checkedOpIds.size} operation(s) for "${selectedPage?.PageName}"`)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to save page operations'))
      showToast('error', getApiErrorMessage(err, 'Failed to save page operations'))
    } finally {
      setSaving(false)
    }
  }

  const getPageModuleName = () => {
    if (!selectedPage) return '—'
    return selectedPage.ModuleLabel || selectedPage.ModuleName || 'Security'
  }

  const getPageSubModuleName = () => {
    if (!selectedPage) return '—'
    return selectedPage.SubModuleLabel || selectedPage.SubModuleName || 'Security Configuration'
  }

  const allSelected = allOperations.length > 0 && checkedOpIds.size === allOperations.length
  const someSelected = checkedOpIds.size > 0 && checkedOpIds.size < allOperations.length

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
        <h1 className="text-2xl font-bold text-slate-900">Page Operation</h1>
        <div className="text-xs sm:text-sm text-slate-500 flex items-center gap-2">
          <Link to="/" className="text-rose-600 hover:underline font-medium">
            Home
          </Link>
          <span>•</span>
          <Link to="/super-admin/pages" className="text-rose-600 hover:underline font-medium">
            Page
          </Link>
          <span>•</span>
          <span className="text-slate-700 font-medium">Page Operation</span>
        </div>
      </div>

      {/* Page Selector Card */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
        <div className="border-b border-slate-100 pb-3">
          <span className="text-sm font-semibold text-rose-600">Select Page</span>
          <p className="text-xs text-slate-500 mt-0.5">
            Choose a page to configure supported operations and actions.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Page <span className="text-rose-600">*</span>
            </label>
            <select
              value={selectedPageId}
              onChange={(e) => handlePageChange(e.target.value)}
              disabled={loadingPages}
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

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              Module
            </label>
            <input
              type="text"
              readOnly
              value={getPageModuleName()}
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 bg-slate-50 text-sm text-slate-600 cursor-not-allowed"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              SubModule
            </label>
            <input
              type="text"
              readOnly
              value={getPageSubModuleName()}
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 bg-slate-50 text-sm text-slate-600 cursor-not-allowed"
            />
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* Operations Card */}
      {selectedPageId ? (
        <form onSubmit={handleSubmit} className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          {/* Group Header */}
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-slate-900">
                {getPageModuleName()} &gt; {getPageSubModuleName()}
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-100 text-rose-700">
                {checkedOpIds.size} / {allOperations.length}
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
              <span>Select All in Page</span>
            </label>
          </div>

          {/* Operations List */}
          <div className="p-5">
            {loadingOps ? (
              <div className="py-12 text-center text-slate-400 text-sm">
                Loading operations for this page...
              </div>
            ) : allOperations.length === 0 ? (
              <div className="py-12 text-center text-slate-400 text-sm">
                No operations defined in the system.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {allOperations.map((op, idx) => {
                  const isChecked = checkedOpIds.has(op.OperationID)
                  return (
                    <label
                      key={op.OperationID}
                      className={`flex items-start gap-3 p-3.5 rounded-xl border transition cursor-pointer select-none ${
                        isChecked
                          ? 'border-rose-300 bg-rose-50/40 text-slate-900 shadow-sm'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50/60'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => handleToggleOperation(op.OperationID)}
                        className="mt-0.5 w-4 h-4 rounded accent-rose-600 shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-semibold text-sm truncate">
                            {idx + 1}. {op.OperationKey}
                          </span>
                          {op.SortOrder !== undefined && (
                            <span className="text-[10px] text-slate-400 font-mono">
                              #{op.SortOrder}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5 truncate">
                          {op.Label}
                        </p>
                      </div>
                    </label>
                  )
                })}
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
                ({checkedOpIds.size} of {allOperations.length} selected)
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
                {saving ? 'Saving...' : 'Save Page Operations'}
              </button>
            </div>
          </div>
        </form>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-12 text-center text-slate-400 text-sm">
          Please select a Page above to view and assign its supported operations.
        </div>
      )}
    </div>
  )
}
