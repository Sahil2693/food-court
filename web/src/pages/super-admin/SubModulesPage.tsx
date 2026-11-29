import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import axios from 'axios'
import { api, getApiErrorMessage } from '@/lib/api'

export type SubModuleRow = {
  SubModuleID: number
  ModuleID: number
  ModuleName?: string | null
  ModuleLabel?: string | null
  SubModuleKey: string
  Label: string
  SortOrder: number
  IsActive: 0 | 1
  PageCount?: number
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

type SubModuleFormState = {
  ModuleID: number | ''
  SubModuleKey: string
  Label: string
  SortOrder: number
  IsActive: boolean
}

const EMPTY_FORM: SubModuleFormState = {
  ModuleID: '',
  SubModuleKey: '',
  Label: '',
  SortOrder: 0,
  IsActive: true,
}

export default function SubModulesPage() {
  const [submodules, setSubmodules] = useState<SubModuleRow[]>([])
  const [moduleCombo, setModuleCombo] = useState<ModuleComboItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  // Search & filter state
  const [selectedModuleFilter, setSelectedModuleFilter] = useState<string>('all')
  const [searchInput, setSearchInput] = useState('')
  const [statusInput, setStatusInput] = useState<'all' | '1' | '0'>('all')
  const [appliedModuleFilter, setAppliedModuleFilter] = useState<string>('all')
  const [appliedSearch, setAppliedSearch] = useState('')
  const [appliedStatus, setAppliedStatus] = useState<'all' | '1' | '0'>('all')
  const [filterOpen, setFilterOpen] = useState(true)

  // Add / Edit modal
  const [formOpen, setFormOpen] = useState(false)
  const [editingSubModule, setEditingSubModule] = useState<SubModuleRow | null>(null)
  const [form, setForm] = useState<SubModuleFormState>(EMPTY_FORM)
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  // View modal
  const [viewingSubModule, setViewingSubModule] = useState<SubModuleRow | null>(null)

  // Delete modal
  const [deletingSubModule, setDeletingSubModule] = useState<SubModuleRow | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deleteCanDeactivate, setDeleteCanDeactivate] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text })
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev))
    }, 3500)
  }

  // Fetch Module dropdown for filters and form
  const fetchModuleCombo = useCallback(async () => {
    try {
      const res = await api.get<{ data?: ModuleComboItem[] } | ModuleComboItem[]>('/super-admin/modules/combo')
      const data = Array.isArray(res.data) ? res.data : (res.data?.data ?? [])
      setModuleCombo(data)
    } catch {
      // Fallback: try fetching all active modules
      try {
        const res = await api.get<{ data?: ModuleComboItem[] } | ModuleComboItem[]>('/super-admin/modules?isActive=1')
        const data = Array.isArray(res.data) ? res.data : (res.data?.data ?? [])
        setModuleCombo(data)
      } catch {
        // Silently keep empty
      }
    }
  }, [])

  const fetchSubModules = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await api.get<{ data?: SubModuleRow[] } | SubModuleRow[]>('/super-admin/submodules', {
        params: {
          moduleId: appliedModuleFilter !== 'all' ? appliedModuleFilter : undefined,
          search: appliedSearch || undefined,
          isActive: appliedStatus,
        },
      })
      const data = Array.isArray(res.data) ? res.data : (res.data?.data ?? [])
      setSubmodules(data)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load submodules'))
    } finally {
      setLoading(false)
    }
  }, [appliedModuleFilter, appliedSearch, appliedStatus])

  useEffect(() => {
    fetchModuleCombo()
  }, [fetchModuleCombo])

  useEffect(() => {
    fetchSubModules()
  }, [fetchSubModules])

  const handleFilterSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setAppliedModuleFilter(selectedModuleFilter)
    setAppliedSearch(searchInput.trim())
    setAppliedStatus(statusInput)
  }

  const handleClearFilters = () => {
    setSelectedModuleFilter('all')
    setSearchInput('')
    setStatusInput('all')
    setAppliedModuleFilter('all')
    setAppliedSearch('')
    setAppliedStatus('all')
  }

  const openAddModal = () => {
    setEditingSubModule(null)
    setForm({
      ...EMPTY_FORM,
      ModuleID: moduleCombo.length > 0 ? moduleCombo[0].ModuleID : '',
    })
    setFormError(null)
    setFormOpen(true)
  }

  const openEditModal = async (sub: SubModuleRow) => {
    setFormError(null)
    setEditingSubModule(sub)
    setForm({
      ModuleID: sub.ModuleID,
      SubModuleKey: sub.SubModuleKey,
      Label: sub.Label,
      SortOrder: sub.SortOrder ?? 0,
      IsActive: sub.IsActive === 1,
    })
    setFormOpen(true)

    try {
      const res = await api.get<{ data?: SubModuleRow } | SubModuleRow>(`/super-admin/submodules/${sub.SubModuleID}`)
      const fresh = ('data' in res.data && res.data.data) ? res.data.data : (res.data as SubModuleRow)
      if (fresh) {
        setEditingSubModule(fresh)
        setForm({
          ModuleID: fresh.ModuleID,
          SubModuleKey: fresh.SubModuleKey,
          Label: fresh.Label,
          SortOrder: fresh.SortOrder ?? 0,
          IsActive: fresh.IsActive === 1,
        })
      }
    } catch {
      // Keep row snapshot if PK refresh fails
    }
  }

  const handleSaveSubModule = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.ModuleID) {
      setFormError('Please select a parent module.')
      return
    }
    const trimmedKey = form.SubModuleKey.trim().toUpperCase()
    const trimmedLabel = form.Label.trim()

    if (trimmedKey.length < 2) {
      setFormError('SubModule Key must be at least 2 characters.')
      return
    }
    if (trimmedLabel.length < 2) {
      setFormError('SubModule Label must be at least 2 characters.')
      return
    }

    setSaving(true)
    setFormError(null)
    try {
      const payload = {
        ModuleID: Number(form.ModuleID),
        SubModuleKey: trimmedKey,
        Label: trimmedLabel,
        SortOrder: Number(form.SortOrder) || 0,
        IsActive: form.IsActive ? 1 : 0,
      }

      if (editingSubModule) {
        await api.put(`/super-admin/submodules/${editingSubModule.SubModuleID}`, payload)
        showToast('success', `SubModule "${trimmedLabel}" updated successfully`)
      } else {
        await api.post('/super-admin/submodules', payload)
        showToast('success', `SubModule "${trimmedLabel}" created successfully`)
      }

      setFormOpen(false)
      await fetchSubModules()
    } catch (err) {
      setFormError(getApiErrorMessage(err, 'Failed to save submodule'))
    } finally {
      setSaving(false)
    }
  }

  const handleToggleStatus = async (sub: SubModuleRow) => {
    const nextStatus = sub.IsActive === 1 ? 0 : 1
    try {
      await api.patch(`/super-admin/submodules/${sub.SubModuleID}/status`, { IsActive: nextStatus })
      showToast(
        'success',
        `SubModule "${sub.Label}" ${nextStatus === 1 ? 'activated' : 'deactivated'}`
      )
      await fetchSubModules()
    } catch (err) {
      showToast('error', getApiErrorMessage(err, 'Could not change submodule status'))
    }
  }

  const openDeleteModal = (sub: SubModuleRow) => {
    setDeletingSubModule(sub)
    setDeleteError(null)
    setDeleteCanDeactivate(false)
  }

  const handleConfirmDelete = async () => {
    if (!deletingSubModule) return
    setDeleting(true)
    setDeleteError(null)
    setDeleteCanDeactivate(false)
    try {
      await api.delete(`/super-admin/submodules/${deletingSubModule.SubModuleID}`)
      showToast('success', `SubModule "${deletingSubModule.Label}" deleted`)
      setDeletingSubModule(null)
      await fetchSubModules()
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.status === 409) {
        const data = err.response.data as { error?: string; canDeactivate?: boolean; pagesCount?: number }
        setDeleteCanDeactivate(true)
        const countMsg = data?.pagesCount !== undefined ? ` (${data.pagesCount} pages)` : ''
        setDeleteError(`Cannot delete submodule because it has associated pages${countMsg}. You can deactivate it instead.`)
      } else {
        setDeleteError(getApiErrorMessage(err, 'Failed to delete submodule'))
      }
    } finally {
      setDeleting(false)
    }
  }

  const handleDeactivateInstead = async () => {
    if (!deletingSubModule) return
    setDeleting(true)
    try {
      await api.patch(`/super-admin/submodules/${deletingSubModule.SubModuleID}/status`, { IsActive: 0 })
      showToast('success', `SubModule "${deletingSubModule.Label}" deactivated`)
      setDeletingSubModule(null)
      await fetchSubModules()
    } catch (err) {
      setDeleteError(getApiErrorMessage(err, 'Failed to deactivate submodule'))
    } finally {
      setDeleting(false)
    }
  }

  const getModuleName = (sub: SubModuleRow) => {
    if (sub.ModuleLabel) return sub.ModuleLabel
    if (sub.ModuleName) return sub.ModuleName
    const found = moduleCombo.find((m) => m.ModuleID === sub.ModuleID)
    return found ? found.Label : `Module #${sub.ModuleID}`
  }

  const handleExportCsv = () => {
    const headers = ['SubModuleID', 'Module', 'SubModuleKey', 'Label', 'SortOrder', 'Pages', 'Status', 'Created']
    const escape = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`
    const rows = submodules.map((s) =>
      [
        s.SubModuleID,
        getModuleName(s),
        s.SubModuleKey,
        s.Label,
        s.SortOrder,
        s.PageCount ?? 0,
        s.IsActive === 1 ? 'Active' : 'Inactive',
        s.Created,
      ]
        .map(escape)
        .join(',')
    )
    const csv = [headers.join(','), ...rows].join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `sec_submodules_${new Date().toISOString().slice(0, 10)}.csv`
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
        <h1 className="text-2xl font-bold text-slate-900">SubModule List</h1>
        <div className="text-xs sm:text-sm text-slate-500 flex items-center gap-2">
          <Link to="/" className="text-rose-600 hover:underline font-medium">
            Home
          </Link>
          <span>•</span>
          <span>Security</span>
          <span>•</span>
          <span className="text-slate-700 font-medium">SubModules</span>
        </div>
      </div>

      {/* Search / Filter Card */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <button
          type="button"
          onClick={() => setFilterOpen((v) => !v)}
          className="w-full px-5 py-3.5 flex items-center justify-between text-left border-b border-slate-100 hover:bg-slate-50/70 transition"
        >
          <span className="text-sm font-semibold text-rose-600">Search SubModule</span>
          <span className="text-xs text-slate-400">{filterOpen ? '▲' : '▼'}</span>
        </button>

        {filterOpen && (
          <form onSubmit={handleFilterSubmit} className="p-5 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  Parent Module
                </label>
                <select
                  value={selectedModuleFilter}
                  onChange={(e) => setSelectedModuleFilter(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                >
                  <option value="all">All Modules</option>
                  {moduleCombo.map((m) => (
                    <option key={m.ModuleID} value={String(m.ModuleID)}>
                      {m.Label} ({m.ModuleKey})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  SubModule Key / Label
                </label>
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search key or label..."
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
            <h2 className="text-base font-bold text-slate-900">SEC_SubModule Records</h2>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700">
              {submodules.length}
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={submodules.length === 0}
              className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 text-xs sm:text-sm font-medium transition"
            >
              Export CSV
            </button>
            <button
              type="button"
              onClick={openAddModal}
              className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-semibold shadow-sm transition"
            >
              + Add SubModule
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
                <th className="py-3 px-4 w-14">#</th>
                <th className="py-3 px-4">Module</th>
                <th className="py-3 px-4">SubModule Key</th>
                <th className="py-3 px-4">Label</th>
                <th className="py-3 px-4 text-center">Sort Order</th>
                <th className="py-3 px-4 text-center">Pages</th>
                <th className="py-3 px-4 text-center">Status</th>
                <th className="py-3 px-4">Created</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-400">
                    Loading submodules...
                  </td>
                </tr>
              ) : submodules.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-400">
                    No submodules found matching your filter.
                  </td>
                </tr>
              ) : (
                submodules.map((sub, idx) => (
                  <tr key={sub.SubModuleID} className="hover:bg-slate-50/80 transition">
                    <td className="py-3.5 px-4 text-slate-500 font-medium">{idx + 1}</td>
                    <td className="py-3.5 px-4">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-100">
                        {getModuleName(sub)}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="font-mono text-xs font-bold text-slate-800 bg-slate-100 px-2 py-0.5 rounded">
                        {sub.SubModuleKey}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 font-semibold text-slate-900">{sub.Label}</td>
                    <td className="py-3.5 px-4 text-center text-slate-600">{sub.SortOrder}</td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="inline-flex items-center justify-center min-w-[28px] px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 font-semibold text-xs">
                        {sub.PageCount ?? 0}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(sub)}
                        title="Click to toggle Active / Inactive"
                        className={`px-2.5 py-1 rounded-full text-xs font-semibold transition ${
                          sub.IsActive === 1
                            ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'
                            : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                        }`}
                      >
                        {sub.IsActive === 1 ? 'Active' : 'Inactive'}
                      </button>
                    </td>
                    <td className="py-3.5 px-4 text-slate-500 text-xs whitespace-nowrap">
                      {sub.Created}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setViewingSubModule(sub)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 text-xs font-medium transition"
                        >
                          View
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(sub)}
                          className="px-2.5 py-1.5 rounded-lg border border-blue-200 text-blue-700 bg-blue-50/50 hover:bg-blue-100 text-xs font-medium transition"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => openDeleteModal(sub)}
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

      {/* Add / Edit SubModule Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-lg w-full overflow-hidden border border-slate-200">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">
                {editingSubModule ? 'Edit SubModule' : 'Add SubModule'}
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

            <form onSubmit={handleSaveSubModule} className="p-6 space-y-4">
              {formError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-700">
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Parent Module <span className="text-rose-600">*</span>
                </label>
                <select
                  required
                  value={form.ModuleID}
                  onChange={(e) => setForm((f) => ({ ...f, ModuleID: Number(e.target.value) || '' }))}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                >
                  <option value="">-- Select Parent Module --</option>
                  {moduleCombo.map((m) => (
                    <option key={m.ModuleID} value={m.ModuleID}>
                      {m.Label} ({m.ModuleKey})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    SubModule Key <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={form.SubModuleKey}
                    onChange={(e) => setForm((f) => ({ ...f, SubModuleKey: e.target.value.toUpperCase() }))}
                    placeholder="e.g. SEC_ACCESS"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm font-mono uppercase text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                  />
                  <span className="text-[11px] text-slate-400">Unique uppercase key</span>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Display Label <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={form.Label}
                    onChange={(e) => setForm((f) => ({ ...f, Label: e.target.value }))}
                    placeholder="e.g. Users & Roles"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Sort Order
                  </label>
                  <input
                    type="number"
                    value={form.SortOrder}
                    onChange={(e) => setForm((f) => ({ ...f, SortOrder: parseInt(e.target.value, 10) || 0 }))}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                  />
                </div>

                <div className="pt-4">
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

      {/* View SubModule Details Modal */}
      {viewingSubModule && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full overflow-hidden border border-slate-200">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">SubModule Details</h3>
              <button
                type="button"
                onClick={() => setViewingSubModule(null)}
                className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-bold flex items-center justify-center"
              >
                ✕
              </button>
            </div>
            <div className="p-6 space-y-3 text-sm">
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">SubModule ID</span>
                <span className="font-semibold text-slate-900">#{viewingSubModule.SubModuleID}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Parent Module</span>
                <span className="font-semibold text-rose-700">{getModuleName(viewingSubModule)}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">SubModule Key</span>
                <span className="font-mono font-bold text-slate-900">{viewingSubModule.SubModuleKey}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Display Label</span>
                <span className="font-semibold text-slate-900">{viewingSubModule.Label}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Sort Order</span>
                <span className="font-semibold text-slate-900">{viewingSubModule.SortOrder}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Pages Count</span>
                <span className="font-semibold text-indigo-700">
                  {viewingSubModule.PageCount ?? 0} page(s)
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Status</span>
                <span
                  className={`font-semibold ${
                    viewingSubModule.IsActive === 1 ? 'text-emerald-700' : 'text-slate-500'
                  }`}
                >
                  {viewingSubModule.IsActive === 1 ? 'Active' : 'Inactive'}
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100 text-xs">
                <span className="text-slate-500">Created</span>
                <span className="text-slate-700">
                  {viewingSubModule.Created}
                  {viewingSubModule.CreatedByUsername ? ` (${viewingSubModule.CreatedByUsername})` : ''}
                </span>
              </div>
              <div className="flex justify-between py-1.5 text-xs">
                <span className="text-slate-500">Modified</span>
                <span className="text-slate-700">
                  {viewingSubModule.Modified
                    ? `${viewingSubModule.Modified}${
                        viewingSubModule.ModifiedByUsername ? ` (${viewingSubModule.ModifiedByUsername})` : ''
                      }`
                    : 'Never modified (NULL)'}
                </span>
              </div>
            </div>
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setViewingSubModule(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-sm font-medium text-slate-700"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete / Deactivate Confirmation Modal */}
      {deletingSubModule && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full overflow-hidden border border-slate-200">
            <div className="px-6 py-4 border-b border-slate-200">
              <h3 className="text-lg font-bold text-slate-900">Delete SubModule</h3>
            </div>
            <div className="p-6 space-y-3 text-sm text-slate-700">
              <p>
                Are you sure you want to delete submodule{' '}
                <strong className="text-slate-900">"{deletingSubModule.Label}"</strong> ({deletingSubModule.SubModuleKey})?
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
                onClick={() => setDeletingSubModule(null)}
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
