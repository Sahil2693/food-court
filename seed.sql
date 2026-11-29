PRAGMA foreign_keys = ON;

-- =============================================================
-- SEED DATA : Multi-Client Digital QR Menu & Stall Management
-- Active Accounts:
--   SuperAdmin    : superadmin    / Admin@123    (Recovery: REC-SA-2026)
--   Twister Owner : twister_owner / Twister@123  (Recovery: REC-TWISTER-01)
--   Twister Staff : twister_staff / Staff@123    (Recovery: REC-STAFF-01)
-- =============================================================

-- =============================================================
-- 1. LOC_Language
-- =============================================================
INSERT INTO LOC_Language (LanguageCode, Name, NativeName, Direction, IsActive, CreatedByUserID) VALUES
('en', 'English',  'English',  'ltr', 1, NULL),
('gu', 'Gujarati', 'ગુજરાતી',  'ltr', 1, NULL),
('hi', 'Hindi',    'हिन्दी',    'ltr', 1, NULL);

-- =============================================================
-- 2. SEC_Role
-- =============================================================
INSERT INTO SEC_Role (RoleID, RoleName, Description, IsActive, CreatedByUserID) VALUES
(1, 'SuperAdmin', 'Platform administrator with full access to clients, users, and RBAC menu setup', 1, NULL),
(2, 'Owner',      'Shop owner with full operational access to own stall orders, menu, stock, expenses, and reports', 1, NULL),
(3, 'Staff',      'Counter/kitchen staff with access to live orders queue and stock status view', 1, NULL);

-- =============================================================
-- 3. Bootstrap SuperAdmin User -> Twister Potato -> Shop Users
-- =============================================================
INSERT INTO SEC_User (
    UserID, ClientID, Username, Email, FullName, PreferredLanguageCode,
    PasswordHash, RecoveryCodeHash, IsActive, CreatedByUserID
) VALUES (
    1, NULL, 'superadmin', 'admin@qrmenu.local', 'Platform SuperAdmin', 'en',
    'pbkdf2_sha256$10000$a1b2c3d4e5f60718293a4b5c6d7e8f90$feb88cc3d6b35a8f7f3e3402bc63ed534ddc277215ab8dfd065bfb81b45048a5',
    'pbkdf2_sha256$10000$11223344556677889900aabbccddeeff$867624a75531688c6409aef10f299d1f3940d3f259c8433ec6fd46b951bbccca',
    1, NULL
);

INSERT INTO SHP_Client (ClientID, Slug, DefaultLanguageCode, PlanType, IsActive, ExpiresAt, CreatedByUserID) VALUES
(1, 'twister-potato', 'en', 'pro', 1, NULL, 1);

INSERT INTO SEC_User (
    UserID, ClientID, Username, Email, FullName, PreferredLanguageCode,
    PasswordHash, RecoveryCodeHash, IsActive, CreatedByUserID
) VALUES
(
    2, 1, 'twister_owner', 'owner@twisterpotato.local', 'Twister Potato Owner', 'en',
    'pbkdf2_sha256$10000$d4e5f60718293a4b5c6d7e8f90a1b2c3$748ba7ef6649f081a724af53243a3042a5f5999f1a56cf4266efdf9ef086520d',
    'pbkdf2_sha256$10000$44556677889900aabbccddeeff112233$4e1b26285aed296eefadd4449ae1889701f8ac521ab6a508e17c01949d5c232a',
    1, 1
),
(
    3, 1, 'twister_staff', 'staff@twisterpotato.local', 'Twister Counter Staff', 'gu',
    'pbkdf2_sha256$10000$c3d4e5f60718293a4b5c6d7e8f90a1b2$54717561c82e17f891fbb6d910c922b3dbdb685c26f7684dd9280a3a66557970',
    'pbkdf2_sha256$10000$3344556677889900aabbccddeeff1122$4191c80af1d205d7f5897b82864c4ad8e8550fbbcafd9523502b8903f1fa3f12',
    1, 2
);

INSERT INTO SEC_UserRole (UserID, RoleID, CreatedByUserID) VALUES
(1, 1, 1),
(2, 2, 1),
(3, 3, 2);

-- =============================================================
-- 4. SHP_ClientLanguage, SHP_Settings, SHP_ClientTranslation
-- =============================================================
INSERT INTO SHP_ClientLanguage (ClientID, LanguageCode, SortOrder, IsActive, CreatedByUserID) VALUES
(1, 'en', 1, 1, 1),
(1, 'gu', 2, 1, 1);

