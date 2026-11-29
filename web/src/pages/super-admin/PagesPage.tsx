import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import axios from 'axios'
import { api, getApiErrorMessage } from '@/lib/api'

export type PageRow = {
  PageID: number
  SubModuleID: number
  ModuleID?: number
  ModuleName?: string | null
  ModuleLabel?: string | null
  SubModuleName?: string | null
  SubModuleLabel?: string | null
  PageName: string
  PageNo: number
  PageURL: string | null
  Description: string | null
  IsActive: 0 | 1
  OperationCount?: number
  RoleCount?: number
  Created: string
  CreatedByUserID: number | null
  Modified: string | null
  ModifiedByUserID: number | null
  CreatedByUsername?: string | null
  ModifiedByUsername?: string | null
}

type ModuleComboItem = {
  ModuleID: number
  ModuleKey: string
  Label: string
}

type SubModuleComboItem = {
  SubModuleID: number
  ModuleID: number
  SubModuleKey: string
  Label: string
}

type PageFormState = {
  ModuleID: number | ''
  SubModuleID: number | ''
  PageName: string
  PageNo: number | ''
  PageURL: string
  Description: string
  IsActive: boolean
}

const EMPTY_FORM: PageFormState = {
  ModuleID: '',
  SubModuleID: '',
  PageName: '',
  PageNo: '',
  PageURL: '',
  Description: '',
  IsActive: true,
}

