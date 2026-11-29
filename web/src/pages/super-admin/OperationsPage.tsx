import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import axios from 'axios'
import { api, getApiErrorMessage } from '@/lib/api'

export type OperationRow = {
  OperationID: number
  OperationKey: string
  Label: string
  SortOrder: number
  IsActive: 0 | 1
  PageCount?: number
  PageUseCount?: number
  Created: string
  CreatedByUserID: number | null
  Modified: string | null
  ModifiedByUserID: number | null
  CreatedByUsername?: string | null
  ModifiedByUsername?: string | null
}

type OperationFormState = {
  OperationKey: string
  Label: string
  SortOrder: number
  IsActive: boolean
}

const EMPTY_FORM: OperationFormState = {
  OperationKey: '',
  Label: '',
  SortOrder: 0,
  IsActive: true,
}

export default function OperationsPage() {
  const [operations, setOperations] = useState<OperationRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  // Search & filter state
  const [searchInput, setSearchInput] = useState('')
  const [statusInput, setStatusInput] = useState<'all' | '1' | '0'>('all')
  const [appliedSearch, setAppliedSearch] = useState('')
  const [appliedStatus, setAppliedStatus] = useState<'all' | '1' | '0'>('all')
  const [filterOpen, setFilterOpen] = useState(true)

  // Add / Edit modal
  const [formOpen, setFormOpen] = useState(false)
  const [editingOperation, setEditingOperation] = useState<OperationRow | null>(null)
  const [form, setForm] = useState<OperationFormState>(EMPTY_FORM)
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  // View modal
  const [viewingOperation, setViewingOperation] = useState<OperationRow | null>(null)

  // Delete modal
  const [deletingOperation, setDeletingOperation] = useState<OperationRow | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deleteCanDeactivate, setDeleteCanDeactivate] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text })
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev))
    }, 3500)
  }

  const fetchOperations = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await api.get<{ data?: OperationRow[] } | OperationRow[]>('/super-admin/operations', {
        params: {
          search: appliedSearch || undefined,
          isActive: appliedStatus,
        },
      })
      const data = Array.isArray(res.data) ? res.data : (res.data?.data ?? [])
      setOperations(data)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load operations'))
    } finally {
      setLoading(false)
    }
  }, [appliedSearch, appliedStatus])

  useEffect(() => {
    fetchOperations()
  }, [fetchOperations])

  const handleFilterSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setAppliedSearch(searchInput.trim())
    setAppliedStatus(statusInput)
  }

  const handleClearFilters = () => {
    setSearchInput('')
    setStatusInput('all')
    setAppliedSearch('')
    setAppliedStatus('all')
  }

  const openAddModal = () => {
    setEditingOperation(null)
    setForm(EMPTY_FORM)
    setFormError(null)
    setFormOpen(true)
  }

  const openEditModal = async (op: OperationRow) => {
    setFormError(null)
    setEditingOperation(op)
    setForm({
      OperationKey: op.OperationKey,
      Label: op.Label,
      SortOrder: op.SortOrder ?? 0,
      IsActive: op.IsActive === 1,
    })
    setFormOpen(true)

    try {
      const res = await api.get<{ data?: OperationRow } | OperationRow>(`/super-admin/operations/${op.OperationID}`)
      const fresh = ('data' in res.data && res.data.data) ? res.data.data : (res.data as OperationRow)
      if (fresh) {
        setEditingOperation(fresh)
        setForm({
          OperationKey: fresh.OperationKey,
          Label: fresh.Label,
          SortOrder: fresh.SortOrder ?? 0,
          IsActive: fresh.IsActive === 1,
        })
      }
    } catch {
      // Keep row snapshot if PK refresh fails
    }
  }

  const handleSaveOperation = async (e: React.FormEvent) => {
    e.preventDefault()
    const trimmedKey = form.OperationKey.trim()
    const trimmedLabel = form.Label.trim()

    if (trimmedKey.length < 2) {
      setFormError('Operation Key must be at least 2 characters.')
      return
    }
    if (trimmedLabel.length < 2) {
      setFormError('Label must be at least 2 characters.')
      return
    }

    setSaving(true)
    setFormError(null)
    try {
      const payload = {
        OperationKey: trimmedKey,
        Label: trimmedLabel,
        SortOrder: Number(form.SortOrder) || 0,
        IsActive: form.IsActive ? 1 : 0,
      }

      if (editingOperation) {
        await api.put(`/super-admin/operations/${editingOperation.OperationID}`, payload)
        showToast('success', `Operation "${trimmedLabel}" updated successfully`)
      } else {
        await api.post('/super-admin/operations', payload)
        showToast('success', `Operation "${trimmedLabel}" created successfully`)
      }

      setFormOpen(false)
      await fetchOperations()
    } catch (err) {
      setFormError(getApiErrorMessage(err, 'Failed to save operation'))
    } finally {
      setSaving(false)
    }
  }

  const handleToggleStatus = async (op: OperationRow) => {
    const nextStatus = op.IsActive === 1 ? 0 : 1
    try {
      await api.patch(`/super-admin/operations/${op.OperationID}/status`, { IsActive: nextStatus })
      showToast(
        'success',
        `Operation "${op.Label}" ${nextStatus === 1 ? 'activated' : 'deactivated'}`
      )
      await fetchOperations()
    } catch (err) {
      showToast('error', getApiErrorMessage(err, 'Could not change operation status'))
    }
  }

  const openDeleteModal = (op: OperationRow) => {
    setDeletingOperation(op)
    setDeleteError(null)
    setDeleteCanDeactivate(false)
  }

  const handleConfirmDelete = async () => {
    if (!deletingOperation) return
    setDeleting(true)
    setDeleteError(null)
    setDeleteCanDeactivate(false)
    try {
      await api.delete(`/super-admin/operations/${deletingOperation.OperationID}`)
      showToast('success', `Operation "${deletingOperation.Label}" deleted`)
      setDeletingOperation(null)
      await fetchOperations()
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.status === 409) {
        const data = err.response.data as { error?: string; canDeactivate?: boolean; pageCount?: number }
        setDeleteCanDeactivate(true)
        const countMsg = data?.pageCount !== undefined ? ` (${data.pageCount} pages)` : ''
        setDeleteError(`Cannot delete operation because it is mapped to pages${countMsg}. You can deactivate it instead.`)
      } else {
        setDeleteError(getApiErrorMessage(err, 'Failed to delete operation'))
      }
    } finally {
      setDeleting(false)
    }
  }

  const handleDeactivateInstead = async () => {
    if (!deletingOperation) return
    setDeleting(true)
    try {
      await api.patch(`/super-admin/operations/${deletingOperation.OperationID}/status`, { IsActive: 0 })
      showToast('success', `Operation "${deletingOperation.Label}" deactivated`)
      setDeletingOperation(null)
      await fetchOperations()
    } catch (err) {
      setDeleteError(getApiErrorMessage(err, 'Failed to deactivate operation'))
    } finally {
      setDeleting(false)
    }
  }

  const getPageUses = (op: OperationRow) => {
    return op.PageCount ?? op.PageUseCount ?? 0
  }

  const handleExportCsv = () => {
    const headers = ['OperationID', 'OperationKey', 'Label', 'SortOrder', 'PageUses', 'Status', 'Created']
    const escape = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`
    const rows = operations.map((op) =>
      [
        op.OperationID,
        op.OperationKey,
        op.Label,
        op.SortOrder,
        getPageUses(op),
        op.IsActive === 1 ? 'Active' : 'Inactive',
        op.Created,
      ]
        .map(escape)
        .join(',')
    )
    const csv = [headers.join(','), ...rows].join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `sec_operations_${new Date().toISOString().slice(0, 10)}.csv`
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
        <h1 className="text-2xl font-bold text-slate-900">Operation List</h1>
        <div className="text-xs sm:text-sm text-slate-500 flex items-center gap-2">
          <Link to="/" className="text-rose-600 hover:underline font-medium">
            Home
          </Link>
          <span>•</span>
          <span>Security</span>
          <span>•</span>
          <span className="text-slate-700 font-medium">Operations</span>
        </div>
      </div>

      {/* Search / Filter Card */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <button
          type="button"
          onClick={() => setFilterOpen((v) => !v)}
          className="w-full px-5 py-3.5 flex items-center justify-between text-left border-b border-slate-100 hover:bg-slate-50/70 transition"
        >
          <span className="text-sm font-semibold text-rose-600">Search Operation</span>
          <span className="text-xs text-slate-400">{filterOpen ? '▲' : '▼'}</span>
        </button>

        {filterOpen && (
          <form onSubmit={handleFilterSubmit} className="p-5 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  Operation Key / Label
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
            <h2 className="text-base font-bold text-slate-900">SEC_Operation Records</h2>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700">
              {operations.length}
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={operations.length === 0}
              className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 text-xs sm:text-sm font-medium transition"
            >
              Export CSV
            </button>
            <button
              type="button"
              onClick={openAddModal}
              className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-semibold shadow-sm transition"
            >
              + Add Operation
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
                <th className="py-3 px-4">Operation Key</th>
                <th className="py-3 px-4">Label</th>
                <th className="py-3 px-4 text-center">Sort Order</th>
                <th className="py-3 px-4 text-center">Page Uses</th>
                <th className="py-3 px-4 text-center">Status</th>
                <th className="py-3 px-4">Created</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    Loading operations...
                  </td>
                </tr>
              ) : operations.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    No operations found matching your filter.
                  </td>
                </tr>
              ) : (
                operations.map((op, idx) => (
                  <tr key={op.OperationID} className="hover:bg-slate-50/80 transition">
                    <td className="py-3.5 px-4 text-slate-500 font-medium">{idx + 1}</td>
                    <td className="py-3.5 px-4">
                      <span className="font-mono text-xs font-bold text-slate-800 bg-slate-100 px-2 py-0.5 rounded">
                        {op.OperationKey}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 font-semibold text-slate-900">{op.Label}</td>
                    <td className="py-3.5 px-4 text-center text-slate-600">{op.SortOrder}</td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="inline-flex items-center justify-center min-w-[28px] px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 font-semibold text-xs">
                        {getPageUses(op)}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(op)}
                        title="Click to toggle Active / Inactive"
                        className={`px-2.5 py-1 rounded-full text-xs font-semibold transition ${
                          op.IsActive === 1
                            ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'
                            : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                        }`}
                      >
                        {op.IsActive === 1 ? 'Active' : 'Inactive'}
                      </button>
                    </td>
                    <td className="py-3.5 px-4 text-slate-500 text-xs whitespace-nowrap">
                      {op.Created}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setViewingOperation(op)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 text-xs font-medium transition"
                        >
                          View
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(op)}
                          className="px-2.5 py-1.5 rounded-lg border border-blue-200 text-blue-700 bg-blue-50/50 hover:bg-blue-100 text-xs font-medium transition"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => openDeleteModal(op)}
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

      {/* Add / Edit Operation Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-lg w-full overflow-hidden border border-slate-200">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">
                {editingOperation ? 'Edit Operation' : 'Add Operation'}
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

            <form onSubmit={handleSaveOperation} className="p-6 space-y-4">
              {formError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-700">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Operation Key <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={form.OperationKey}
                    onChange={(e) => setForm((f) => ({ ...f, OperationKey: e.target.value }))}
                    placeholder="e.g. SelectPage, Insert"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                  />
                  <span className="text-[11px] text-slate-400">PascalCase code identifier</span>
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
                    placeholder="e.g. View Page, Create"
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

      {/* View Operation Details Modal */}
      {viewingOperation && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full overflow-hidden border border-slate-200">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">Operation Details</h3>
              <button
                type="button"
                onClick={() => setViewingOperation(null)}
                className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-bold flex items-center justify-center"
              >
                ✕
              </button>
            </div>
            <div className="p-6 space-y-3 text-sm">
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Operation ID</span>
                <span className="font-semibold text-slate-900">#{viewingOperation.OperationID}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Operation Key</span>
                <span className="font-mono font-bold text-slate-900">{viewingOperation.OperationKey}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Display Label</span>
                <span className="font-semibold text-slate-900">{viewingOperation.Label}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Sort Order</span>
                <span className="font-semibold text-slate-900">{viewingOperation.SortOrder}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Page Uses</span>
                <span className="font-semibold text-indigo-700">
                  {getPageUses(viewingOperation)} page(s) mapped
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Status</span>
                <span
                  className={`font-semibold ${
                    viewingOperation.IsActive === 1 ? 'text-emerald-700' : 'text-slate-500'
                  }`}
                >
                  {viewingOperation.IsActive === 1 ? 'Active' : 'Inactive'}
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100 text-xs">
                <span className="text-slate-500">Created</span>
                <span className="text-slate-700">
                  {viewingOperation.Created}
                  {viewingOperation.CreatedByUsername ? ` (${viewingOperation.CreatedByUsername})` : ''}
                </span>
              </div>
              <div className="flex justify-between py-1.5 text-xs">
                <span className="text-slate-500">Modified</span>
                <span className="text-slate-700">
                  {viewingOperation.Modified
                    ? `${viewingOperation.Modified}${
                        viewingOperation.ModifiedByUsername ? ` (${viewingOperation.ModifiedByUsername})` : ''
                      }`
                    : 'Never modified (NULL)'}
                </span>
              </div>
            </div>
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setViewingOperation(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-sm font-medium text-slate-700"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete / Deactivate Confirmation Modal */}
      {deletingOperation && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full overflow-hidden border border-slate-200">
            <div className="px-6 py-4 border-b border-slate-200">
              <h3 className="text-lg font-bold text-slate-900">Delete Operation</h3>
            </div>
            <div className="p-6 space-y-3 text-sm text-slate-700">
              <p>
                Are you sure you want to delete operation{' '}
                <strong className="text-slate-900">"{deletingOperation.Label}"</strong> ({deletingOperation.OperationKey})?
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
                onClick={() => setDeletingOperation(null)}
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