INSERT INTO SHP_Settings (
    ClientID, CurrencyCode, CurrencySymbol, Timezone, Monogram,
    LogoURL, HeroImgURL, AccentColor, PaymentMethodsJSON,
    MapsURL, InstagramHandle, InstagramURL, WhatsAppNumber, PhoneNumber, GoogleReviewURL,
    OrderStartTime, OrderEndTime, OpenDaysJSON, IsOrdersPaused,
    RepeatDiscountActive, RepeatDiscountType, RepeatDiscountValue, RepeatMinOrder,
    FestivalActive, FestivalDiscountType, FestivalDiscountValue, FestivalStartDate, FestivalEndDate,
    CreatedByUserID
) VALUES (
    1, 'INR', '₹', 'Asia/Kolkata', 'TP',
    NULL, NULL, '#D97706', '["UPI","GPay","PhonePe","Cash"]',
    NULL, '@Twister_potato_in_rajkot', 'https://instagram.com/Twister_potato_in_rajkot',
    NULL, NULL, NULL,
    '00:00', '23:59', '[0,1,2,3,4,5,6]', 0,
    0, 'percent', 0, 0,
    0, 'percent', 0, NULL, NULL,
    1
);

INSERT INTO SHP_ClientTranslation (
    ClientID, LanguageCode, BusinessName, Tagline, LocationShort, Address,
    TimingDisplay, FestivalName, HygieneBadgesJSON, CreatedByUserID
) VALUES
(
    1, 'en',
    'Twister Potato',
    'Good Food... Good Mood... • Freshly Made to Order!',
    'Rajkot, Gujarat',
    'Rajkot • Follow @Twister_potato_in_rajkot',
    'Open All Day (00:00 – 23:59)',
    NULL,
    '["Freshly Fried","Crispy & Tasty","100% Pure Veg"]',
    1
),
(
    1, 'gu',
    'ટ્વિસ્ટર પોટેટો',
    'લાગશે વાર પણ આવશે મજા ! • Good Food... Good Mood...',
    'રાજકોટ, ગુજરાત',
    'રાજકોટ • @Twister_potato_in_rajkot',
    'દરરોજ ખુલ્લું (૦૦:૦૦ – ૨૩:૫૯)',
    NULL,
    '["તાજું અને ક્રિસ્પી","૧૦૦% શુદ્ધ શાકાહારી","લાગશે વાર પણ આવશે મજા!"]',
    1
);

-- =============================================================
-- 5. ENTERPRISE RBAC: Modules -> SubModules -> Pages -> Ops -> Menus
-- =============================================================
INSERT INTO SEC_Module (ModuleID, ModuleKey, Label, Icon, SortOrder, IsActive, CreatedByUserID) VALUES
(1, 'OPERATIONS', 'Shop Operations',   'store',       1, 1, 1),
(2, 'CATALOG',    'Menu & Inventory',  'utensils',    2, 1, 1),
(3, 'FINANCE',    'Finance & Reports', 'bar-chart-2', 3, 1, 1),
(4, 'SECURITY',   'Security & RBAC',   'shield',      4, 1, 1),
(5, 'PLATFORM',   'Platform Admin',    'globe',       5, 1, 1);

INSERT INTO SEC_SubModule (SubModuleID, ModuleID, SubModuleKey, Label, SortOrder, IsActive, CreatedByUserID) VALUES
(1, 1, 'ORD_MGMT',    'Order Management',         1, 1, 1),
(2, 1, 'SHP_CFG',     'Shop Settings',            2, 1, 1),
(3, 2, 'MNU_MGMT',    'Menu & Recipes',           1, 1, 1),
(4, 2, 'INV_MGMT',    'Stock & Inventory',        2, 1, 1),
(5, 3, 'EXP_RPT',     'Expenses & Day-End',       1, 1, 1),
(6, 4, 'SEC_ACCESS',  'Users & Roles',            1, 1, 1),
(7, 4, 'SEC_RBAC',    'Menu & Permission Setup',  2, 1, 1),
(8, 5, 'PLT_CLIENTS', 'Client Management',        1, 1, 1);

