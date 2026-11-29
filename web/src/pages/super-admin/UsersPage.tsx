import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import axios from 'axios'
import { api, getApiErrorMessage } from '@/lib/api'

export type UserRow = {
  UserID: number
  ClientID: number | null
  ClientSlug?: string | null
  ClientName?: string | null
  Username: string
  Email: string | null
  FullName: string
  PreferredLanguageCode: string
  TokenVersion: number
  FailedLoginAttempts: number
  LockedUntil: string | null
  IsActive: 0 | 1
  Roles?: string[] | string | null
  RoleNames?: string | null
  Created: string
  CreatedByUserID: number | null
  Modified: string | null
  ModifiedByUserID: number | null
  CreatedByUsername?: string | null
  ModifiedByUsername?: string | null
}

type RoleComboItem = {
  RoleID: number
  RoleName: string
}

type ClientComboItem = {
  ClientID: number
  Slug: string
  BusinessName: string
}

type UserFormState = {
  Username: string
  FullName: string
  Email: string
  PreferredLanguageCode: string
  ClientID: string // '' for null, or numeric ClientID string
  Password: string
  IsActive: boolean
  RoleIDs: number[]
}

const EMPTY_FORM: UserFormState = {
  Username: '',
  FullName: '',
  Email: '',
  PreferredLanguageCode: 'en',
  ClientID: '',
  Password: '',
  IsActive: true,
  RoleIDs: [],
}

