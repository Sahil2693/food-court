import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import axios from 'axios'
import { api, getApiErrorMessage } from '@/lib/api'

type RoleRow = {
  RoleID: number
  RoleName: string
  Description: string | null
  IsActive: 0 | 1
  Created: string
  CreatedByUserID: number | null
  Modified: string | null
  ModifiedByUserID: number | null
  CreatedByUsername?: string | null
  ModifiedByUsername?: string | null
  UserCount: number
  PageCount: number
}

type RoleFormState = {
  RoleName: string
  Description: string
  IsActive: boolean
}

const EMPTY_FORM: RoleFormState = {
  RoleName: '',
  Description: '',
  IsActive: true,
}

export default function RolesPage() {
  const [roles, setRoles] = useState<RoleRow[]>([])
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
  const [editingRole, setEditingRole] = useState<RoleRow | null>(null)
  const [form, setForm] = useState<RoleFormState>(EMPTY_FORM)
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  // View modal
  const [viewingRole, setViewingRole] = useState<RoleRow | null>(null)

  // Delete modal
  const [deletingRole, setDeletingRole] = useState<RoleRow | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deleteCanDeactivate, setDeleteCanDeactivate] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text })
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev))
    }, 3500)
  }

  const fetchRoles = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await api.get<{ data: RoleRow[] }>('/super-admin/roles', {
        params: {
          search: appliedSearch || undefined,
          isActive: appliedStatus,
        },
      })
      setRoles(res.data.data)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load roles'))
    } finally {
      setLoading(false)
    }
  }, [appliedSearch, appliedStatus])

  useEffect(() => {
    fetchRoles()
  }, [fetchRoles])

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
    setEditingRole(null)
    setForm(EMPTY_FORM)
    setFormError(null)
    setFormOpen(true)
  }

  const openEditModal = async (role: RoleRow) => {
    setFormError(null)
    setEditingRole(role)
    setForm({
      RoleName: role.RoleName,
      Description: role.Description ?? '',
      IsActive: role.IsActive === 1,
    })
    setFormOpen(true)

    try {
      const res = await api.get<{ data: RoleRow }>(`/super-admin/roles/${role.RoleID}`)
      const fresh = res.data.data
      setEditingRole(fresh)
      setForm({
        RoleName: fresh.RoleName,
        Description: fresh.Description ?? '',
        IsActive: fresh.IsActive === 1,
      })
    } catch {
      // Keep row snapshot if PK refresh fails
    }
  }

  const handleSaveRole = async (e: React.FormEvent) => {
    e.preventDefault()
    const trimmedName = form.RoleName.trim()
    if (trimmedName.length < 2) {
      setFormError('Role Name must be at least 2 characters.')
      return
    }

    setSaving(true)
    setFormError(null)
    try {
      const payload = {
        RoleName: trimmedName,
        Description: form.Description.trim() || null,
        IsActive: form.IsActive ? 1 : 0,
      }

      if (editingRole) {
        await api.put(`/super-admin/roles/${editingRole.RoleID}`, payload)
        showToast('success', `Role "${trimmedName}" updated successfully`)
      } else {
        await api.post('/super-admin/roles', payload)
        showToast('success', `Role "${trimmedName}" created successfully`)
      }

      setFormOpen(false)
      await fetchRoles()
    } catch (err) {
      setFormError(getApiErrorMessage(err, 'Failed to save role'))
    } finally {
      setSaving(false)
    }
  }

  const handleToggleStatus = async (role: RoleRow) => {
    const nextStatus = role.IsActive === 1 ? 0 : 1
    try {
      await api.patch(`/super-admin/roles/${role.RoleID}/status`, { IsActive: nextStatus })
      showToast(
        'success',
        `Role "${role.RoleName}" ${nextStatus === 1 ? 'activated' : 'deactivated'}`
      )
      await fetchRoles()
    } catch (err) {
      showToast('error', getApiErrorMessage(err, 'Could not change role status'))
    }
  }

  const openDeleteModal = (role: RoleRow) => {
    setDeletingRole(role)
    setDeleteError(null)
    setDeleteCanDeactivate(false)
  }

  const handleConfirmDelete = async () => {
    if (!deletingRole) return
    setDeleting(true)
    setDeleteError(null)
    setDeleteCanDeactivate(false)
    try {
      await api.delete(`/super-admin/roles/${deletingRole.RoleID}`)
      showToast('success', `Role "${deletingRole.RoleName}" deleted`)
      setDeletingRole(null)
      await fetchRoles()
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.status === 409) {
        const data = err.response.data as { error?: string; canDeactivate?: boolean }
        setDeleteCanDeactivate(Boolean(data?.canDeactivate))
      }
      setDeleteError(getApiErrorMessage(err, 'Failed to delete role'))
    } finally {
      setDeleting(false)
    }
  }

  const handleDeactivateInstead = async () => {
    if (!deletingRole) return
    setDeleting(true)
    try {
      await api.patch(`/super-admin/roles/${deletingRole.RoleID}/status`, { IsActive: 0 })
      showToast('success', `Role "${deletingRole.RoleName}" deactivated`)
      setDeletingRole(null)
      await fetchRoles()
    } catch (err) {
      setDeleteError(getApiErrorMessage(err, 'Failed to deactivate role'))
    } finally {
      setDeleting(false)
    }
  }

  const handleExportCsv = () => {
    const headers = ['RoleID', 'RoleName', 'Description', 'Status', 'Users', 'Pages', 'Created']
    const escape = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`
    const rows = roles.map((r) =>
      [
        r.RoleID,
        r.RoleName,
        r.Description ?? '',
        r.IsActive === 1 ? 'Active' : 'Inactive',
        r.UserCount,
        r.PageCount,
        r.Created,
      ]
        .map(escape)
        .join(',')
    )
    const csv = [headers.join(','), ...rows].join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `sec_roles_${new Date().toISOString().slice(0, 10)}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  const isCoreSuperAdmin = (role: RoleRow) => role.RoleName.toLowerCase() === 'superadmin'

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
        <h1 className="text-2xl font-bold text-slate-900">Role List</h1>
        <div className="text-xs sm:text-sm text-slate-500 flex items-center gap-2">
          <Link to="/" className="text-rose-600 hover:underline font-medium">
            Home
          </Link>
          <span>•</span>
          <span>Security</span>
          <span>•</span>
          <span className="text-slate-700 font-medium">Role List</span>
        </div>
      </div>

      {/* Search / Filter Card */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <button
          type="button"
          onClick={() => setFilterOpen((v) => !v)}
          className="w-full px-5 py-3.5 flex items-center justify-between text-left border-b border-slate-100 hover:bg-slate-50/70 transition"
        >
          <span className="text-sm font-semibold text-rose-600">Search Role</span>
          <span className="text-xs text-slate-400">{filterOpen ? '▲' : '▼'}</span>
        </button>

        {filterOpen && (
          <form onSubmit={handleFilterSubmit} className="p-5 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  Role Name / Description
                </label>
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search role name..."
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
            <h2 className="text-base font-bold text-slate-900">SEC_Role Records</h2>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700">
              {roles.length}
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={roles.length === 0}
              className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 text-xs sm:text-sm font-medium transition"
            >
              Export CSV
            </button>
            <button
              type="button"
              onClick={openAddModal}
              className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-semibold shadow-sm transition"
            >
              + Add Role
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
                <th className="py-3 px-4">Role Name</th>
                <th className="py-3 px-4">Description</th>
                <th className="py-3 px-4 text-center">Users</th>
                <th className="py-3 px-4 text-center">Pages</th>
                <th className="py-3 px-4 text-center">Status</th>
                <th className="py-3 px-4">Created</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    Loading roles...
                  </td>
                </tr>
              ) : roles.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    No roles found matching your filter.
                  </td>
                </tr>
              ) : (
                roles.map((role, idx) => (
                  <tr key={role.RoleID} className="hover:bg-slate-50/80 transition">
                    <td className="py-3.5 px-4 text-slate-500 font-medium">{idx + 1}</td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900">{role.RoleName}</span>
                        {isCoreSuperAdmin(role) && (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-amber-100 text-amber-800">
                            System
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-slate-600 max-w-xs truncate">
                      {role.Description || <span className="text-slate-400 italic">—</span>}
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="inline-flex items-center justify-center min-w-[28px] px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold text-xs">
                        {role.UserCount}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="inline-flex items-center justify-center min-w-[28px] px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 font-semibold text-xs">
                        {role.PageCount}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(role)}
                        disabled={isCoreSuperAdmin(role)}
                        title={
                          isCoreSuperAdmin(role)
                            ? 'SuperAdmin cannot be deactivated'
                            : 'Click to toggle Active / Inactive'
                        }
                        className={`px-2.5 py-1 rounded-full text-xs font-semibold transition ${
                          role.IsActive === 1
                            ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'
                            : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                        } disabled:cursor-not-allowed disabled:opacity-80`}
                      >
                        {role.IsActive === 1 ? 'Active' : 'Inactive'}
                      </button>
                    </td>
                    <td className="py-3.5 px-4 text-slate-500 text-xs whitespace-nowrap">
                      {role.Created}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setViewingRole(role)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 text-xs font-medium transition"
                        >
                          View
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(role)}
                          className="px-2.5 py-1.5 rounded-lg border border-blue-200 text-blue-700 bg-blue-50/50 hover:bg-blue-100 text-xs font-medium transition"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => openDeleteModal(role)}
                          disabled={isCoreSuperAdmin(role)}
                          className="px-2.5 py-1.5 rounded-lg border border-rose-200 text-rose-700 bg-rose-50/50 hover:bg-rose-100 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-medium transition"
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

      {/* Add / Edit Role Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-lg w-full overflow-hidden border border-slate-200">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">
                {editingRole ? 'Edit Role' : 'Add Role'}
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

            <form onSubmit={handleSaveRole} className="p-6 space-y-4">
              {formError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-700">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Role Name <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={form.RoleName}
                    onChange={(e) => setForm((f) => ({ ...f, RoleName: e.target.value }))}
                    disabled={Boolean(editingRole && isCoreSuperAdmin(editingRole))}
                    placeholder="Enter Role Name*"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 disabled:bg-slate-100"
                  />
                </div>

                <div className="pt-5">
                  <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={form.IsActive}
                      onChange={(e) => setForm((f) => ({ ...f, IsActive: e.target.checked }))}
                      disabled={Boolean(editingRole && isCoreSuperAdmin(editingRole))}
                      className="w-4 h-4 rounded accent-rose-600"
                    />
                    <span className="text-sm font-medium text-slate-700">Active?</span>
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Description
                </label>
                <textarea
                  rows={3}
                  value={form.Description}
                  onChange={(e) => setForm((f) => ({ ...f, Description: e.target.value }))}
                  placeholder="Describe what permissions this role should have..."
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                />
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

      {/* View Role Details Modal */}
      {viewingRole && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full overflow-hidden border border-slate-200">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">Role Details</h3>
              <button
                type="button"
                onClick={() => setViewingRole(null)}
                className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-bold flex items-center justify-center"
              >
                ✕
              </button>
            </div>
            <div className="p-6 space-y-3 text-sm">
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Role ID</span>
                <span className="font-semibold text-slate-900">#{viewingRole.RoleID}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Role Name</span>
                <span className="font-semibold text-slate-900">{viewingRole.RoleName}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Status</span>
                <span
                  className={`font-semibold ${
                    viewingRole.IsActive === 1 ? 'text-emerald-700' : 'text-slate-500'
                  }`}
                >
                  {viewingRole.IsActive === 1 ? 'Active' : 'Inactive'}
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Assigned Users / Pages</span>
                <span className="font-semibold text-slate-900">
                  {viewingRole.UserCount} user(s) • {viewingRole.PageCount} page(s)
                </span>
              </div>
              <div className="py-1.5 border-b border-slate-100">
                <div className="text-slate-500 mb-1">Description</div>
                <div className="text-slate-800">{viewingRole.Description || '—'}</div>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100 text-xs">
                <span className="text-slate-500">Created</span>
                <span className="text-slate-700">
                  {viewingRole.Created}
                  {viewingRole.CreatedByUsername ? ` (${viewingRole.CreatedByUsername})` : ''}
                </span>
              </div>
              <div className="flex justify-between py-1.5 text-xs">
                <span className="text-slate-500">Modified</span>
                <span className="text-slate-700">
                  {viewingRole.Modified
                    ? `${viewingRole.Modified}${
                        viewingRole.ModifiedByUsername ? ` (${viewingRole.ModifiedByUsername})` : ''
                      }`
                    : 'Never modified (NULL)'}
                </span>
              </div>
            </div>
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setViewingRole(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-sm font-medium text-slate-700"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete / Deactivate Confirmation Modal */}
      {deletingRole && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full overflow-hidden border border-slate-200">
            <div className="px-6 py-4 border-b border-slate-200">
              <h3 className="text-lg font-bold text-slate-900">Delete Role</h3>
            </div>
            <div className="p-6 space-y-3 text-sm text-slate-700">
              <p>
                Are you sure you want to delete role{' '}
                <strong className="text-slate-900">"{deletingRole.RoleName}"</strong>?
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
                onClick={() => setDeletingRole(null)}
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