INSERT INTO SEC_Page (PageID, SubModuleID, PageName, PageNo, PageURL, Description, IsActive, CreatedByUserID) VALUES
(1, 1, 'Dashboard',               101, '/owner/dashboard',                   'Shop overview, live active orders & low stock summary', 1, 1),
(2, 1, 'Live_Orders',             102, '/owner/orders',                      'Live order token queue with status transitions', 1, 1),
(3, 2, 'Shop_Settings',           103, '/owner/settings',                    'Open hours, discounts, branding & payment methods', 1, 1),
(4, 3, 'Category_List',           201, '/owner/categories',                  'Menu categories CRUD with translations', 1, 1),
(5, 3, 'Menu_Item_List',          202, '/owner/items',                       'Dishes, portion variants & recipe mapping CRUD', 1, 1),
(6, 4, 'Ingredient_List',         203, '/owner/ingredients',                 'Raw material inventory, thresholds & restocking', 1, 1),
(7, 4, 'Stock_Ledger',            204, '/owner/stock-ledger',                'Audit log of order deductions, restocks & wastage', 1, 1),
(8, 5, 'Expense_List',            301, '/owner/expenses',                    'Daily expenses CRUD across categories', 1, 1),
(9, 5, 'DayEnd_Summary',          302, '/owner/day-end',                     'Day-end business summary & tomorrow restock forecast', 1, 1),
(10, 5, 'Reports_All',            303, '/owner/reports',                     'Sales, stock consumption & profit reports', 1, 1),
(11, 6, 'User_List',              401, '/owner/users',                       'Manage shop staff logins & offline password resets', 1, 1),
(12, 6, 'Role_List',              402, '/super-admin/roles',                 'Role master CRUD (SuperAdmin only)', 1, 1),
(13, 7, 'Module_List',            403, '/super-admin/modules',               'Module & SubModule CRUD (SuperAdmin only)', 1, 1),
(14, 7, 'Page_List',              404, '/super-admin/pages',                 'Application pages master CRUD (SuperAdmin only)', 1, 1),
(15, 7, 'PageOperation_Map',      405, '/super-admin/page-operations',       'Map supported operations per page (SuperAdmin only)', 1, 1),
(16, 7, 'RolePage_Map',           406, '/super-admin/role-pages',            'Assign page visibility per role (SuperAdmin only)', 1, 1),
(17, 7, 'RolePageOperation_Map',  407, '/super-admin/role-page-operations',  'Assign granular CRUD permissions per role & page', 1, 1),
(18, 7, 'Menu_List',              408, '/super-admin/menus',                 'Dynamic navigation sidebar builder (SuperAdmin only)', 1, 1),
(19, 8, 'Client_List',            501, '/super-admin/clients',               'Onboard & manage multi-tenant shops (SuperAdmin only)', 1, 1),
(20, 7, 'SubModule_List',         409, '/super-admin/submodules',            'SubModule CRUD (SuperAdmin only)', 1, 1),
(21, 7, 'Operation_List',         410, '/super-admin/operations',            'Security Operations CRUD (SuperAdmin only)', 1, 1),
(22, 8, 'Language_List',          502, '/super-admin/languages',             'International Language Master CRUD (SuperAdmin only)', 1, 1),
(23, 6, 'SuperAdmin_User_List',   411, '/super-admin/users',                 'Platform-wide user accounts CRUD (SuperAdmin only)', 1, 1);

INSERT INTO SEC_Operation (OperationID, OperationKey, Label, SortOrder, IsActive, CreatedByUserID) VALUES
(1,  'SelectPage',                         'View Page',            1,  1, 1),
(2,  'Insert',                             'Insert / Create',      2,  1, 1),
(3,  'Update',                             'Update / Edit',        3,  1, 1),
(4,  'Delete',                             'Delete / Deactivate',  4,  1, 1),
(5,  'SelectPK',                           'Select By ID',         5,  1, 1),
(6,  'SelectView',                         'View Details',         6,  1, 1),
(7,  'SelectComboBox',                     'Dropdown Lookup',      7,  1, 1),
(8,  'SelectForExport',                    'Export Data',          8,  1, 1),
(9,  'SelectMenuPermissionByUserID',       'Load User Menu',       9,  1, 1),
(10, 'SelectPageOperationsByUserIDPageID', 'Load Page Operations', 10, 1, 1),
(11, 'UpdateOrderStatus',                  'Update Order Status',  11, 1, 1),
(12, 'RestockInventory',                   'Restock Inventory',    12, 1, 1);

INSERT INTO SEC_PageOperation (PageID, OperationID, IsActive, CreatedByUserID)
SELECT p.PageID, o.OperationID, 1, 1
FROM SEC_Page p
CROSS JOIN SEC_Operation o
WHERE o.OperationID BETWEEN 1 AND 8;

INSERT INTO SEC_PageOperation (PageID, OperationID, IsActive, CreatedByUserID) VALUES
(2,  11, 1, 1),
(6,  12, 1, 1),
(11, 9,  1, 1),
(11, 10, 1, 1);

INSERT INTO SEC_RolePage (RoleID, PageID, IsActive, CreatedByUserID)
SELECT 1, PageID, 1, 1 FROM SEC_Page;

INSERT INTO SEC_RolePage (RoleID, PageID, IsActive, CreatedByUserID) VALUES
(2, 1, 1, 1), (2, 2, 1, 1), (2, 3, 1, 1),
(2, 4, 1, 1), (2, 5, 1, 1), (2, 6, 1, 1), (2, 7, 1, 1),
(2, 8, 1, 1), (2, 9, 1, 1), (2, 10, 1, 1), (2, 11, 1, 1);

INSERT INTO SEC_RolePage (RoleID, PageID, IsActive, CreatedByUserID) VALUES
(3, 1, 1, 1), (3, 2, 1, 1), (3, 6, 1, 1);

INSERT INTO SEC_RolePageOperation (RoleID, PageID, OperationID, IsAllowed, CreatedByUserID)
SELECT 1, PageID, OperationID, 1, 1 FROM SEC_PageOperation;

INSERT INTO SEC_RolePageOperation (RoleID, PageID, OperationID, IsAllowed, CreatedByUserID)
SELECT 2, po.PageID, po.OperationID, 1, 1
FROM SEC_PageOperation po
JOIN SEC_RolePage rp ON rp.PageID = po.PageID AND rp.RoleID = 2;