export default function UsersPage() {
  const [users, setUsers] = useState<UserRow[]>([])
  const [rolesCombo, setRolesCombo] = useState<RoleComboItem[]>([])
  const [clientsCombo, setClientsCombo] = useState<ClientComboItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  // Search & filter state
  const [clientFilter, setClientFilter] = useState<string>('all')
  const [searchInput, setSearchInput] = useState('')
  const [statusInput, setStatusInput] = useState<'all' | '1' | '0'>('all')
  const [appliedClient, setAppliedClient] = useState<string>('all')
  const [appliedSearch, setAppliedSearch] = useState('')
  const [appliedStatus, setAppliedStatus] = useState<'all' | '1' | '0'>('all')
  const [filterOpen, setFilterOpen] = useState(true)

  // Add / Edit modal
  const [formOpen, setFormOpen] = useState(false)
  const [editingUser, setEditingUser] = useState<UserRow | null>(null)
  const [form, setForm] = useState<UserFormState>(EMPTY_FORM)
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  // View modal
  const [viewingUser, setViewingUser] = useState<UserRow | null>(null)

  // Reset Recovery modal
  const [recoveryModalData, setRecoveryModalData] = useState<{ username: string; code: string } | null>(null)
  const [resettingRecovery, setResettingRecovery] = useState(false)

  // Delete modal
  const [deletingUser, setDeletingUser] = useState<UserRow | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deleteCanDeactivate, setDeleteCanDeactivate] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text })
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev))
    }, 3500)
  }

  // Fetch roles for assignment
  const fetchRolesCombo = useCallback(async () => {
    try {
      const res = await api.get<{ data?: RoleComboItem[] } | RoleComboItem[]>('/super-admin/roles/combo')
      const data = Array.isArray(res.data) ? res.data : (res.data?.data ?? [])
      setRolesCombo(data)
    } catch {
      try {
        const res = await api.get<{ data?: RoleComboItem[] } | RoleComboItem[]>('/super-admin/roles?isActive=1')
        const data = Array.isArray(res.data) ? res.data : (res.data?.data ?? [])
        setRolesCombo(data)
      } catch {
        // ignore
      }
    }
  }, [])

  const fetchUsers = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const params: Record<string, string | undefined> = {
        search: appliedSearch || undefined,
        isActive: appliedStatus,
      }
      if (appliedClient === 'platform') {
        params.clientId = 'null'
      } else if (appliedClient !== 'all') {
        params.clientId = appliedClient
      }

      const res = await api.get<{ data?: UserRow[] } | UserRow[]>('/super-admin/users', { params })
      const data = Array.isArray(res.data) ? res.data : (res.data?.data ?? [])
      setUsers(data)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load staff & users'))
    } finally {
      setLoading(false)
    }
  }, [appliedClient, appliedSearch, appliedStatus])

  const fetchClientsCombo = useCallback(async () => {
    try {
      const res = await api.get<{ data?: ClientComboItem[] }>('/super-admin/clients/combo')
      setClientsCombo(res.data?.data ?? [])
    } catch {
      // ignore
    }
  }, [])

  useEffect(() => {
    fetchRolesCombo()
    fetchClientsCombo()
  }, [fetchRolesCombo, fetchClientsCombo])

  useEffect(() => {
    fetchUsers()
  }, [fetchUsers])

  const handleFilterSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setAppliedClient(clientFilter)
    setAppliedSearch(searchInput.trim())
    setAppliedStatus(statusInput)
  }

  const handleClearFilters = () => {
    setClientFilter('all')
    setSearchInput('')
    setStatusInput('all')
    setAppliedClient('all')
    setAppliedSearch('')
    setAppliedStatus('all')
  }

  const openAddModal = () => {
    setEditingUser(null)
    setForm(EMPTY_FORM)
    setFormError(null)
    setFormOpen(true)
  }

  const openEditModal = async (u: UserRow) => {
    setFormError(null)
    setEditingUser(u)
    setForm({
      Username: u.Username,
      FullName: u.FullName,
      Email: u.Email ?? '',
      PreferredLanguageCode: u.PreferredLanguageCode || 'en',
      ClientID: u.ClientID ? String(u.ClientID) : '',
      Password: '',
      IsActive: u.IsActive === 1,
      RoleIDs: [],
    })
    setFormOpen(true)

    // Load roles assigned to this user
    try {
      const res = await api.get<any>(`/super-admin/users/roles/${u.UserID}`)
      const resData = res.data?.data ?? res.data
      let assignedRoleIds: number[] = []
      if (Array.isArray(resData)) {
        assignedRoleIds = resData.map((item: any) =>
          typeof item === 'number' ? item : item.RoleID
        )
      } else if (resData && Array.isArray(resData.roleIds)) {
        assignedRoleIds = resData.roleIds
      }
      setForm((prev) => ({ ...prev, RoleIDs: assignedRoleIds }))
    } catch {
      // fallback if user roles endpoint fails
    }
  }

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault()
    const trimmedUsername = form.Username.trim().toLowerCase()
    const trimmedFullName = form.FullName.trim()

    if (trimmedUsername.length < 3) {
      setFormError('Username must be at least 3 characters.')
      return
    }
    if (trimmedFullName.length < 2) {
      setFormError('Full Name must be at least 2 characters.')
      return
    }
    if (!editingUser && !form.Password) {
      setFormError('Password is required for new accounts.')
      return
    }

    setSaving(true)
    setFormError(null)
    try {
      const payload: Record<string, any> = {
        Username: trimmedUsername,
        FullName: trimmedFullName,
        Email: form.Email.trim() || null,
        PreferredLanguageCode: form.PreferredLanguageCode,
        ClientID: form.ClientID ? Number(form.ClientID) : null,
        IsActive: form.IsActive ? 1 : 0,
        roleIds: form.RoleIDs,
      }
      if (form.Password) {
        payload.Password = form.Password
      }

      let userId = editingUser?.UserID

      if (editingUser) {
        await api.put(`/super-admin/users/${editingUser.UserID}`, payload)
        // Also update role mappings if needed
        try {
          await api.post(`/super-admin/users/roles/${editingUser.UserID}`, { roleIds: form.RoleIDs })
        } catch {
          // ignore if bundled
        }
        showToast('success', `User "${trimmedUsername}" updated successfully`)
      } else {
        const createRes = await api.post<any>('/super-admin/users', payload)
        const createData = createRes.data?.data ?? createRes.data
        userId = createData?.UserID
        if (userId && form.RoleIDs.length > 0) {
          try {
            await api.post(`/super-admin/users/roles/${userId}`, { roleIds: form.RoleIDs })
          } catch {
            // ignore
          }
        }
        showToast('success', `User "${trimmedUsername}" created successfully`)
      }

      setFormOpen(false)
      await fetchUsers()
    } catch (err) {
      setFormError(getApiErrorMessage(err, 'Failed to save user'))
    } finally {
      setSaving(false)
    }
  }

  const handleToggleStatus = async (u: UserRow) => {
    const nextStatus = u.IsActive === 1 ? 0 : 1
    try {
      await api.patch(`/super-admin/users/${u.UserID}/status`, { IsActive: nextStatus })
      showToast(
        'success',
        `User "${u.Username}" ${nextStatus === 1 ? 'activated' : 'deactivated (session tokens invalidated)'}`
      )
      await fetchUsers()
    } catch (err) {
      showToast('error', getApiErrorMessage(err, 'Could not change user status'))
    }
  }

  const handleResetRecovery = async (u: UserRow) => {
    setResettingRecovery(true)
    try {
      const res = await api.post<any>(`/super-admin/users/${u.UserID}/reset-recovery`)
      const resData = res.data?.data ?? res.data
      const plainCode = resData?.plainCode || resData?.recoveryCode || resData?.code || 'REC-RECOVERY-KEY'
      setRecoveryModalData({ username: u.Username, code: plainCode })
    } catch (err) {
      showToast('error', getApiErrorMessage(err, 'Failed to reset recovery code'))
    } finally {
      setResettingRecovery(false)
    }
  }

  const openDeleteModal = (u: UserRow) => {
    setDeletingUser(u)
    setDeleteError(null)
    setDeleteCanDeactivate(false)
  }

  const handleConfirmDelete = async () => {
    if (!deletingUser) return
    setDeleting(true)
    setDeleteError(null)
    setDeleteCanDeactivate(false)
    try {
      await api.delete(`/super-admin/users/${deletingUser.UserID}`)
      showToast('success', `User "${deletingUser.Username}" deleted`)
      setDeletingUser(null)
      await fetchUsers()
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.status === 409) {
        setDeleteCanDeactivate(true)
        setDeleteError(`Cannot delete user account because it has active history or records. You can deactivate it instead.`)
      } else {
        setDeleteError(getApiErrorMessage(err, 'Failed to delete user'))
      }
    } finally {
      setDeleting(false)
    }
  }

  const handleDeactivateInstead = async () => {
    if (!deletingUser) return
    setDeleting(true)
    try {
      await api.patch(`/super-admin/users/${deletingUser.UserID}/status`, { IsActive: 0 })
      showToast('success', `User "${deletingUser.Username}" deactivated`)
      setDeletingUser(null)
      await fetchUsers()
    } catch (err) {
      setDeleteError(getApiErrorMessage(err, 'Failed to deactivate user'))
    } finally {
      setDeleting(false)
    }
  }

  const getClientDisplay = (u: UserRow) => {
    if (!u.ClientID) return 'Platform SuperAdmin'
    if (u.ClientName) return u.ClientName
    const match = clientsCombo.find((c) => c.ClientID === u.ClientID)
    if (match) return `${match.BusinessName} (${match.Slug})`
    if (u.ClientSlug) return u.ClientSlug
    return `Client #${u.ClientID}`
  }

  const getRolesDisplay = (u: UserRow) => {
    if (u.RoleNames) return u.RoleNames
    if (Array.isArray(u.Roles)) return u.Roles.join(', ')
    if (typeof u.Roles === 'string') return u.Roles
    return '—'
  }

  const handleRoleCheckbox = (roleId: number) => {
    setForm((f) => {
      const exists = f.RoleIDs.includes(roleId)
      const next = exists ? f.RoleIDs.filter((id) => id !== roleId) : [...f.RoleIDs, roleId]
      return { ...f, RoleIDs: next }
    })
  }

  const handleExportCsv = () => {
    const headers = ['UserID', 'Username', 'FullName', 'Email', 'Roles', 'Client', 'Language', 'Status', 'LastModified', 'Created']
    const escape = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`
    const rows = users.map((u) =>
      [
        u.UserID,
        u.Username,
        u.FullName,
        u.Email ?? '',
        getRolesDisplay(u),
        getClientDisplay(u),
        u.PreferredLanguageCode,
        u.IsActive === 1 ? 'Active' : 'Inactive',
        u.Modified ?? 'Never',
        u.Created,
      ]
        .map(escape)
        .join(',')
    )
    const csv = [headers.join(','), ...rows].join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `sec_users_${new Date().toISOString().slice(0, 10)}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  const isSuperAdminAccount = (u: UserRow) => u.UserID === 1 || u.Username.toLowerCase() === 'superadmin'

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
        <h1 className="text-2xl font-bold text-slate-900">Staff &amp; Users</h1>
        <div className="text-xs sm:text-sm text-slate-500 flex items-center gap-2">
          <Link to="/" className="text-rose-600 hover:underline font-medium">
            Home
          </Link>
          <span>•</span>
          <span>Security</span>
          <span>•</span>
          <span className="text-slate-700 font-medium">Users</span>
        </div>
      </div>

      {/* Search / Filter Card */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <button
          type="button"
          onClick={() => setFilterOpen((v) => !v)}
          className="w-full px-5 py-3.5 flex items-center justify-between text-left border-b border-slate-100 hover:bg-slate-50/70 transition"
        >
          <span className="text-sm font-semibold text-rose-600">Search Users</span>
          <span className="text-xs text-slate-400">{filterOpen ? '▲' : '▼'}</span>
        </button>

        {filterOpen && (
          <form onSubmit={handleFilterSubmit} className="p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  Tenant / Client
                </label>
                <select
                  value={clientFilter}
                  onChange={(e) => setClientFilter(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                >
                  <option value="all">All Clients</option>
                  <option value="platform">Platform SuperAdmin (NULL)</option>
                  {clientsCombo.map((cl) => (
                    <option key={cl.ClientID} value={String(cl.ClientID)}>
                      {cl.BusinessName} ({cl.Slug})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  Username / Full Name / Email
                </label>
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search user..."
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
            <h2 className="text-base font-bold text-slate-900">SEC_User Records</h2>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700">
              {users.length}
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={users.length === 0}
              className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 text-xs sm:text-sm font-medium transition"
            >
              Export CSV
            </button>
            <button
              type="button"
              onClick={openAddModal}
              className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-semibold shadow-sm transition"
            >
              + Add User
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
                <th className="py-3 px-4">Username</th>
                <th className="py-3 px-4">Full Name</th>
                <th className="py-3 px-4">Email</th>
                <th className="py-3 px-4">Roles</th>
                <th className="py-3 px-4">Client</th>
                <th className="py-3 px-4 text-center">Lang</th>
                <th className="py-3 px-4 text-center">Status</th>
                <th className="py-3 px-4">Last Modified</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={10} className="py-10 text-center text-slate-400">
                    Loading users...
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-10 text-center text-slate-400">
                    No users found matching your filter.
                  </td>
                </tr>
              ) : (
                users.map((u, idx) => (
                  <tr key={u.UserID} className="hover:bg-slate-50/80 transition">
                    <td className="py-3.5 px-4 text-slate-500 font-medium">{idx + 1}</td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-slate-900 font-mono text-xs">
                          {u.Username}
                        </span>
                        {isSuperAdminAccount(u) && (
                          <span className="px-1.5 py-0.2 rounded text-[10px] font-bold uppercase bg-amber-100 text-amber-800">
                            SuperAdmin
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-medium text-slate-900">{u.FullName}</td>
                    <td className="py-3.5 px-4 text-xs text-slate-600">
                      {u.Email || <span className="text-slate-400 italic">—</span>}
                    </td>
                    <td className="py-3.5 px-4 text-xs">
                      <span className="inline-flex items-center px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-medium">
                        {getRolesDisplay(u)}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 max-w-[140px] truncate">
                      {getClientDisplay(u)}
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="px-1.5 py-0.5 rounded text-[11px] font-bold uppercase bg-slate-100 text-slate-700 font-mono">
                        {u.PreferredLanguageCode}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(u)}
                        disabled={isSuperAdminAccount(u)}
                        title={
                          isSuperAdminAccount(u)
                            ? 'Primary SuperAdmin cannot be deactivated'
                            : 'Click to toggle Active / Inactive'
                        }
                        className={`px-2.5 py-1 rounded-full text-xs font-semibold transition ${
                          u.IsActive === 1
                            ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'
                            : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                        } disabled:cursor-not-allowed disabled:opacity-80`}
                      >
                        {u.IsActive === 1 ? 'Active' : 'Inactive'}
                      </button>
                    </td>
                    <td className="py-3.5 px-4 text-slate-500 text-xs whitespace-nowrap">
                      {u.Modified || u.Created}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleResetRecovery(u)}
                          disabled={resettingRecovery}
                          title="Generate new offline recovery code"
                          className="px-2 py-1.5 rounded-lg border border-amber-300 text-amber-800 bg-amber-50 hover:bg-amber-100 text-xs font-medium transition"
                        >
                          Reset Recovery
                        </button>
                        <button
                          type="button"
                          onClick={() => setViewingUser(u)}
                          className="px-2 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 text-xs font-medium transition"
                        >
                          View
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(u)}
                          className="px-2 py-1.5 rounded-lg border border-blue-200 text-blue-700 bg-blue-50/50 hover:bg-blue-100 text-xs font-medium transition"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => openDeleteModal(u)}
                          disabled={isSuperAdminAccount(u)}
                          className="px-2 py-1.5 rounded-lg border border-rose-200 text-rose-700 bg-rose-50/50 hover:bg-rose-100 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-medium transition"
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

      {/* Add / Edit User Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-lg w-full overflow-hidden border border-slate-200 max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
              <h3 className="text-lg font-bold text-slate-900">
                {editingUser ? 'Edit User' : 'Add User'}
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

            <form onSubmit={handleSaveUser} className="p-6 space-y-4 overflow-y-auto flex-1">
              {formError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-700">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Username <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={form.Username}
                    onChange={(e) => setForm((f) => ({ ...f, Username: e.target.value }))}
                    disabled={Boolean(editingUser && isSuperAdminAccount(editingUser))}
                    placeholder="e.g. twister_owner"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 disabled:bg-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Full Name <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={form.FullName}
                    onChange={(e) => setForm((f) => ({ ...f, FullName: e.target.value }))}
                    placeholder="e.g. Rameshbhai Patel"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Email Address
                  </label>
                  <input
                    type="email"
                    value={form.Email}
                    onChange={(e) => setForm((f) => ({ ...f, Email: e.target.value }))}
                    placeholder="e.g. owner@twisterpotato.local"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Preferred Language <span className="text-rose-600">*</span>
                  </label>
                  <select
                    value={form.PreferredLanguageCode}
                    onChange={(e) => setForm((f) => ({ ...f, PreferredLanguageCode: e.target.value }))}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                  >
                    <option value="en">English (en)</option>
                    <option value="gu">Gujarati (ગુજરાતી)</option>
                    <option value="hi">Hindi (हिन्दी)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Client Tenant
                  </label>
                  <select
                    value={form.ClientID}
                    onChange={(e) => setForm((f) => ({ ...f, ClientID: e.target.value }))}
                    disabled={Boolean(editingUser && isSuperAdminAccount(editingUser))}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 disabled:bg-slate-100"
                  >
                    <option value="">Platform (SuperAdmin / NULL)</option>
                    {clientsCombo.map((cl) => (
                      <option key={cl.ClientID} value={String(cl.ClientID)}>
                        {cl.BusinessName} ({cl.Slug})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {editingUser ? 'New Password (Optional)' : 'Password *'}
                  </label>
                  <input
                    type="password"
                    value={form.Password}
                    onChange={(e) => setForm((f) => ({ ...f, Password: e.target.value }))}
                    placeholder={editingUser ? 'Leave blank to keep current' : 'Min 6 characters'}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                  />
                </div>
              </div>

              {/* Roles Multi-select Checkboxes */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-2">
                  Assigned Security Roles
                </label>
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {rolesCombo.map((role) => {
                    const isChecked = form.RoleIDs.includes(role.RoleID)
                    return (
                      <label
                        key={role.RoleID}
                        className="inline-flex items-center gap-2 cursor-pointer select-none text-xs font-medium text-slate-700"
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => handleRoleCheckbox(role.RoleID)}
                          className="w-4 h-4 rounded accent-rose-600"
                        />
                        <span>{role.RoleName}</span>
                      </label>
                    )
                  })}
                </div>
              </div>

              <div className="pt-1">
                <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={form.IsActive}
                    onChange={(e) => setForm((f) => ({ ...f, IsActive: e.target.checked }))}
                    disabled={Boolean(editingUser && isSuperAdminAccount(editingUser))}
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
                  {saving ? 'Saving...' : 'Save User'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Recovery Code Display Modal */}
      {recoveryModalData && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full overflow-hidden border border-slate-200">
            <div className="px-6 py-4 border-b border-slate-200 bg-amber-50/50 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Recovery Code Generated
              </h3>
              <button
                type="button"
                onClick={() => setRecoveryModalData(null)}
                className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-bold flex items-center justify-center"
              >
                ✕
              </button>
            </div>
            <div className="p-6 space-y-4 text-sm text-slate-700">
              <p className="text-xs text-slate-600 leading-relaxed">
                Save this recovery code now for user{' '}
                <strong className="text-slate-900">"{recoveryModalData.username}"</strong>. It
                will not be displayed again:
              </p>
              <div className="p-4 rounded-xl bg-slate-900 text-amber-400 font-mono text-center text-lg font-bold tracking-wider select-all border border-slate-800">
                {recoveryModalData.code}
              </div>
              <p className="text-[11px] text-slate-500 italic text-center">
                This code can be used for offline password recovery without SMS/Email OTP.
              </p>
            </div>
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(recoveryModalData.code)
                  showToast('success', 'Recovery code copied to clipboard!')
                }}
                className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold transition"
              >
                Copy Code
              </button>
              <button
                type="button"
                onClick={() => setRecoveryModalData(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-sm font-medium text-slate-700"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* View User Details Modal */}
      {viewingUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full overflow-hidden border border-slate-200">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">User Details</h3>
              <button
                type="button"
                onClick={() => setViewingUser(null)}
                className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-bold flex items-center justify-center"
              >
                ✕
              </button>
            </div>
            <div className="p-6 space-y-3 text-sm">
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">User ID</span>
                <span className="font-semibold text-slate-900">#{viewingUser.UserID}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Username</span>
                <span className="font-mono font-bold text-slate-900">{viewingUser.Username}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Full Name</span>
                <span className="font-semibold text-slate-900">{viewingUser.FullName}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Email Address</span>
                <span className="text-slate-800">{viewingUser.Email || '—'}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Tenant / Client</span>
                <span className="text-slate-800 font-medium">{getClientDisplay(viewingUser)}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Language</span>
                <span className="font-mono uppercase font-bold text-slate-700">
                  {viewingUser.PreferredLanguageCode}
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Token Version / Logins</span>
                <span className="text-slate-800 font-mono text-xs">
                  v{viewingUser.TokenVersion} • Failed: {viewingUser.FailedLoginAttempts}
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Locked Until</span>
                <span className="text-slate-800 text-xs">
                  {viewingUser.LockedUntil || 'Not locked'}
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Status</span>
                <span
                  className={`font-semibold ${
                    viewingUser.IsActive === 1 ? 'text-emerald-700' : 'text-slate-500'
                  }`}
                >
                  {viewingUser.IsActive === 1 ? 'Active' : 'Inactive'}
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100 text-xs">
                <span className="text-slate-500">Created</span>
                <span className="text-slate-700">
                  {viewingUser.Created}
                  {viewingUser.CreatedByUsername ? ` (${viewingUser.CreatedByUsername})` : ''}
                </span>
              </div>
              <div className="flex justify-between py-1.5 text-xs">
                <span className="text-slate-500">Modified</span>
                <span className="text-slate-700">
                  {viewingUser.Modified
                    ? `${viewingUser.Modified}${
                        viewingUser.ModifiedByUsername ? ` (${viewingUser.ModifiedByUsername})` : ''
                      }`
                    : 'Never modified (NULL)'}
                </span>
              </div>
            </div>
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setViewingUser(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-sm font-medium text-slate-700"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete / Deactivate Confirmation Modal */}
      {deletingUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full overflow-hidden border border-slate-200">
            <div className="px-6 py-4 border-b border-slate-200">
              <h3 className="text-lg font-bold text-slate-900">Delete User Account</h3>
            </div>
            <div className="p-6 space-y-3 text-sm text-slate-700">
              <p>
                Are you sure you want to delete user{' '}
                <strong className="text-slate-900">"{deletingUser.Username}"</strong> ({deletingUser.FullName})?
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
                onClick={() => setDeletingUser(null)}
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
