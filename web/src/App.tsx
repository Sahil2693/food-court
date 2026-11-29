import { Routes, Route, Navigate } from 'react-router-dom'

import NotFoundPage from '@/pages/NotFoundPage'
import PortalAuthGuard from '@/components/PortalAuthGuard'

// Auth
import LoginPage from '@/pages/auth/LoginPage'

// Customer Public QR Portal (C1-C4)
import CustomerMenuPage from '@/pages/customer/CustomerMenuPage'
import OrderTrackerPage from '@/pages/customer/OrderTrackerPage'

// Owner & Staff Portal (O1-O9)
import OwnerLayout from '@/layouts/OwnerLayout'
import OwnerDashboardPage from '@/pages/owner/OwnerDashboardPage'
import LiveOrdersPage from '@/pages/owner/LiveOrdersPage'
import InventoryPage from '@/pages/owner/InventoryPage'
import StockLedgerPage from '@/pages/owner/StockLedgerPage'
import CategoriesPage from '@/pages/owner/CategoriesPage'
import MenuItemsPage from '@/pages/owner/MenuItemsPage'
import ExpensesPage from '@/pages/owner/ExpensesPage'
import DayEndPage from '@/pages/owner/DayEndPage'
import ReportsPage from '@/pages/owner/ReportsPage'
import ShopSettingsPage from '@/pages/owner/ShopSettingsPage'
import StaffPage from '@/pages/owner/StaffPage'

// SuperAdmin Console (SA1-SA3 + 10 SEC_* screens)
import AdminLayout from '@/layouts/AdminLayout'
import ClientsPage from '@/pages/super-admin/ClientsPage'
import LanguagesPage from '@/pages/super-admin/LanguagesPage'
import RolesPage from '@/pages/super-admin/RolesPage'
import ModulesPage from '@/pages/super-admin/ModulesPage'
import SubModulesPage from '@/pages/super-admin/SubModulesPage'
import OperationsPage from '@/pages/super-admin/OperationsPage'
import PagesPage from '@/pages/super-admin/PagesPage'
import PageOperationsPage from '@/pages/super-admin/PageOperationsPage'
import RolePagesPage from '@/pages/super-admin/RolePagesPage'
import RolePageOperationsPage from '@/pages/super-admin/RolePageOperationsPage'
import MenusPage from '@/pages/super-admin/MenusPage'
import UsersPage from '@/pages/super-admin/UsersPage'

export default function App() {
  return (
    <Routes>
      {/* ── Root & Auth ─────────────────────────────── */}
      <Route path="/" element={<LoginPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/owner/login" element={<LoginPage />} />
      <Route path="/super-admin/login" element={<LoginPage />} />
      <Route path="/owner/forgot-password" element={<LoginPage initialMode="recovery" />} />
      <Route path="/reset-password" element={<LoginPage initialMode="token" />} />

      {/* ── Customer Public QR Storefront ───────────── */}
      <Route path="/s/:slug" element={<CustomerMenuPage />} />
      <Route path="/s/:slug/order/:orderNumber" element={<OrderTrackerPage />} />

      {/* ── Shop Owner & Staff Portal (Dynamic RBAC) ── */}
      <Route
        path="/owner"
        element={
          <PortalAuthGuard requireRole="owner-portal">
            <OwnerLayout />
          </PortalAuthGuard>
        }
      >
        <Route index element={<Navigate to="/owner/orders" replace />} />
        <Route
          path="dashboard"
          element={
            <PortalAuthGuard pageName="Dashboard">
              <OwnerDashboardPage />
            </PortalAuthGuard>
          }
        />
        <Route
          path="orders"
          element={
            <PortalAuthGuard pageName="Live_Orders">
              <LiveOrdersPage />
            </PortalAuthGuard>
          }
        />
        <Route
          path="settings"
          element={
            <PortalAuthGuard pageName="Shop_Settings">
              <ShopSettingsPage />
            </PortalAuthGuard>
          }
        />
        <Route
          path="categories"
          element={
            <PortalAuthGuard pageName="Category_List">
              <CategoriesPage />
            </PortalAuthGuard>
          }
        />
        <Route
          path="items"
          element={
            <PortalAuthGuard pageName="Menu_Item_List">
              <MenuItemsPage />
            </PortalAuthGuard>
          }
        />
        <Route path="menu" element={<Navigate to="/owner/items" replace />} />
        <Route
          path="ingredients"
          element={
            <PortalAuthGuard pageName="Ingredient_List">
              <InventoryPage />
            </PortalAuthGuard>
          }
        />
        <Route path="inventory" element={<Navigate to="/owner/ingredients" replace />} />
        <Route
          path="stock-ledger"
          element={
            <PortalAuthGuard pageName="Stock_Ledger">
              <StockLedgerPage />
            </PortalAuthGuard>
          }
        />
        <Route
          path="expenses"
          element={
            <PortalAuthGuard pageName="Expense_List">
              <ExpensesPage />
            </PortalAuthGuard>
          }
        />
        <Route
          path="day-end"
          element={
            <PortalAuthGuard pageName="DayEnd_Summary">
              <DayEndPage />
            </PortalAuthGuard>
          }
        />
        <Route
          path="reports"
          element={
            <PortalAuthGuard pageName="Reports_All">
              <ReportsPage />
            </PortalAuthGuard>
          }
        />
        <Route
          path="users"
          element={
            <PortalAuthGuard pageName="User_List">
              <StaffPage />
            </PortalAuthGuard>
          }
        />
        <Route path="staff" element={<Navigate to="/owner/users" replace />} />
      </Route>

      {/* ── SuperAdmin Portal (Strictly SuperAdmin) ─── */}
      <Route
        path="/super-admin"
        element={
          <PortalAuthGuard requireRole="super-admin">
            <AdminLayout />
          </PortalAuthGuard>
        }
      >
        <Route index element={<Navigate to="/super-admin/clients" replace />} />
        <Route path="clients" element={<ClientsPage />} />
        <Route path="languages" element={<LanguagesPage />} />
        <Route path="roles" element={<RolesPage />} />
        <Route path="modules" element={<ModulesPage />} />
        <Route path="submodules" element={<SubModulesPage />} />
        <Route path="operations" element={<OperationsPage />} />
        <Route path="pages" element={<PagesPage />} />
        <Route path="page-operations" element={<PageOperationsPage />} />
        <Route path="role-pages" element={<RolePagesPage />} />
        <Route path="role-page-operations" element={<RolePageOperationsPage />} />
        <Route path="menus" element={<MenusPage />} />
        <Route path="users" element={<UsersPage />} />
      </Route>

      {/* ── Fallback ────────────────────────────────── */}
      <Route path="/404" element={<NotFoundPage />} />
      <Route path="*" element={<Navigate to="/404" replace />} />
    </Routes>
  )
}