INSERT INTO SEC_RolePageOperation (RoleID, PageID, OperationID, IsAllowed, CreatedByUserID) VALUES
(3, 1, 1,  1, 1),
(3, 1, 6,  1, 1),
(3, 2, 1,  1, 1),
(3, 2, 5,  1, 1),
(3, 2, 6,  1, 1),
(3, 2, 11, 1, 1),
(3, 6, 1,  1, 1),
(3, 6, 6,  1, 1),
(3, 6, 2,  0, 1),
(3, 6, 4,  0, 1),
(3, 6, 12, 0, 1);

INSERT INTO SEC_Menu (
    MenuID, ModuleID, SubModuleID, ParentMenuID, PageID,
    MenuName, MenuNo, DisplayName, IconClassName, Sequence,
    IsActive, IsDeveloperMenu, IsExternalURL, IsForMobileApp, Description, CreatedByUserID
) VALUES
(1,  1, 1, NULL, 1,  'Menu_Dashboard',      101, 'Dashboard',           'layout-dashboard', 10, 1, 0, 0, 1, 'Owner & Staff Overview', 1),
(2,  1, 1, NULL, 2,  'Menu_LiveOrders',     102, 'Live Orders',         'receipt',          20, 1, 0, 0, 1, 'Live Order Queue', 1),
(3,  2, 3, NULL, 4,  'Menu_Categories',     201, 'Categories',          'folder',           30, 1, 0, 0, 0, 'Menu Categories', 1),
(4,  2, 3, NULL, 5,  'Menu_Items',          202, 'Menu & Recipes',      'utensils',         40, 1, 0, 0, 0, 'Dishes, Variants & Recipes', 1),
(5,  2, 4, NULL, 6,  'Menu_Ingredients',    203, 'Stock & Inventory',   'package',          50, 1, 0, 0, 1, 'Ingredients & Low-Stock Alerts', 1),
(6,  2, 4, NULL, 7,  'Menu_StockLedger',    204, 'Stock Ledger',        'history',          60, 1, 0, 0, 0, 'Stock Movement History', 1),
(7,  3, 5, NULL, 8,  'Menu_Expenses',       301, 'Expenses',            'wallet',           70, 1, 0, 0, 0, 'Daily Shop Expenses', 1),
(8,  3, 5, NULL, 9,  'Menu_DayEnd',         302, 'Day-End Summary',     'calendar-check',   80, 1, 0, 0, 0, 'Daily Close & Restock List', 1),
(9,  3, 5, NULL, 10, 'Menu_Reports',        303, 'Reports',             'bar-chart-2',      90, 1, 0, 0, 0, 'Sales, Stock & Profit Reports', 1),
(10, 1, 2, NULL, 3,  'Menu_ShopSettings',   103, 'Shop Settings',       'settings',         100, 1, 0, 0, 0, 'Hours, Discounts & Branding', 1),
(11, 4, 6, NULL, 11, 'Menu_Users',          401, 'Staff & Users',       'users',            110, 1, 0, 0, 0, 'Manage Logins & Resets', 1),
(12, 5, 8, NULL, 19, 'Menu_Clients',        501, 'Client Shops',        'building-2',       120, 1, 1, 0, 0, 'Multi-Tenant Clients', 1),
(13, 4, 6, NULL, 12, 'Menu_Roles',          402, 'Roles Master',        'shield-check',     130, 1, 1, 0, 0, 'Security Roles CRUD', 1),
(14, 4, 7, NULL, 13, 'Menu_Modules',        403, 'Modules & SubModules','layers',           140, 1, 1, 0, 0, 'App Module Hierarchy', 1),
(15, 4, 7, NULL, 14, 'Menu_Pages',          404, 'Pages Master',        'file-code',        150, 1, 1, 0, 0, 'Screen Registry', 1),
(16, 4, 7, NULL, 15, 'Menu_PageOps',        405, 'Page Operations',     'sliders',          160, 1, 1, 0, 0, 'Map Ops to Pages', 1),
(17, 4, 7, NULL, 16, 'Menu_RolePages',      406, 'Role Page Access',    'key',              170, 1, 1, 0, 0, 'Assign Pages to Roles', 1),
(18, 4, 7, NULL, 17, 'Menu_RolePageOps',    407, 'Role Page Ops',       'lock',             180, 1, 1, 0, 0, 'Granular Role Operation Matrix', 1),
(19, 4, 7, NULL, 18, 'Menu_SidebarMenus',   408, 'Menu Builder',        'menu',             190, 1, 1, 0, 0, 'Sidebar Menu Setup', 1),
(20, 4, 7, NULL, 20, 'Menu_SubModules',     409, 'Sub Modules',         'git-branch',       145, 1, 1, 0, 0, 'SubModule Hierarchy', 1),
(21, 4, 7, NULL, 21, 'Menu_Operations',     410, 'Operations Master',   'check-square',     148, 1, 1, 0, 0, 'Security Operations Master', 1),
(22, 5, 8, NULL, 22, 'Menu_Languages',      502, 'Language Master',     'languages',        125, 1, 1, 0, 0, 'Global Supported Languages', 1),
(23, 4, 6, NULL, 23, 'Menu_SuperAdminUsers',411, 'Platform Users',      'user-cog',         195, 1, 1, 0, 0, 'SuperAdmin Platform Users', 1);