export default function PagesPage() {
  const [pages, setPages] = useState<PageRow[]>([])
  const [moduleCombo, setModuleCombo] = useState<ModuleComboItem[]>([])
  const [allSubModules, setAllSubModules] = useState<SubModuleComboItem[]>([])
  const [filterSubModules, setFilterSubModules] = useState<SubModuleComboItem[]>([])
  const [formSubModules, setFormSubModules] = useState<SubModuleComboItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  // Search & filter state
  const [selectedModuleFilter, setSelectedModuleFilter] = useState<string>('all')
  const [selectedSubModuleFilter, setSelectedSubModuleFilter] = useState<string>('all')
  const [searchInput, setSearchInput] = useState('')
  const [statusInput, setStatusInput] = useState<'all' | '1' | '0'>('all')

  const [appliedModuleFilter, setAppliedModuleFilter] = useState<string>('all')
  const [appliedSubModuleFilter, setAppliedSubModuleFilter] = useState<string>('all')
  const [appliedSearch, setAppliedSearch] = useState('')
  const [appliedStatus, setAppliedStatus] = useState<'all' | '1' | '0'>('all')
  const [filterOpen, setFilterOpen] = useState(true)

  // Add / Edit modal
  const [formOpen, setFormOpen] = useState(false)
  const [editingPage, setEditingPage] = useState<PageRow | null>(null)
  const [form, setForm] = useState<PageFormState>(EMPTY_FORM)
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  // View modal
  const [viewingPage, setViewingPage] = useState<PageRow | null>(null)

  // Delete modal
  const [deletingPage, setDeletingPage] = useState<PageRow | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deleteCanDeactivate, setDeleteCanDeactivate] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text })
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev))
    }, 3500)
  }

  // Fetch Modules for combo
  const fetchModuleCombo = useCallback(async () => {
    try {
      const res = await api.get<{ data?: ModuleComboItem[] } | ModuleComboItem[]>('/super-admin/modules/combo')
      const data = Array.isArray(res.data) ? res.data : (res.data?.data ?? [])
      setModuleCombo(data)
    } catch {
      // fallback
    }
  }, [])

  // Fetch SubModules combo (or all submodules to filter locally or by moduleId)
  const fetchAllSubModules = useCallback(async () => {
    try {
      const res = await api.get<{ data?: SubModuleComboItem[] } | SubModuleComboItem[]>('/super-admin/submodules/combo')
      const data = Array.isArray(res.data) ? res.data : (res.data?.data ?? [])
      setAllSubModules(data)
    } catch {
      try {
        const res = await api.get<{ data?: SubModuleComboItem[] } | SubModuleComboItem[]>('/super-admin/submodules?isActive=1')
        const data = Array.isArray(res.data) ? res.data : (res.data?.data ?? [])
        setAllSubModules(data)
      } catch {
        // silently ignore
      }
    }
  }, [])

  const fetchPages = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await api.get<{ data?: PageRow[] } | PageRow[]>('/super-admin/pages', {
        params: {
          moduleId: appliedModuleFilter !== 'all' ? appliedModuleFilter : undefined,
          subModuleId: appliedSubModuleFilter !== 'all' ? appliedSubModuleFilter : undefined,
          search: appliedSearch || undefined,
          isActive: appliedStatus,
        },
      })
      const data = Array.isArray(res.data) ? res.data : (res.data?.data ?? [])
      setPages(data)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load pages'))
    } finally {
      setLoading(false)
    }
  }, [appliedModuleFilter, appliedSubModuleFilter, appliedSearch, appliedStatus])

  useEffect(() => {
    fetchModuleCombo()
    fetchAllSubModules()
  }, [fetchModuleCombo, fetchAllSubModules])

  useEffect(() => {
    fetchPages()
  }, [fetchPages])

  // Update filter submodule list when module filter changes
  useEffect(() => {
    if (selectedModuleFilter === 'all') {
      setFilterSubModules(allSubModules)
    } else {
      const modId = Number(selectedModuleFilter)
      setFilterSubModules(allSubModules.filter((s) => s.ModuleID === modId))
    }
  }, [selectedModuleFilter, allSubModules])

  // Update form submodule list when form module changes
  useEffect(() => {
    if (!form.ModuleID) {
      setFormSubModules([])
    } else {
      const modId = Number(form.ModuleID)
      const filtered = allSubModules.filter((s) => s.ModuleID === modId)
      setFormSubModules(filtered)
    }
  }, [form.ModuleID, allSubModules])

  const handleFilterSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setAppliedModuleFilter(selectedModuleFilter)
    setAppliedSubModuleFilter(selectedSubModuleFilter)
    setAppliedSearch(searchInput.trim())
    setAppliedStatus(statusInput)
  }

  const handleClearFilters = () => {
    setSelectedModuleFilter('all')
    setSelectedSubModuleFilter('all')
    setSearchInput('')
    setStatusInput('all')
    setAppliedModuleFilter('all')
    setAppliedSubModuleFilter('all')
    setAppliedSearch('')
    setAppliedStatus('all')
  }

  const openAddModal = () => {
    setEditingPage(null)
    const initialMod = moduleCombo.length > 0 ? moduleCombo[0].ModuleID : ''
    const initialSubList = initialMod ? allSubModules.filter((s) => s.ModuleID === initialMod) : []
    const initialSub = initialSubList.length > 0 ? initialSubList[0].SubModuleID : ''

    setForm({
      ...EMPTY_FORM,
      ModuleID: initialMod,
      SubModuleID: initialSub,
    })
    setFormError(null)
    setFormOpen(true)
  }

  const openEditModal = async (page: PageRow) => {
    setFormError(null)
    setEditingPage(page)

    // Find parent module ID from subModule if not on page row
    let resolvedModuleId: number | '' = page.ModuleID ? Number(page.ModuleID) : ''
    if (!resolvedModuleId && page.SubModuleID) {
      const parentSub = allSubModules.find((s) => s.SubModuleID === page.SubModuleID)
      if (parentSub) resolvedModuleId = parentSub.ModuleID
    }

    setForm({
      ModuleID: resolvedModuleId,
      SubModuleID: page.SubModuleID,
      PageName: page.PageName,
      PageNo: page.PageNo,
      PageURL: page.PageURL ?? '',
      Description: page.Description ?? '',
      IsActive: page.IsActive === 1,
    })
    setFormOpen(true)

    try {
      const res = await api.get<{ data?: PageRow } | PageRow>(`/super-admin/pages/${page.PageID}`)
      const fresh = ('data' in res.data && res.data.data) ? res.data.data : (res.data as PageRow)
      if (fresh) {
        setEditingPage(fresh)
        let freshModId: number | '' = fresh.ModuleID ? Number(fresh.ModuleID) : resolvedModuleId
        if (!freshModId && fresh.SubModuleID) {
          const parentSub = allSubModules.find((s) => s.SubModuleID === fresh.SubModuleID)
          if (parentSub) freshModId = parentSub.ModuleID
        }
        setForm({
          ModuleID: freshModId,
          SubModuleID: fresh.SubModuleID,
          PageName: fresh.PageName,
          PageNo: fresh.PageNo,
          PageURL: fresh.PageURL ?? '',
          Description: fresh.Description ?? '',
          IsActive: fresh.IsActive === 1,
        })
      }
    } catch {
      // Keep row snapshot if PK refresh fails
    }
  }

  const handleSavePage = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.SubModuleID) {
      setFormError('Please select a SubModule.')
      return
    }
    const trimmedName = form.PageName.trim()
    const pageNoNum = Number(form.PageNo)

    if (trimmedName.length < 2) {
      setFormError('Page Name must be at least 2 characters.')
      return
    }
    if (!pageNoNum || pageNoNum <= 0) {
      setFormError('Page No must be a positive integer.')
      return
    }

    setSaving(true)
    setFormError(null)
    try {
      const payload = {
        SubModuleID: Number(form.SubModuleID),
        PageName: trimmedName,
        PageNo: pageNoNum,
        PageURL: form.PageURL.trim() || null,
        Description: form.Description.trim() || null,
        IsActive: form.IsActive ? 1 : 0,
      }

      if (editingPage) {
        await api.put(`/super-admin/pages/${editingPage.PageID}`, payload)
        showToast('success', `Page "${trimmedName}" updated successfully`)
      } else {
        await api.post('/super-admin/pages', payload)
        showToast('success', `Page "${trimmedName}" created successfully`)
      }

      setFormOpen(false)
      await fetchPages()
    } catch (err) {
      setFormError(getApiErrorMessage(err, 'Failed to save page'))
    } finally {
      setSaving(false)
    }
  }

  const handleToggleStatus = async (page: PageRow) => {
    const nextStatus = page.IsActive === 1 ? 0 : 1
    try {
      await api.patch(`/super-admin/pages/${page.PageID}/status`, { IsActive: nextStatus })
      showToast(
        'success',
        `Page "${page.PageName}" ${nextStatus === 1 ? 'activated' : 'deactivated'}`
      )
      await fetchPages()
    } catch (err) {
      showToast('error', getApiErrorMessage(err, 'Could not change page status'))
    }
  }

  const openDeleteModal = (page: PageRow) => {
    setDeletingPage(page)
    setDeleteError(null)
    setDeleteCanDeactivate(false)
  }

  const handleConfirmDelete = async () => {
    if (!deletingPage) return
    setDeleting(true)
    setDeleteError(null)
    setDeleteCanDeactivate(false)
    try {
      await api.delete(`/super-admin/pages/${deletingPage.PageID}`)
      showToast('success', `Page "${deletingPage.PageName}" deleted`)
      setDeletingPage(null)
      await fetchPages()
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.status === 409) {
        const data = err.response.data as { error?: string; canDeactivate?: boolean; operationCount?: number; roleCount?: number }
        setDeleteCanDeactivate(true)
        const counts = [
          data?.operationCount ? `${data.operationCount} operations` : null,
          data?.roleCount ? `${data.roleCount} roles` : null,
        ].filter(Boolean).join(', ')
        setDeleteError(`Cannot delete page because it has active associations${counts ? ` (${counts})` : ''}. You can deactivate it instead.`)
      } else {
        setDeleteError(getApiErrorMessage(err, 'Failed to delete page'))
      }
    } finally {
      setDeleting(false)
    }
  }

  const handleDeactivateInstead = async () => {
    if (!deletingPage) return
    setDeleting(true)
    try {
      await api.patch(`/super-admin/pages/${deletingPage.PageID}/status`, { IsActive: 0 })
      showToast('success', `Page "${deletingPage.PageName}" deactivated`)
      setDeletingPage(null)
      await fetchPages()
    } catch (err) {
      setDeleteError(getApiErrorMessage(err, 'Failed to deactivate page'))
    } finally {
      setDeleting(false)
    }
  }

  const getSubModuleName = (page: PageRow) => {
    if (page.SubModuleLabel) return page.SubModuleLabel
    if (page.SubModuleName) return page.SubModuleName
    const found = allSubModules.find((s) => s.SubModuleID === page.SubModuleID)
    return found ? found.Label : `SubModule #${page.SubModuleID}`
  }

  const getModuleName = (page: PageRow) => {
    if (page.ModuleLabel) return page.ModuleLabel
    if (page.ModuleName) return page.ModuleName
    const foundSub = allSubModules.find((s) => s.SubModuleID === page.SubModuleID)
    if (foundSub) {
      const foundMod = moduleCombo.find((m) => m.ModuleID === foundSub.ModuleID)
      if (foundMod) return foundMod.Label
    }
    return page.ModuleID ? `Module #${page.ModuleID}` : '—'
  }

  const handleExportCsv = () => {
    const headers = ['PageID', 'Module', 'SubModule', 'PageName', 'PageNo', 'PageURL', 'Operations', 'Roles', 'Status', 'Created']
    const escape = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`
    const rows = pages.map((p) =>
      [
        p.PageID,
        getModuleName(p),
        getSubModuleName(p),
        p.PageName,
        p.PageNo,
        p.PageURL ?? '',
        p.OperationCount ?? 0,
        p.RoleCount ?? 0,
        p.IsActive === 1 ? 'Active' : 'Inactive',
        p.Created,
      ]
        .map(escape)
        .join(',')
    )
    const csv = [headers.join(','), ...rows].join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `sec_pages_${new Date().toISOString().slice(0, 10)}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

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
        <h1 className="text-2xl font-bold text-slate-900">Pages Master</h1>
        <div className="text-xs sm:text-sm text-slate-500 flex items-center gap-2">
          <Link to="/" className="text-rose-600 hover:underline font-medium">
            Home
          </Link>
          <span>•</span>
          <span>Security</span>
          <span>•</span>
          <span className="text-slate-700 font-medium">Pages</span>
        </div>
      </div>

      {/* Search / Filter Card */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <button
          type="button"
          onClick={() => setFilterOpen((v) => !v)}
          className="w-full px-5 py-3.5 flex items-center justify-between text-left border-b border-slate-100 hover:bg-slate-50/70 transition"
        >
          <span className="text-sm font-semibold text-rose-600">Search Page</span>
          <span className="text-xs text-slate-400">{filterOpen ? '▲' : '▼'}</span>
        </button>

        {filterOpen && (
          <form onSubmit={handleFilterSubmit} className="p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  Parent Module
                </label>
                <select
                  value={selectedModuleFilter}
                  onChange={(e) => {
                    setSelectedModuleFilter(e.target.value)
                    setSelectedSubModuleFilter('all')
                  }}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                >
                  <option value="all">All Modules</option>
                  {moduleCombo.map((m) => (
                    <option key={m.ModuleID} value={String(m.ModuleID)}>
                      {m.Label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  SubModule
                </label>
                <select
                  value={selectedSubModuleFilter}
                  onChange={(e) => setSelectedSubModuleFilter(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                >
                  <option value="all">All SubModules</option>
                  {filterSubModules.map((s) => (
                    <option key={s.SubModuleID} value={String(s.SubModuleID)}>
                      {s.Label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  Page Name / URL / No
                </label>
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search page..."
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  Status
                </label>
                <select
                  value={statusInput}
                  onChange={(e) => setStatusInput(e.target.value as 'all' | '1' | '0')}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                >
                  <option value="all">All Statuses</option>
                  <option value="1">Active Only</option>
                  <option value="0">Inactive Only</option>
                </select>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold shadow-sm transition"
              >
                Filter
              </button>
              <button
                type="button"
                onClick={handleClearFilters}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium transition"
              >
                Clear
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Data Table Card */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h2 className="text-base font-bold text-slate-900">SEC_Page Records</h2>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700">
              {pages.length}
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={pages.length === 0}
              className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 text-xs sm:text-sm font-medium transition"
            >
              Export CSV
            </button>
            <button
              type="button"
              onClick={openAddModal}
              className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-semibold shadow-sm transition"
            >
              + Add Page
            </button>
          </div>
        </div>

        {error && (
          <div className="m-5 p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-700">
            {error}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4 w-12">#</th>
                <th className="py-3 px-4">Module</th>
                <th className="py-3 px-4">SubModule</th>
                <th className="py-3 px-4">Page Name</th>
                <th className="py-3 px-4 text-center">Page No</th>
                <th className="py-3 px-4">Page URL</th>
                <th className="py-3 px-4 text-center">Ops</th>
                <th className="py-3 px-4 text-center">Roles</th>
                <th className="py-3 px-4 text-center">Status</th>
                <th className="py-3 px-4">Created</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={11} className="py-10 text-center text-slate-400">
                    Loading pages...
                  </td>
                </tr>
              ) : pages.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-10 text-center text-slate-400">
                    No pages found matching your filter.
                  </td>
                </tr>
              ) : (
                pages.map((p, idx) => (
                  <tr key={p.PageID} className="hover:bg-slate-50/80 transition">
                    <td className="py-3.5 px-4 text-slate-500 font-medium">{idx + 1}</td>
                    <td className="py-3.5 px-4">
                      <span className="text-xs font-medium text-slate-600">
                        {getModuleName(p)}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-100">
                        {getSubModuleName(p)}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 font-semibold text-slate-900">
                      {p.PageName}
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="font-mono text-xs font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded">
                        {p.PageNo}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-slate-500 font-mono text-xs max-w-[160px] truncate">
                      {p.PageURL || <span className="text-slate-400 italic font-sans">—</span>}
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="inline-flex items-center justify-center min-w-[28px] px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 font-semibold text-xs">
                        {p.OperationCount ?? 0}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="inline-flex items-center justify-center min-w-[28px] px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold text-xs">
                        {p.RoleCount ?? 0}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(p)}
                        title="Click to toggle Active / Inactive"
                        className={`px-2.5 py-1 rounded-full text-xs font-semibold transition ${
                          p.IsActive === 1
                            ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'
                            : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                        }`}
                      >
                        {p.IsActive === 1 ? 'Active' : 'Inactive'}
                      </button>
                    </td>
                    <td className="py-3.5 px-4 text-slate-500 text-xs whitespace-nowrap">
                      {p.Created}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setViewingPage(p)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 text-xs font-medium transition"
                        >
                          View
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(p)}
                          className="px-2.5 py-1.5 rounded-lg border border-blue-200 text-blue-700 bg-blue-50/50 hover:bg-blue-100 text-xs font-medium transition"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => openDeleteModal(p)}
                          className="px-2.5 py-1.5 rounded-lg border border-rose-200 text-rose-700 bg-rose-50/50 hover:bg-rose-100 text-xs font-medium transition"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Page Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-lg w-full overflow-hidden border border-slate-200 max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
              <h3 className="text-lg font-bold text-slate-900">
                {editingPage ? 'Edit Page' : 'Add Page'}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="w-8 h-8 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold flex items-center justify-center transition"
                aria-label="Close modal"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSavePage} className="p-6 space-y-4 overflow-y-auto flex-1">
              {formError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-700">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Parent Module <span className="text-rose-600">*</span>
                  </label>
                  <select
                    required
                    value={form.ModuleID}
                    onChange={(e) => {
                      const modId = Number(e.target.value) || ''
                      const matchingSubs = allSubModules.filter((s) => s.ModuleID === modId)
                      setForm((f) => ({
                        ...f,
                        ModuleID: modId,
                        SubModuleID: matchingSubs.length > 0 ? matchingSubs[0].SubModuleID : '',
                      }))
                    }}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                  >
                    <option value="">-- Select Module --</option>
                    {moduleCombo.map((m) => (
                      <option key={m.ModuleID} value={m.ModuleID}>
                        {m.Label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    SubModule <span className="text-rose-600">*</span>
                  </label>
                  <select
                    required
                    value={form.SubModuleID}
                    onChange={(e) => setForm((f) => ({ ...f, SubModuleID: Number(e.target.value) || '' }))}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                  >
                    <option value="">-- Select SubModule --</option>
                    {formSubModules.map((s) => (
                      <option key={s.SubModuleID} value={s.SubModuleID}>
                        {s.Label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Page Name <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={form.PageName}
                    onChange={(e) => setForm((f) => ({ ...f, PageName: e.target.value }))}
                    placeholder="e.g. Dashboard, User_List"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Page No <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="number"
                    required
                    value={form.PageNo}
                    onChange={(e) => setForm((f) => ({ ...f, PageNo: parseInt(e.target.value, 10) || '' }))}
                    placeholder="e.g. 101, 201"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                  />
                  <span className="text-[11px] text-slate-400">Unique numerical ID</span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Page URL / Route
                </label>
                <input
                  type="text"
                  value={form.PageURL}
                  onChange={(e) => setForm((f) => ({ ...f, PageURL: e.target.value }))}
                  placeholder="e.g. /owner/dashboard or /super-admin/roles"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={form.Description}
                  onChange={(e) => setForm((f) => ({ ...f, Description: e.target.value }))}
                  placeholder="Describe page function..."
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                />
              </div>

              <div className="pt-1">
                <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={form.IsActive}
                    onChange={(e) => setForm((f) => ({ ...f, IsActive: e.target.checked }))}
                    className="w-4 h-4 rounded accent-rose-600"
                  />
                  <span className="text-sm font-medium text-slate-700">Active?</span>
                </label>
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-sm font-semibold shadow-sm transition"
                >
                  {saving ? 'Saving...' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Page Details Modal */}
      {viewingPage && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full overflow-hidden border border-slate-200">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">Page Details</h3>
              <button
                type="button"
                onClick={() => setViewingPage(null)}
                className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-bold flex items-center justify-center"
              >
                ✕
              </button>
            </div>
            <div className="p-6 space-y-3 text-sm">
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Page ID / No</span>
                <span className="font-semibold text-slate-900">
                  #{viewingPage.PageID} (No: {viewingPage.PageNo})
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Hierarchy</span>
                <span className="font-semibold text-rose-700">
                  {getModuleName(viewingPage)} &gt; {getSubModuleName(viewingPage)}
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Page Name</span>
                <span className="font-semibold text-slate-900">{viewingPage.PageName}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">URL Route</span>
                <span className="font-mono text-xs text-slate-800">{viewingPage.PageURL || '—'}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Mapped Operations / Roles</span>
                <span className="font-semibold text-indigo-700">
                  {viewingPage.OperationCount ?? 0} ops • {viewingPage.RoleCount ?? 0} roles
                </span>
              </div>
              <div className="py-1.5 border-b border-slate-100">
                <div className="text-slate-500 mb-1">Description</div>
                <div className="text-slate-800 text-xs">{viewingPage.Description || '—'}</div>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Status</span>
                <span
                  className={`font-semibold ${
                    viewingPage.IsActive === 1 ? 'text-emerald-700' : 'text-slate-500'
                  }`}
                >
                  {viewingPage.IsActive === 1 ? 'Active' : 'Inactive'}
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100 text-xs">
                <span className="text-slate-500">Created</span>
                <span className="text-slate-700">
                  {viewingPage.Created}
                  {viewingPage.CreatedByUsername ? ` (${viewingPage.CreatedByUsername})` : ''}
                </span>
              </div>
              <div className="flex justify-between py-1.5 text-xs">
                <span className="text-slate-500">Modified</span>
                <span className="text-slate-700">
                  {viewingPage.Modified
                    ? `${viewingPage.Modified}${
                        viewingPage.ModifiedByUsername ? ` (${viewingPage.ModifiedByUsername})` : ''
                      }`
                    : 'Never modified (NULL)'}
                </span>
              </div>
            </div>
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setViewingPage(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-sm font-medium text-slate-700"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete / Deactivate Confirmation Modal */}
      {deletingPage && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full overflow-hidden border border-slate-200">
            <div className="px-6 py-4 border-b border-slate-200">
              <h3 className="text-lg font-bold text-slate-900">Delete Page</h3>
            </div>
            <div className="p-6 space-y-3 text-sm text-slate-700">
              <p>
                Are you sure you want to delete page{' '}
                <strong className="text-slate-900">"{deletingPage.PageName}"</strong> (PageNo: {deletingPage.PageNo})?
              </p>
              {deleteError && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs leading-relaxed">
                  {deleteError}
                </div>
              )}
            </div>
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDeletingPage(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-sm font-medium text-slate-700"
              >
                Cancel
              </button>
              {deleteCanDeactivate ? (
                <button
                  type="button"
                  disabled={deleting}
                  onClick={handleDeactivateInstead}
                  className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold"
                >
                  {deleting ? 'Deactivating...' : 'Deactivate Instead'}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={deleting}
                  onClick={handleConfirmDelete}
                  className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold"
                >
                  {deleting ? 'Deleting...' : 'Confirm Delete'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
