import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import axios from 'axios'
import { api, getApiErrorMessage } from '@/lib/api'
import { useAuthStore } from '@/stores/authStore'

export type MenuRow = {
  MenuID: number
  ModuleID: number | null
  SubModuleID: number | null
  ParentMenuID: number | null
  PageID: number | null
  MenuName: string
  MenuNo: number | null
  DisplayName: string
  IconClassName: string | null
  Sequence: number
  IsActive: 0 | 1
  IsDeveloperMenu: 0 | 1
  IsExternalURL: 0 | 1
  IsForMobileApp: 0 | 1
  Description: string | null
  ModuleName?: string | null
  ModuleLabel?: string | null
  SubModuleName?: string | null
  SubModuleLabel?: string | null
  ParentMenuName?: string | null
  PageName?: string | null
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

type PageComboItem = {
  PageID: number
  PageName: string
  PageNo?: number
}

type MenuFormState = {
  ModuleID: number | ''
  SubModuleID: number | ''
  ParentMenuID: number | ''
  PageID: number | ''
  MenuName: string
  MenuNo: number | ''
  DisplayName: string
  IconClassName: string
  Sequence: number
  IsActive: boolean
  IsDeveloperMenu: boolean
  IsExternalURL: boolean
  IsForMobileApp: boolean
  Description: string
}

const EMPTY_FORM: MenuFormState = {
  ModuleID: '',
  SubModuleID: '',
  ParentMenuID: '',
  PageID: '',
  MenuName: '',
  MenuNo: '',
  DisplayName: '',
  IconClassName: '',
  Sequence: 0,
  IsActive: true,
  IsDeveloperMenu: false,
  IsExternalURL: false,
  IsForMobileApp: false,
  Description: '',
}

export default function MenusPage() {
  const [menus, setMenus] = useState<MenuRow[]>([])
  const [moduleCombo, setModuleCombo] = useState<ModuleComboItem[]>([])
  const [allSubModules, setAllSubModules] = useState<SubModuleComboItem[]>([])
  const [formSubModules, setFormSubModules] = useState<SubModuleComboItem[]>([])
  const [pagesCombo, setPagesCombo] = useState<PageComboItem[]>([])

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  // Filters
  const [selectedModuleFilter, setSelectedModuleFilter] = useState<string>('all')
  const [statusInput, setStatusInput] = useState<'all' | '1' | '0'>('all')
  const [devInput, setDevInput] = useState<'all' | '1' | '0'>('all')

  const [appliedModuleFilter, setAppliedModuleFilter] = useState<string>('all')
  const [appliedStatus, setAppliedStatus] = useState<'all' | '1' | '0'>('all')
  const [appliedDev, setAppliedDev] = useState<'all' | '1' | '0'>('all')
  const [filterOpen, setFilterOpen] = useState(true)

  // Add / Edit modal
  const [formOpen, setFormOpen] = useState(false)
  const [editingMenu, setEditingMenu] = useState<MenuRow | null>(null)
  const [form, setForm] = useState<MenuFormState>(EMPTY_FORM)
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  // View modal
  const [viewingMenu, setViewingMenu] = useState<MenuRow | null>(null)

  // Delete modal
  const [deletingMenu, setDeletingMenu] = useState<MenuRow | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deleteCanDeactivate, setDeleteCanDeactivate] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text })
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev))
    }, 3500)
  }

  // Load reference combos
  const fetchCombos = useCallback(async () => {
    try {
      const [modRes, subRes, pagesRes] = await Promise.all([
        api.get<{ data?: ModuleComboItem[] } | ModuleComboItem[]>('/super-admin/modules/combo').catch(() =>
          api.get<{ data?: ModuleComboItem[] } | ModuleComboItem[]>('/super-admin/modules?isActive=1')
        ),
        api.get<{ data?: SubModuleComboItem[] } | SubModuleComboItem[]>('/super-admin/submodules/combo').catch(() =>
          api.get<{ data?: SubModuleComboItem[] } | SubModuleComboItem[]>('/super-admin/submodules?isActive=1')
        ),
        api.get<{ data?: PageComboItem[] } | PageComboItem[]>('/super-admin/pages/combo').catch(() =>
          api.get<{ data?: PageComboItem[] } | PageComboItem[]>('/super-admin/pages?isActive=1')
        ),
      ])

      setModuleCombo(Array.isArray(modRes.data) ? modRes.data : (modRes.data?.data ?? []))
      setAllSubModules(Array.isArray(subRes.data) ? subRes.data : (subRes.data?.data ?? []))
      setPagesCombo(Array.isArray(pagesRes.data) ? pagesRes.data : (pagesRes.data?.data ?? []))
    } catch {
      // ignore
    }
  }, [])

  const fetchMenus = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await api.get<{ data?: MenuRow[] } | MenuRow[]>('/super-admin/menus', {
        params: {
          moduleId: appliedModuleFilter !== 'all' ? appliedModuleFilter : undefined,
          isActive: appliedStatus,
          isDeveloperMenu: appliedDev !== 'all' ? appliedDev : undefined,
        },
      })
      const data = Array.isArray(res.data) ? res.data : (res.data?.data ?? [])
      setMenus(data)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load menus'))
    } finally {
      setLoading(false)
    }
  }, [appliedModuleFilter, appliedStatus, appliedDev])

  useEffect(() => {
    fetchCombos()
  }, [fetchCombos])

  useEffect(() => {
    fetchMenus()
  }, [fetchMenus])

  // Filter submodules for form when form module changes
  useEffect(() => {
    if (!form.ModuleID) {
      setFormSubModules([])
    } else {
      const modId = Number(form.ModuleID)
      setFormSubModules(allSubModules.filter((s) => s.ModuleID === modId))
    }
  }, [form.ModuleID, allSubModules])

  const handleFilterSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setAppliedModuleFilter(selectedModuleFilter)
    setAppliedStatus(statusInput)
    setAppliedDev(devInput)
  }

  const handleClearFilters = () => {
    setSelectedModuleFilter('all')
    setStatusInput('all')
    setDevInput('all')
    setAppliedModuleFilter('all')
    setAppliedStatus('all')
    setAppliedDev('all')
  }

  const openAddModal = () => {
    setEditingMenu(null)
    setForm(EMPTY_FORM)
    setFormError(null)
    setFormOpen(true)
  }

  const openEditModal = async (m: MenuRow) => {
    setFormError(null)
    setEditingMenu(m)
    setForm({
      ModuleID: m.ModuleID ?? '',
      SubModuleID: m.SubModuleID ?? '',
      ParentMenuID: m.ParentMenuID ?? '',
      PageID: m.PageID ?? '',
      MenuName: m.MenuName,
      MenuNo: m.MenuNo ?? '',
      DisplayName: m.DisplayName,
      IconClassName: m.IconClassName ?? '',
      Sequence: m.Sequence ?? 0,
      IsActive: m.IsActive === 1,
      IsDeveloperMenu: m.IsDeveloperMenu === 1,
      IsExternalURL: m.IsExternalURL === 1,
      IsForMobileApp: m.IsForMobileApp === 1,
      Description: m.Description ?? '',
    })
    setFormOpen(true)

    try {
      const res = await api.get<{ data?: MenuRow } | MenuRow>(`/super-admin/menus/${m.MenuID}`)
      const fresh = ('data' in res.data && res.data.data) ? res.data.data : (res.data as MenuRow)
      if (fresh) {
        setEditingMenu(fresh)
        setForm({
          ModuleID: fresh.ModuleID ?? '',
          SubModuleID: fresh.SubModuleID ?? '',
          ParentMenuID: fresh.ParentMenuID ?? '',
          PageID: fresh.PageID ?? '',
          MenuName: fresh.MenuName,
          MenuNo: fresh.MenuNo ?? '',
          DisplayName: fresh.DisplayName,
          IconClassName: fresh.IconClassName ?? '',
          Sequence: fresh.Sequence ?? 0,
          IsActive: fresh.IsActive === 1,
          IsDeveloperMenu: fresh.IsDeveloperMenu === 1,
          IsExternalURL: fresh.IsExternalURL === 1,
          IsForMobileApp: fresh.IsForMobileApp === 1,
          Description: fresh.Description ?? '',
        })
      }
    } catch {
      // keep snapshot
    }
  }

  const handleSaveMenu = async (e: React.FormEvent) => {
    e.preventDefault()
    const trimmedMenuName = form.MenuName.trim()
    const trimmedDisplayName = form.DisplayName.trim()

    if (trimmedMenuName.length < 2) {
      setFormError('Menu Name must be at least 2 characters.')
      return
    }
    if (trimmedDisplayName.length < 2) {
      setFormError('Display Name must be at least 2 characters.')
      return
    }

    setSaving(true)
    setFormError(null)
    try {
      const payload = {
        ModuleID: form.ModuleID ? Number(form.ModuleID) : null,
        SubModuleID: form.SubModuleID ? Number(form.SubModuleID) : null,
        ParentMenuID: form.ParentMenuID ? Number(form.ParentMenuID) : null,
        PageID: form.PageID ? Number(form.PageID) : null,
        MenuName: trimmedMenuName,
        MenuNo: form.MenuNo !== '' ? Number(form.MenuNo) : null,
        DisplayName: trimmedDisplayName,
        IconClassName: form.IconClassName.trim() || null,
        Sequence: Number(form.Sequence) || 0,
        IsActive: form.IsActive ? 1 : 0,
        IsDeveloperMenu: form.IsDeveloperMenu ? 1 : 0,
        IsExternalURL: form.IsExternalURL ? 1 : 0,
        IsForMobileApp: form.IsForMobileApp ? 1 : 0,
        Description: form.Description.trim() || null,
      }

      if (editingMenu) {
        await api.put(`/super-admin/menus/${editingMenu.MenuID}`, payload)
        showToast('success', `Menu "${trimmedDisplayName}" updated successfully`)
      } else {
        await api.post('/super-admin/menus', payload)
        showToast('success', `Menu "${trimmedDisplayName}" created successfully`)
      }

      setFormOpen(false)
      await fetchMenus()
      await useAuthStore.getState().fetchMe()
    } catch (err) {
      setFormError(getApiErrorMessage(err, 'Failed to save menu'))
    } finally {
      setSaving(false)
    }
  }

  const handleToggleStatus = async (m: MenuRow) => {
    const nextStatus = m.IsActive === 1 ? 0 : 1
    try {
      await api.patch(`/super-admin/menus/${m.MenuID}/status`, { IsActive: nextStatus })
      showToast(
        'success',
        `Menu "${m.DisplayName}" ${nextStatus === 1 ? 'shown' : 'stopped'}`
      )
      await fetchMenus()
      await useAuthStore.getState().fetchMe()
    } catch (err) {
      showToast('error', getApiErrorMessage(err, 'Could not change menu status'))
    }
  }

  const openDeleteModal = (m: MenuRow) => {
    setDeletingMenu(m)
    setDeleteError(null)
    setDeleteCanDeactivate(false)
  }

  const handleConfirmDelete = async () => {
    if (!deletingMenu) return
    setDeleting(true)
    setDeleteError(null)
    setDeleteCanDeactivate(false)
    try {
      await api.delete(`/super-admin/menus/${deletingMenu.MenuID}`)
      showToast('success', `Menu "${deletingMenu.DisplayName}" deleted`)
      setDeletingMenu(null)
      await fetchMenus()
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.status === 409) {
        const data = err.response.data as { error?: string; canDeactivate?: boolean; childCount?: number }
        setDeleteCanDeactivate(true)
        const countMsg = data?.childCount !== undefined ? ` (${data.childCount} children)` : ''
        setDeleteError(`Cannot delete menu because it has nested child menus${countMsg}. You can deactivate it instead.`)
      } else {
        setDeleteError(getApiErrorMessage(err, 'Failed to delete menu'))
      }
    } finally {
      setDeleting(false)
    }
  }

  const handleDeactivateInstead = async () => {
    if (!deletingMenu) return
    setDeleting(true)
    try {
      await api.patch(`/super-admin/menus/${deletingMenu.MenuID}/status`, { IsActive: 0 })
      showToast('success', `Menu "${deletingMenu.DisplayName}" deactivated`)
      setDeletingMenu(null)
      await fetchMenus()
    } catch (err) {
      setDeleteError(getApiErrorMessage(err, 'Failed to deactivate menu'))
    } finally {
      setDeleting(false)
    }
  }

  const getParentName = (m: MenuRow) => {
    if (m.ParentMenuName) return m.ParentMenuName
    if (!m.ParentMenuID) return '—'
    const found = menus.find((item) => item.MenuID === m.ParentMenuID)
    return found ? found.DisplayName : `Menu #${m.ParentMenuID}`
  }

  const getPageName = (m: MenuRow) => {
    if (m.PageName) return m.PageName
    if (!m.PageID) return '—'
    const found = pagesCombo.find((p) => p.PageID === m.PageID)
    return found ? found.PageName : `Page #${m.PageID}`
  }

  const getModuleName = (m: MenuRow) => {
    if (m.ModuleLabel) return m.ModuleLabel
    if (m.ModuleName) return m.ModuleName
    if (!m.ModuleID) return '—'
    const found = moduleCombo.find((mod) => mod.ModuleID === m.ModuleID)
    return found ? found.Label : `Module #${m.ModuleID}`
  }

  const handleExportCsv = () => {
    const headers = ['MenuID', 'MenuName', 'DisplayName', 'Icon', 'Module', 'ParentMenu', 'Page', 'Sequence', 'IsDev', 'Status', 'Created']
    const escape = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`
    const rows = menus.map((m) =>
      [
        m.MenuID,
        m.MenuName,
        m.DisplayName,
        m.IconClassName ?? '',
        getModuleName(m),
        getParentName(m),
        getPageName(m),
        m.Sequence,
        m.IsDeveloperMenu === 1 ? 'Yes' : 'No',
        m.IsActive === 1 ? 'Active' : 'Inactive',
        m.Created,
      ]
        .map(escape)
        .join(',')
    )
    const csv = [headers.join(','), ...rows].join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `sec_menus_${new Date().toISOString().slice(0, 10)}.csv`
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
        <h1 className="text-2xl font-bold text-slate-900">Menu Builder</h1>
        <div className="text-xs sm:text-sm text-slate-500 flex items-center gap-2">
          <Link to="/" className="text-rose-600 hover:underline font-medium">
            Home
          </Link>
          <span>•</span>
          <span>Security</span>
          <span>•</span>
          <span className="text-slate-700 font-medium">Menus</span>
        </div>
      </div>

      {/* Search / Filter Card */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <button
          type="button"
          onClick={() => setFilterOpen((v) => !v)}
          className="w-full px-5 py-3.5 flex items-center justify-between text-left border-b border-slate-100 hover:bg-slate-50/70 transition"
        >
          <span className="text-sm font-semibold text-rose-600">Search Menu Items</span>
          <span className="text-xs text-slate-400">{filterOpen ? '▲' : '▼'}</span>
        </button>

        {filterOpen && (
          <form onSubmit={handleFilterSubmit} className="p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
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
                      {m.Label}
                    </option>
                  ))}
                </select>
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

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  Developer Menu?
                </label>
                <select
                  value={devInput}
                  onChange={(e) => setDevInput(e.target.value as 'all' | '1' | '0')}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                >
                  <option value="all">All Menus</option>
                  <option value="1">Developer Only</option>
                  <option value="0">Standard Only</option>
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
            <h2 className="text-base font-bold text-slate-900">SEC_Menu Records</h2>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700">
              {menus.length}
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={menus.length === 0}
              className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 text-xs sm:text-sm font-medium transition"
            >
              Export CSV
            </button>
            <button
              type="button"
              onClick={openAddModal}
              className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-semibold shadow-sm transition"
            >
              + Add Menu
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
                <th className="py-3 px-4">Menu Name</th>
                <th className="py-3 px-4">Display Name</th>
                <th className="py-3 px-4">Icon</th>
                <th className="py-3 px-4">Module</th>
                <th className="py-3 px-4">Parent Menu</th>
                <th className="py-3 px-4">Page</th>
                <th className="py-3 px-4 text-center">Seq</th>
                <th className="py-3 px-4 text-center">Dev?</th>
                <th className="py-3 px-4 text-center">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={11} className="py-10 text-center text-slate-400">
                    Loading menu items...
                  </td>
                </tr>
              ) : menus.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-10 text-center text-slate-400">
                    No menu items found matching your filter.
                  </td>
                </tr>
              ) : (
                menus.map((m, idx) => (
                  <tr key={m.MenuID} className="hover:bg-slate-50/80 transition">
                    <td className="py-3.5 px-4 text-slate-500 font-medium">{idx + 1}</td>
                    <td className="py-3.5 px-4 font-mono text-xs font-bold text-slate-800">
                      {m.MenuName}
                    </td>
                    <td className="py-3.5 px-4 font-semibold text-slate-900">
                      {m.DisplayName}
                    </td>
                    <td className="py-3.5 px-4 text-xs font-mono text-slate-600">
                      {m.IconClassName ? (
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                          {m.IconClassName}
                        </span>
                      ) : (
                        <span className="text-slate-400 italic">—</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600">
                      {getModuleName(m)}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-500">
                      {getParentName(m)}
                    </td>
                    <td className="py-3.5 px-4 text-xs font-medium text-indigo-700">
                      {getPageName(m)}
                    </td>
                    <td className="py-3.5 px-4 text-center font-mono text-xs text-slate-600">
                      {m.Sequence}
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      {m.IsDeveloperMenu === 1 ? (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-amber-100 text-amber-800">
                          Dev
                        </span>
                      ) : (
                        <span className="text-slate-400 text-xs">—</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(m)}
                        title="Click once to Stop or Show this menu across all roles"
                        className={`px-3 py-1 rounded-full text-xs font-bold transition ${
                          m.IsActive === 1
                            ? 'bg-emerald-100 text-emerald-700 hover:bg-rose-100 hover:text-rose-700'
                            : 'bg-rose-100 text-rose-700 hover:bg-emerald-100 hover:text-emerald-700'
                        }`}
                      >
                        {m.IsActive === 1 ? 'Shown (Click to Stop)' : 'Stopped (Click to Show)'}
                      </button>
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setViewingMenu(m)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 text-xs font-medium transition"
                        >
                          View
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(m)}
                          className="px-2.5 py-1.5 rounded-lg border border-blue-200 text-blue-700 bg-blue-50/50 hover:bg-blue-100 text-xs font-medium transition"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => openDeleteModal(m)}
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

      {/* Add / Edit Menu Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-lg w-full overflow-hidden border border-slate-200 max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
              <h3 className="text-lg font-bold text-slate-900">
                {editingMenu ? 'Edit Menu' : 'Add Menu'}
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

            <form onSubmit={handleSaveMenu} className="p-6 space-y-4 overflow-y-auto flex-1">
              {formError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-700">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Parent Module
                  </label>
                  <select
                    value={form.ModuleID}
                    onChange={(e) => {
                      const modId = Number(e.target.value) || ''
                      setForm((f) => ({ ...f, ModuleID: modId, SubModuleID: '' }))
                    }}
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                  >
                    <option value="">-- None (Standalone) --</option>
                    {moduleCombo.map((m) => (
                      <option key={m.ModuleID} value={m.ModuleID}>
                        {m.Label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    SubModule
                  </label>
                  <select
                    value={form.SubModuleID}
                    onChange={(e) => setForm((f) => ({ ...f, SubModuleID: Number(e.target.value) || '' }))}
                    disabled={!form.ModuleID}
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 disabled:bg-slate-100"
                  >
                    <option value="">-- None --</option>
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
                    Parent Menu (for nesting)
                  </label>
                  <select
                    value={form.ParentMenuID}
                    onChange={(e) => setForm((f) => ({ ...f, ParentMenuID: Number(e.target.value) || '' }))}
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                  >
                    <option value="">-- None (Top Level) --</option>
                    {menus
                      .filter((m) => !editingMenu || m.MenuID !== editingMenu.MenuID)
                      .map((m) => (
                        <option key={m.MenuID} value={m.MenuID}>
                          {m.DisplayName} ({m.MenuName})
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Linked Page
                  </label>
                  <select
                    value={form.PageID}
                    onChange={(e) => setForm((f) => ({ ...f, PageID: Number(e.target.value) || '' }))}
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                  >
                    <option value="">-- None (Container / Header) --</option>
                    {pagesCombo.map((p) => (
                      <option key={p.PageID} value={p.PageID}>
                        {p.PageName} {p.PageNo ? `(#${p.PageNo})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Menu Name <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={form.MenuName}
                    onChange={(e) => setForm((f) => ({ ...f, MenuName: e.target.value }))}
                    placeholder="e.g. Menu_LiveOrders"
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Display Name <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={form.DisplayName}
                    onChange={(e) => setForm((f) => ({ ...f, DisplayName: e.target.value }))}
                    placeholder="e.g. Live Orders"
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Menu No
                  </label>
                  <input
                    type="number"
                    value={form.MenuNo}
                    onChange={(e) => setForm((f) => ({ ...f, MenuNo: parseInt(e.target.value, 10) || '' }))}
                    placeholder="e.g. 101"
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Icon Class Name
                  </label>
                  <input
                    type="text"
                    value={form.IconClassName}
                    onChange={(e) => setForm((f) => ({ ...f, IconClassName: e.target.value }))}
                    placeholder="e.g. receipt, layout-dashboard"
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Sequence / Sort
                  </label>
                  <input
                    type="number"
                    value={form.Sequence}
                    onChange={(e) => setForm((f) => ({ ...f, Sequence: parseInt(e.target.value, 10) || 0 }))}
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                  />
                </div>
              </div>

              {/* Checkboxes row */}
              <div className="pt-2 grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
                <label className="inline-flex items-center gap-2 cursor-pointer select-none text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={form.IsActive}
                    onChange={(e) => setForm((f) => ({ ...f, IsActive: e.target.checked }))}
                    className="w-4 h-4 rounded accent-rose-600"
                  />
                  <span>Active?</span>
                </label>

                <label className="inline-flex items-center gap-2 cursor-pointer select-none text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={form.IsDeveloperMenu}
                    onChange={(e) => setForm((f) => ({ ...f, IsDeveloperMenu: e.target.checked }))}
                    className="w-4 h-4 rounded accent-rose-600"
                  />
                  <span>Developer?</span>
                </label>

                <label className="inline-flex items-center gap-2 cursor-pointer select-none text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={form.IsExternalURL}
                    onChange={(e) => setForm((f) => ({ ...f, IsExternalURL: e.target.checked }))}
                    className="w-4 h-4 rounded accent-rose-600"
                  />
                  <span>External URL?</span>
                </label>

                <label className="inline-flex items-center gap-2 cursor-pointer select-none text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={form.IsForMobileApp}
                    onChange={(e) => setForm((f) => ({ ...f, IsForMobileApp: e.target.checked }))}
                    className="w-4 h-4 rounded accent-rose-600"
                  />
                  <span>Mobile App?</span>
                </label>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={form.Description}
                  onChange={(e) => setForm((f) => ({ ...f, Description: e.target.value }))}
                  placeholder="Describe menu role and intent..."
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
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

      {/* View Menu Details Modal */}
      {viewingMenu && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full overflow-hidden border border-slate-200">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">Menu Details</h3>
              <button
                type="button"
                onClick={() => setViewingMenu(null)}
                className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-bold flex items-center justify-center"
              >
                ✕
              </button>
            </div>
            <div className="p-6 space-y-3 text-sm">
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Menu ID / No</span>
                <span className="font-semibold text-slate-900">
                  #{viewingMenu.MenuID} {viewingMenu.MenuNo ? `(No: ${viewingMenu.MenuNo})` : ''}
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Display Name</span>
                <span className="font-semibold text-slate-900">{viewingMenu.DisplayName}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Menu Name</span>
                <span className="font-mono text-xs font-bold text-slate-800">{viewingMenu.MenuName}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Module &gt; SubModule</span>
                <span className="font-semibold text-rose-700">
                  {getModuleName(viewingMenu)}
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Parent Menu</span>
                <span className="text-slate-800">{getParentName(viewingMenu)}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Linked Page</span>
                <span className="font-semibold text-indigo-700">{getPageName(viewingMenu)}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Icon / Sequence</span>
                <span className="font-mono text-xs text-slate-700">
                  {viewingMenu.IconClassName || 'None'} • Seq: {viewingMenu.Sequence}
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Flags</span>
                <span className="text-xs text-slate-700 flex items-center gap-1.5">
                  {viewingMenu.IsDeveloperMenu === 1 && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold">Dev</span>
                  )}
                  {viewingMenu.IsExternalURL === 1 && (
                    <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-800">External</span>
                  )}
                  {viewingMenu.IsForMobileApp === 1 && (
                    <span className="px-1.5 py-0.5 rounded bg-purple-100 text-purple-800">Mobile</span>
                  )}
                  {!viewingMenu.IsDeveloperMenu && !viewingMenu.IsExternalURL && !viewingMenu.IsForMobileApp && 'Standard'}
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Status</span>
                <span
                  className={`font-semibold ${
                    viewingMenu.IsActive === 1 ? 'text-emerald-700' : 'text-slate-500'
                  }`}
                >
                  {viewingMenu.IsActive === 1 ? 'Active' : 'Inactive'}
                </span>
              </div>
              <div className="py-1.5 border-b border-slate-100">
                <div className="text-slate-500 mb-1">Description</div>
                <div className="text-slate-800 text-xs">{viewingMenu.Description || '—'}</div>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100 text-xs">
                <span className="text-slate-500">Created</span>
                <span className="text-slate-700">
                  {viewingMenu.Created}
                  {viewingMenu.CreatedByUsername ? ` (${viewingMenu.CreatedByUsername})` : ''}
                </span>
              </div>
              <div className="flex justify-between py-1.5 text-xs">
                <span className="text-slate-500">Modified</span>
                <span className="text-slate-700">
                  {viewingMenu.Modified
                    ? `${viewingMenu.Modified}${
                        viewingMenu.ModifiedByUsername ? ` (${viewingMenu.ModifiedByUsername})` : ''
                      }`
                    : 'Never modified (NULL)'}
                </span>
              </div>
            </div>
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setViewingMenu(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-sm font-medium text-slate-700"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete / Deactivate Confirmation Modal */}
      {deletingMenu && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full overflow-hidden border border-slate-200">
            <div className="px-6 py-4 border-b border-slate-200">
              <h3 className="text-lg font-bold text-slate-900">Delete Menu</h3>
            </div>
            <div className="p-6 space-y-3 text-sm text-slate-700">
              <p>
                Are you sure you want to delete menu{' '}
                <strong className="text-slate-900">"{deletingMenu.DisplayName}"</strong> ({deletingMenu.MenuName})?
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
                onClick={() => setDeletingMenu(null)}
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