-- =============================================================
-- 6. TWISTER POTATO MENU CATEGORIES & ITEMS (ClientID = 1)
-- =============================================================
INSERT INTO MNU_Category (CategoryID, ClientID, Emoji, SortOrder, IsActive, CreatedByUserID) VALUES
(1, 1, '🌀', 1, 1, 2),
(2, 1, '🥟', 2, 1, 2),
(3, 1, '🍟', 3, 1, 2),
(4, 1, '🌯', 4, 1, 2),
(5, 1, '🥛', 5, 1, 2);

INSERT INTO MNU_CategoryTranslation (CategoryID, LanguageCode, Name, CreatedByUserID) VALUES
(1, 'en', 'Spiral Potato', 2), (1, 'gu', 'સ્પાયરલ પોટેટો', 2),
(2, 'en', 'Momos',         2), (2, 'gu', 'મોમોઝ',         2),
(3, 'en', 'French Fries',  2), (3, 'gu', 'ફ્રેન્ચ ફ્રાઈસ', 2),
(4, 'en', 'Fast Food',     2), (4, 'gu', 'ફાસ્ટ ફૂડ',     2),
(5, 'en', 'Special',       2), (5, 'gu', 'સ્પેશિયલ',      2);

INSERT INTO MNU_Item (
    ItemID, ClientID, CategoryID, Price, PrepTime,
    IsJain, IsBestseller, IsSpicy, ImgURL, IsAvailable, IsActive, SortOrder, CreatedByUserID
) VALUES
-- 1. Spiral Potato (1..13)
(1,  1, 1, 100, '6-8 mins',  0, 1, 0, NULL, 1, 1, 1,  2),
(2,  1, 1, 150, '6-8 mins',  0, 0, 0, NULL, 1, 1, 2,  2),
(3,  1, 1, 160, '7-9 mins',  0, 1, 0, NULL, 1, 1, 3,  2),
(4,  1, 1, 160, '6-8 mins',  0, 1, 1, NULL, 1, 1, 4,  2),
(5,  1, 1, 160, '6-8 mins',  0, 0, 1, NULL, 1, 1, 5,  2),
(6,  1, 1, 180, '7-9 mins',  0, 0, 0, NULL, 1, 1, 6,  2),
(7,  1, 1, 180, '7-9 mins',  0, 0, 1, NULL, 1, 1, 7,  2),
(8,  1, 1, 160, '7-9 mins',  0, 0, 1, NULL, 1, 1, 8,  2),
(9,  1, 1, 160, '7-9 mins',  0, 0, 0, NULL, 1, 1, 9,  2),
(10, 1, 1, 160, '7-9 mins',  0, 0, 1, NULL, 1, 1, 10, 2),
(11, 1, 1, 160, '7-9 mins',  0, 0, 0, NULL, 1, 1, 11, 2),
(12, 1, 1, 160, '7-9 mins',  0, 0, 1, NULL, 1, 1, 12, 2),
(13, 1, 1, 200, '8-10 mins', 0, 1, 1, NULL, 1, 1, 13, 2),

-- 2. Momos (14..19)
(14, 1, 2, 120, '8-10 mins', 0, 1, 0, NULL, 1, 1, 1, 2),
(15, 1, 2, 140, '8-10 mins', 0, 0, 1, NULL, 1, 1, 2, 2),
(16, 1, 2, 160, '9-11 mins', 0, 0, 1, NULL, 1, 1, 3, 2),
(17, 1, 2, 170, '9-11 mins', 0, 1, 1, NULL, 1, 1, 4, 2),
(18, 1, 2, 180, '9-11 mins', 0, 0, 0, NULL, 1, 1, 5, 2),
(19, 1, 2, 180, '9-11 mins', 0, 0, 0, NULL, 1, 1, 6, 2),

-- 3. French Fries (20..31)
(20, 1, 3, 100, '5-7 mins',  0, 0, 0, NULL, 1, 1, 1,  2),
(21, 1, 3, 130, '5-7 mins',  0, 1, 1, NULL, 1, 1, 2,  2),
(22, 1, 3, 140, '6-8 mins',  0, 0, 0, NULL, 1, 1, 3,  2),
(23, 1, 3, 150, '6-8 mins',  0, 0, 0, NULL, 1, 1, 4,  2),
(24, 1, 3, 160, '6-8 mins',  0, 0, 1, NULL, 1, 1, 5,  2),
(25, 1, 3, 160, '6-8 mins',  0, 0, 1, NULL, 1, 1, 6,  2),
(26, 1, 3, 170, '7-9 mins',  0, 0, 0, NULL, 1, 1, 7,  2),
(27, 1, 3, 170, '7-9 mins',  0, 0, 0, NULL, 1, 1, 8,  2),
(28, 1, 3, 170, '7-9 mins',  0, 0, 1, NULL, 1, 1, 9,  2),
(29, 1, 3, 180, '7-9 mins',  0, 0, 0, NULL, 1, 1, 10, 2),
(30, 1, 3, 200, '8-10 mins', 0, 1, 0, NULL, 1, 1, 11, 2),
(31, 1, 3, 250, '9-12 mins', 0, 1, 0, NULL, 1, 1, 12, 2),

-- 4. Fast Food (32..39)
(32, 1, 4, 180, '7-9 mins',  0, 0, 0, NULL, 1, 1, 1, 2),
(33, 1, 4, 150, '6-8 mins',  0, 1, 0, NULL, 1, 1, 2, 2),
(34, 1, 4, 200, '7-9 mins',  0, 0, 0, NULL, 1, 1, 3, 2),
(35, 1, 4, 150, '7-9 mins',  0, 0, 1, NULL, 1, 1, 4, 2),
(36, 1, 4, 140, '5-7 mins',  0, 0, 0, NULL, 1, 1, 5, 2),
(37, 1, 4, 180, '7-9 mins',  0, 0, 0, NULL, 1, 1, 6, 2),
(38, 1, 4, 150, '6-8 mins',  0, 0, 0, NULL, 1, 1, 7, 2),
(39, 1, 4, 170, '7-9 mins',  0, 1, 0, NULL, 1, 1, 8, 2),

-- 5. Special (40)
(40, 1, 5, 20,  '2 mins',    1, 1, 0, NULL, 1, 1, 1, 2);

INSERT INTO MNU_ItemTranslation (ItemID, LanguageCode, Name, ShortDesc, FullDesc, CreatedByUserID) VALUES
(1,  'en', 'Regular Potato',          'Classic crispy spiral potato dusted with signature masala', NULL, 2),
(1,  'gu', 'રેગ્યુલર પોટેટો',           'અસલ ક્રિસ્પી સ્પાયરલ પોટેટો અને સ્પેશિયલ મસાલો', NULL, 2),
(2,  'en', 'Mayonnaise Potato',       'Crispy spiral potato drizzled with creamy mayo', NULL, 2),
(2,  'gu', 'મેયોનીઝ પોટેટો',          'ક્રીમી મેયોનીઝ સાથે ક્રિસ્પી સ્પાયરલ પોટેટો', NULL, 2),
(3,  'en', 'Cheesy Potato',           'Loaded with rich melted cheese sauce', NULL, 2),
(3,  'gu', 'ચીઝી પોટેટો',            'મેલ્ટેડ ચીઝ સોસથી ભરપૂર સ્પાયરલ પોટેટો', NULL, 2),
(4,  'en', 'Peri Peri Potato',        'Zesty spicy peri peri seasoning on crispy tornado potato', NULL, 2),
(4,  'gu', 'પેરી પેરી પોટેટો',         'તીખો ચટપટો પેરી પેરી મસાલા સ્પાયરલ પોટેટો', NULL, 2),
(5,  'en', 'Hot Garlic Potato',       'Bold roasted garlic & chili glaze on crispy spiral potato', NULL, 2),
(5,  'gu', 'હોટ ગાર્લિક પોટેટો',      'તીખા લસણના સ્વાદ સાથે ક્રિસ્પી સ્પાયરલ પોટેટો', NULL, 2),
(6,  'en', 'Tomato Potato',           'Tangy tomato seasoning & drizzle', NULL, 2),
(6,  'gu', 'ટોમેટો પોટેટો',           'ખાટા-મીઠા ટામેટાના સ્વાદમાં સ્પાયરલ પોટેટો', NULL, 2),
(7,  'en', 'BBQ Potato',              'Smoky sweet-spicy barbecue glazed spiral potato', NULL, 2),
(7,  'gu', 'બીબીક્યુ (BBQ) પોટેટો',    'સ્મોકી બાર્બેક્યુ સોસ સાથે સ્પાયરલ પોટેટો', NULL, 2),
(8,  'en', 'Tandoori Potato',         'Smoky tandoori mayo & spiced seasoning', NULL, 2),
(8,  'gu', 'તંદૂરી પોટેટો',           'તંદૂરી મેયોનીઝ અને મસાલા સાથે સ્પાયરલ પોટેટો', NULL, 2),
(9,  'en', 'Thousand Island Potato',  'Tangy & creamy Thousand Island dressing twist', NULL, 2),
(9,  'gu', 'થાઉઝન્ડ આઈલેન્ડ પોટેટો',  'ક્રીમી થાઉઝન્ડ આઈલેન્ડ સોસ સાથે સ્પાયરલ પોટેટો', NULL, 2),
(10, 'en', 'Cheese Jalapeno Potato',  'Creamy cheese paired with zesty jalapeno kick', NULL, 2),
(10, 'gu', 'ચીઝ જલાપીનો પોટેટો',      'ચીઝ અને તીખા જલાપીનોનો લાજવાબ સ્વાદ', NULL, 2),
(11, 'en', 'Makhani Potato',          'Rich buttery makhani sauce fusion on crispy spiral', NULL, 2),
(11, 'gu', 'મખની પોટેટો',            'રિચ બટર મખની ગ્રેવી સ્ટાઈલ સ્પાયરલ પોટેટો', NULL, 2),
(12, 'en', 'Mexican Potato',          'Tangy salsa-spiced Mexican seasoning & sauces', NULL, 2),
(12, 'gu', 'મેક્સિકન પોટેટો',         'મેક્સિકન મસાલા અને સોસ સાથે સ્પાયરલ પોટેટો', NULL, 2),
(13, 'en', 'Special Potato',          'Chef special multi-sauce & extra cheese tornado potato', NULL, 2),
(13, 'gu', 'સ્પેશિયલ પોટેટો',         'શેફ સ્પેશિયલ મલ્ટી-સોસ અને એક્સ્ટ્રા ચીઝ પોટેટો', NULL, 2),
(14, 'en', 'Classic Momos',           'Steamed veg momos served with fiery red & mayo dips', NULL, 2),
(14, 'gu', 'ક્લાસિક મોમોઝ',           'ગરમાગરમ સ્ટીમ વેજ મોમોઝ લાલ ચટણી અને મેયો સાથે', NULL, 2),
(15, 'en', 'Schezwan Momos',          'Tossed in bold spicy Schezwan chili garlic sauce', NULL, 2),
(15, 'gu', 'શેઝવાન મોમોઝ',           'તીખા શેઝવાન સોસમાં ટોસ્ટ કરેલા મોમોઝ', NULL, 2),
(16, 'en', 'Paneer Tikka Momos',      'Spiced paneer tikka filling in tender steamed momos', NULL, 2),
(16, 'gu', 'પનીર ટિક્કા મોમોઝ',       'મસાલેદાર પનીર ટિક્કા સ્ટફિંગ સાથે મોમોઝ', NULL, 2),
(17, 'en', 'Kurkure Momos',           'Extra-crunchy golden fried coated momos', NULL, 2),
(17, 'gu', 'કુરકુરે મોમોઝ',           'એક્સ્ટ્રા ક્રિસ્પી ગોલ્ડન ફ્રાય કુરકુરે મોમોઝ', NULL, 2),
(18, 'en', 'Mushroom Momos',          'Savory seasoned mushroom & veggie stuffed momos', NULL, 2),
(18, 'gu', 'મશરૂમ મોમોઝ',            'મશરૂમ અને વેજીટેબલ સ્ટફ્ડ મોમોઝ', NULL, 2),
(19, 'en', 'Soya Momos',              'Protein-rich spiced soya crumble momos', NULL, 2),
(19, 'gu', 'સોયા મોમોઝ',             'મસાલેદાર સોયા સ્ટફિંગ સાથે ટેસ્ટી મોમોઝ', NULL, 2),
(20, 'en', 'Regular French Fry',      'Golden salted crispy potato fries', NULL, 2),
(20, 'gu', 'રેગ્યુલર ફ્રેન્ચ ફ્રાઈસ',   'ગોલ્ડન ક્રિસ્પી સોલ્ટેડ ફ્રેન્ચ ફ્રાઈસ', NULL, 2),
(21, 'en', 'Peri Peri French Fry',    'Crispy fries tossed in fiery peri peri spice', NULL, 2),
(21, 'gu', 'પેરી પેરી ફ્રેન્ચ ફ્રાઈસ',  'તીખા પેરી પેરી મસાલાવાળી ફ્રેન્ચ ફ્રાઈસ', NULL, 2),
(22, 'en', 'Mayonnaise French Fry',   'Golden fries topped with smooth creamy mayo', NULL, 2),
(22, 'gu', 'મેયોનીઝ ફ્રેન્ચ ફ્રાઈસ',  'ક્રીમી મેયોનીઝ ટોપિંગ સાથે ફ્રેન્ચ ફ્રાઈસ', NULL, 2),
(23, 'en', 'Cheese French Fry',       'Warm melted cheese drizzled over crispy fries', NULL, 2),
(23, 'gu', 'ચીઝ ફ્રેન્ચ ફ્રાઈસ',      'ગરમ મેલ્ટેડ ચીઝ સાથે ફ્રેન્ચ ફ્રાઈસ', NULL, 2),
(24, 'en', 'Tandoori French Fry',     'Spiced tandoori sauce & herbs over crisp fries', NULL, 2),
(24, 'gu', 'તંદૂરી ફ્રેન્ચ ફ્રાઈસ',    'તંદૂરી સોસ અને મસાલા સાથે ફ્રેન્ચ ફ્રાઈસ', NULL, 2),
(25, 'en', 'Garlic French Fry',       'Aromatic roasted garlic butter & chili flakes fries', NULL, 2),
(25, 'gu', 'ગાર્લિક ફ્રેન્ચ ફ્રાઈસ',   'લસણના તીખા-મજેદાર સ્વાદમાં ફ્રેન્ચ ફ્રાઈસ', NULL, 2),
(26, 'en', 'Pizza Pasta French Fry',  'Cheesy oregano-herbed pizza pasta flavored fries', NULL, 2),
(26, 'gu', 'પિઝા પાસ્તા ફ્રેન્ચ ફ્રાઈસ', 'પિઝા-પાસ્તા સોસ અને ચીઝ સાથે ફ્રેન્ચ ફ્રાઈસ', NULL, 2),
(27, 'en', 'Makhani French Fry',      'Creamy makhani sauce tossed crispy fries', NULL, 2),
(27, 'gu', 'મખની ફ્રેન્ચ ફ્રાઈસ',     'ક્રીમી મખની સોસ સાથે ફ્રેન્ચ ફ્રાઈસ', NULL, 2),
(28, 'en', 'Mexican French Fry',      'Zesty Mexican salsa & jalapeno spiced fries', NULL, 2),
(28, 'gu', 'મેક્સિકન ફ્રેન્ચ ફ્રાઈસ',  'મેક્સિકન સોસ અને જલાપીનો સાથે ફ્રેન્ચ ફ્રાઈસ', NULL, 2),
(29, 'en', 'V Shape French Fry',      'Crispy crinkle/V-cut style gourmet fries', NULL, 2),
(29, 'gu', 'વી શેપ ફ્રેન્ચ ફ્રાઈસ',   'ખાસ ક્રિસ્પી V-કટ ફ્રેન્ચ ફ્રાઈસ', NULL, 2),
(30, 'en', 'Loaded French Fry',       'Heavily loaded with cheese, mayo, sauces & toppings', NULL, 2),
(30, 'gu', 'લોડેડ ફ્રેન્ચ ફ્રાઈસ',    'ચીઝ, મેયો અને મલ્ટી-સોસથી ભરપૂર લોડેડ ફ્રાઈસ', NULL, 2),
(31, 'en', 'London Viral French Fry', 'Signature London-style viral loaded cheese & sauce fries', NULL, 2),
(31, 'gu', 'લંડન વાયરલ ફ્રેન્ચ ફ્રાઈસ', 'સ્પેશિયલ લંડન વાયરલ ચીઝી લોડેડ ફ્રેન્ચ ફ્રાઈસ', NULL, 2),
(32, 'en', 'Spring Roll',             'Crispy golden veg spring rolls with tangy dip', NULL, 2),
(32, 'gu', 'સ્પ્રિંગ રોલ',             'ક્રિસ્પી ગોલ્ડન વેજ સ્પ્રિંગ રોલ ચટણી સાથે', NULL, 2),
(33, 'en', 'Cheese Ball',             'Melted cheese & herb crispy fried bites', NULL, 2),
(33, 'gu', 'ચીઝ બોલ',                'મેલ્ટેડ ચીઝથી ભરેલા ક્રિસ્પી ચીઝ બોલ્સ', NULL, 2),
(34, 'en', 'Cheese Stick',            'Crunchy golden mozzarella cheese sticks', NULL, 2),
(34, 'gu', 'ચીઝ સ્ટિક',              'ક્રિસ્પી ગોલ્ડન મોઝરેલા ચીઝ સ્ટિક્સ', NULL, 2),
(35, 'en', 'Mexican Roll',            'Crispy stuffed roll with zesty Mexican veggies & beans', NULL, 2),
(35, 'gu', 'મેક્સિકન રોલ',            'મેક્સિકન સ્ટફિંગ સાથે ક્રિસ્પી રોલ', NULL, 2),
(36, 'en', 'Smiley',                  'Fun crispy golden potato smileys', NULL, 2),
(36, 'gu', 'સ્માઈલી',                 'ક્રિસ્પી ગોલ્ડન પોટેટો સ્માઈલી', NULL, 2),
(37, 'en', 'Cheese Corn Roll',        'Sweet corn & melted cheese crunchy rolls', NULL, 2),
(37, 'gu', 'ચીઝ કોર્ન રોલ',           'સ્વીટ કોર્ન અને ચીઝથી ભરપૂર ક્રિસ્પી રોલ', NULL, 2),
(38, 'en', 'Veggie Finger',           'Crispy mixed vegetable fingers served hot', NULL, 2),
(38, 'gu', 'વેજી ફિંગર',             'ક્રિસ્પી મિક્સ વેજ ફિંગર્સ', NULL, 2),
(39, 'en', 'Corn Dog',                'Golden batter-fried cheesy veg corn dog on a stick', NULL, 2),
(39, 'gu', 'કોર્ન ડોગ',               'ગોલ્ડન ક્રિસ્પી ચીઝી વેજ કોર્ન ડોગ', NULL, 2),
(40, 'en', 'Special Masala Buttermilk', 'Chilled refreshing spiced chaas topped with roasted cumin & mint', NULL, 2),
(40, 'gu', 'સ્પેશિયલ મસાલા છાશ',       'ઠંડી તાજગીભરી મસાલા છાશ જીરું અને ફુદીના સાથે', NULL, 2);
