PRAGMA foreign_keys = ON;

-- =============================================================
-- SCHEMA  :  Multi-Client Digital QR Menu & Stall Management
-- TABLES  :  29 (LOC x 1 | SHP x 4 | SEC x 11 | MNU x 7
--                 INV x 3 | ORD x 2 | EXP x 1)
-- STANDARD:  PREFIX_PascalCase | 4 Audit Cols | ON DELETE RESTRICT
--            NULL for optional text | COALESCE-safe i18n fallback
-- =============================================================

-- =============================================================
-- 1. LOC_  :  INTERNATIONAL LANGUAGE MASTER
-- =============================================================

CREATE TABLE LOC_Language (
    LanguageCode        TEXT    PRIMARY KEY,                        -- 'en','gu','hi','ar','es'
    Name                TEXT    NOT NULL,                           -- 'English','Gujarati'
    NativeName          TEXT    NOT NULL,                           -- 'English','gu ju ra ti'
    Direction           TEXT    NOT NULL DEFAULT 'ltr'
                                CHECK (Direction IN ('ltr','rtl')),
    IsActive            INTEGER NOT NULL DEFAULT 1
                                CHECK (IsActive IN (0,1)),
    Created             TEXT    NOT NULL DEFAULT (datetime('now')),
    CreatedByUserID     INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    Modified            TEXT,
    ModifiedByUserID    INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT
);

-- =============================================================
-- 2. SHP_  :  MULTI-CLIENT TENANT, LANGUAGES & SETTINGS
-- =============================================================

CREATE TABLE SHP_Client (
    ClientID            INTEGER PRIMARY KEY AUTOINCREMENT,
    Slug                TEXT    NOT NULL UNIQUE COLLATE NOCASE,
    DefaultLanguageCode TEXT    NOT NULL
                                REFERENCES LOC_Language(LanguageCode) ON DELETE RESTRICT,
    PlanType            TEXT    NOT NULL DEFAULT 'free'
                                CHECK (PlanType IN ('free','pro','enterprise')),
    IsActive            INTEGER NOT NULL DEFAULT 1
                                CHECK (IsActive IN (0,1)),
    ExpiresAt           TEXT,
    Created             TEXT    NOT NULL DEFAULT (datetime('now')),
    CreatedByUserID     INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    Modified            TEXT,
    ModifiedByUserID    INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT
);

CREATE TABLE SHP_ClientLanguage (
    ClientLanguageID    INTEGER PRIMARY KEY AUTOINCREMENT,
    ClientID            INTEGER NOT NULL
                                REFERENCES SHP_Client(ClientID) ON DELETE CASCADE,
    LanguageCode        TEXT    NOT NULL
                                REFERENCES LOC_Language(LanguageCode) ON DELETE RESTRICT,
    SortOrder           INTEGER NOT NULL DEFAULT 0,
    IsActive            INTEGER NOT NULL DEFAULT 1
                                CHECK (IsActive IN (0,1)),
    Created             TEXT    NOT NULL DEFAULT (datetime('now')),
    CreatedByUserID     INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    Modified            TEXT,
    ModifiedByUserID    INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    UNIQUE (ClientID, LanguageCode)
);

CREATE TABLE SHP_Settings (
    SettingsID              INTEGER PRIMARY KEY AUTOINCREMENT,
    ClientID                INTEGER NOT NULL UNIQUE
                                    REFERENCES SHP_Client(ClientID) ON DELETE RESTRICT,

    -- Regional Identity
    CurrencyCode            TEXT    NOT NULL,
    CurrencySymbol          TEXT    NOT NULL,
    Timezone                TEXT    NOT NULL,
    Monogram                TEXT    NOT NULL,
    LogoURL                 TEXT,
    HeroImgURL              TEXT,
    AccentColor             TEXT    NOT NULL DEFAULT '#D97706',
    PaymentMethodsJSON      TEXT    NOT NULL
                                    CHECK (json_valid(PaymentMethodsJSON)),

    -- Contact & Social
    MapsURL                 TEXT,
    InstagramHandle         TEXT,
    InstagramURL            TEXT,
    WhatsAppNumber          TEXT,
    PhoneNumber             TEXT,
    GoogleReviewURL         TEXT,

    -- Req #10 : Time-Based Ordering
    OrderStartTime          TEXT    NOT NULL
                                    CHECK (length(OrderStartTime) = 5),
    OrderEndTime            TEXT    NOT NULL
                                    CHECK (length(OrderEndTime) = 5),
    OpenDaysJSON            TEXT    NOT NULL
                                    CHECK (json_valid(OpenDaysJSON)),
    IsOrdersPaused          INTEGER NOT NULL DEFAULT 0
                                    CHECK (IsOrdersPaused IN (0,1)),

    -- Req #13 : Repeat Customer Discount
    RepeatDiscountActive    INTEGER NOT NULL DEFAULT 0
                                    CHECK (RepeatDiscountActive IN (0,1)),
    RepeatDiscountType      TEXT    NOT NULL DEFAULT 'percent'
                                    CHECK (RepeatDiscountType IN ('percent','flat')),
    RepeatDiscountValue     REAL    NOT NULL DEFAULT 0
                                    CHECK (
                                        RepeatDiscountValue >= 0 AND
                                        NOT (RepeatDiscountType = 'percent' AND RepeatDiscountValue > 100)
                                    ),
    RepeatMinOrder          REAL    NOT NULL DEFAULT 0
                                    CHECK (RepeatMinOrder >= 0),

    -- Req #14 : Festival All-Menu Discount
    FestivalActive          INTEGER NOT NULL DEFAULT 0
                                    CHECK (FestivalActive IN (0,1)),
    FestivalDiscountType    TEXT    NOT NULL DEFAULT 'percent'
                                    CHECK (FestivalDiscountType IN ('percent','flat')),
    FestivalDiscountValue   REAL    NOT NULL DEFAULT 0
                                    CHECK (
                                        FestivalDiscountValue >= 0 AND
                                        NOT (FestivalDiscountType = 'percent' AND FestivalDiscountValue > 100)
                                    ),
    FestivalStartDate       TEXT,
    FestivalEndDate         TEXT,

    Created                 TEXT    NOT NULL DEFAULT (datetime('now')),
    CreatedByUserID         INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    Modified                TEXT,
    ModifiedByUserID        INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,

    CHECK (
        FestivalStartDate IS NULL OR
        FestivalEndDate   IS NULL OR
        FestivalStartDate <= FestivalEndDate
    )
);

CREATE TABLE SHP_ClientTranslation (
    ClientTranslationID INTEGER PRIMARY KEY AUTOINCREMENT,
    ClientID            INTEGER NOT NULL
                                REFERENCES SHP_Client(ClientID) ON DELETE CASCADE,
    LanguageCode        TEXT    NOT NULL
                                REFERENCES LOC_Language(LanguageCode) ON DELETE RESTRICT,
    BusinessName        TEXT    NOT NULL,
    Tagline             TEXT,
    LocationShort       TEXT,
    Address             TEXT,
    TimingDisplay       TEXT,
    FestivalName        TEXT,
    HygieneBadgesJSON   TEXT
                                CHECK (HygieneBadgesJSON IS NULL OR json_valid(HygieneBadgesJSON)),
    Created             TEXT    NOT NULL DEFAULT (datetime('now')),
    CreatedByUserID     INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    Modified            TEXT,
    ModifiedByUserID    INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    UNIQUE (ClientID, LanguageCode)
);

-- =============================================================
-- 3. SEC_  :  ENTERPRISE RBAC SECURITY (11 Tables)
-- =============================================================

-- ---- 3a. Core Identity ----------------------------------------

CREATE TABLE SEC_Role (
    RoleID              INTEGER PRIMARY KEY AUTOINCREMENT,
    RoleName            TEXT    NOT NULL UNIQUE COLLATE NOCASE,
    Description         TEXT,
    IsActive            INTEGER NOT NULL DEFAULT 1
                                CHECK (IsActive IN (0,1)),
    Created             TEXT    NOT NULL DEFAULT (datetime('now')),
    CreatedByUserID     INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    Modified            TEXT,
    ModifiedByUserID    INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT
);

CREATE TABLE SEC_User (
    UserID                  INTEGER PRIMARY KEY AUTOINCREMENT,
    ClientID                INTEGER
                                    REFERENCES SHP_Client(ClientID) ON DELETE RESTRICT,
    Username                TEXT    NOT NULL UNIQUE COLLATE NOCASE,
    Email                   TEXT    UNIQUE COLLATE NOCASE,
    FullName                TEXT    NOT NULL,
    PreferredLanguageCode   TEXT    NOT NULL
                                    REFERENCES LOC_Language(LanguageCode) ON DELETE RESTRICT,
    PasswordHash            TEXT    NOT NULL,
    RecoveryCodeHash        TEXT,
    ResetTokenHash          TEXT,
    ResetExpiresAt          TEXT,
    TokenVersion            INTEGER NOT NULL DEFAULT 1,
    FailedLoginAttempts     INTEGER NOT NULL DEFAULT 0,
    LockedUntil             TEXT,
    IsActive                INTEGER NOT NULL DEFAULT 1
                                    CHECK (IsActive IN (0,1)),
    Created                 TEXT    NOT NULL DEFAULT (datetime('now')),
    CreatedByUserID         INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    Modified                TEXT,
    ModifiedByUserID        INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT
);

CREATE TABLE SEC_UserRole (
    UserRoleID          INTEGER PRIMARY KEY AUTOINCREMENT,
    UserID              INTEGER NOT NULL
                                REFERENCES SEC_User(UserID) ON DELETE CASCADE,
    RoleID              INTEGER NOT NULL
                                REFERENCES SEC_Role(RoleID) ON DELETE RESTRICT,
    Created             TEXT    NOT NULL DEFAULT (datetime('now')),
    CreatedByUserID     INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    Modified            TEXT,
    ModifiedByUserID    INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    UNIQUE (UserID, RoleID)
);

-- ---- 3b. Module > SubModule > Page Hierarchy ------------------

CREATE TABLE SEC_Module (
    ModuleID            INTEGER PRIMARY KEY AUTOINCREMENT,
    ModuleKey           TEXT    NOT NULL UNIQUE COLLATE NOCASE,
    Label               TEXT    NOT NULL,
    Icon                TEXT,
    SortOrder           INTEGER NOT NULL DEFAULT 0,
    IsActive            INTEGER NOT NULL DEFAULT 1
                                CHECK (IsActive IN (0,1)),
    Created             TEXT    NOT NULL DEFAULT (datetime('now')),
    CreatedByUserID     INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    Modified            TEXT,
    ModifiedByUserID    INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT
);

CREATE TABLE SEC_SubModule (
    SubModuleID         INTEGER PRIMARY KEY AUTOINCREMENT,
    ModuleID            INTEGER NOT NULL
                                REFERENCES SEC_Module(ModuleID) ON DELETE RESTRICT,
    SubModuleKey        TEXT    NOT NULL UNIQUE COLLATE NOCASE,
    Label               TEXT    NOT NULL,
    SortOrder           INTEGER NOT NULL DEFAULT 0,
    IsActive            INTEGER NOT NULL DEFAULT 1
                                CHECK (IsActive IN (0,1)),
    Created             TEXT    NOT NULL DEFAULT (datetime('now')),
    CreatedByUserID     INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    Modified            TEXT,
    ModifiedByUserID    INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT
);

CREATE TABLE SEC_Page (
    PageID              INTEGER PRIMARY KEY AUTOINCREMENT,
    SubModuleID         INTEGER NOT NULL
                                REFERENCES SEC_SubModule(SubModuleID) ON DELETE RESTRICT,
    PageName            TEXT    NOT NULL UNIQUE COLLATE NOCASE,
    PageNo              INTEGER NOT NULL UNIQUE,
    PageURL             TEXT,
    Description         TEXT,
    IsActive            INTEGER NOT NULL DEFAULT 1
                                CHECK (IsActive IN (0,1)),
    Created             TEXT    NOT NULL DEFAULT (datetime('now')),
    CreatedByUserID     INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    Modified            TEXT,
    ModifiedByUserID    INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT
);

-- ---- 3c. Operations Master ------------------------------------
-- Standard : SelectPage, Insert, Update, Delete, SelectPK,
--            SelectView, SelectComboBox, SelectForExport
-- Custom   : SelectMenuPermissionByUserID, SelectAllPermissions, etc.

CREATE TABLE SEC_Operation (
    OperationID         INTEGER PRIMARY KEY AUTOINCREMENT,
    OperationKey        TEXT    NOT NULL UNIQUE COLLATE NOCASE,
    Label               TEXT    NOT NULL,
    SortOrder           INTEGER NOT NULL DEFAULT 0,
    IsActive            INTEGER NOT NULL DEFAULT 1
                                CHECK (IsActive IN (0,1)),
    Created             TEXT    NOT NULL DEFAULT (datetime('now')),
    CreatedByUserID     INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    Modified            TEXT,
    ModifiedByUserID    INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT
);

-- ---- 3d. Page to Operation Mapping ----------------------------
-- Defines WHICH operations are supported on WHICH page.

CREATE TABLE SEC_PageOperation (
    PageOperationID     INTEGER PRIMARY KEY AUTOINCREMENT,
    PageID              INTEGER NOT NULL
                                REFERENCES SEC_Page(PageID) ON DELETE RESTRICT,
    OperationID         INTEGER NOT NULL
                                REFERENCES SEC_Operation(OperationID) ON DELETE RESTRICT,
    IsActive            INTEGER NOT NULL DEFAULT 1
                                CHECK (IsActive IN (0,1)),
    Created             TEXT    NOT NULL DEFAULT (datetime('now')),
    CreatedByUserID     INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    Modified            TEXT,
    ModifiedByUserID    INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    UNIQUE (PageID, OperationID)
);

-- ---- 3e. Role to Page Access ----------------------------------
-- Defines WHICH roles can ACCESS (see) WHICH pages.

CREATE TABLE SEC_RolePage (
    RolePageID          INTEGER PRIMARY KEY AUTOINCREMENT,
    RoleID              INTEGER NOT NULL
                                REFERENCES SEC_Role(RoleID) ON DELETE RESTRICT,
    PageID              INTEGER NOT NULL
                                REFERENCES SEC_Page(PageID) ON DELETE RESTRICT,
    IsActive            INTEGER NOT NULL DEFAULT 1
                                CHECK (IsActive IN (0,1)),
    Created             TEXT    NOT NULL DEFAULT (datetime('now')),
    CreatedByUserID     INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    Modified            TEXT,
    ModifiedByUserID    INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    UNIQUE (RoleID, PageID)
);

-- ---- 3f. Role + Page + Operation Permission -------------------
-- Defines WHICH roles can perform WHICH operation on WHICH page.
-- IsAllowed = 1 (allowed) | 0 (explicitly denied)

CREATE TABLE SEC_RolePageOperation (
    RolePageOperationID INTEGER PRIMARY KEY AUTOINCREMENT,
    RoleID              INTEGER NOT NULL
                                REFERENCES SEC_Role(RoleID) ON DELETE RESTRICT,
    PageID              INTEGER NOT NULL
                                REFERENCES SEC_Page(PageID) ON DELETE RESTRICT,
    OperationID         INTEGER NOT NULL
                                REFERENCES SEC_Operation(OperationID) ON DELETE RESTRICT,
    IsAllowed           INTEGER NOT NULL DEFAULT 1
                                CHECK (IsAllowed IN (0,1)),
    Created             TEXT    NOT NULL DEFAULT (datetime('now')),
    CreatedByUserID     INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    Modified            TEXT,
    ModifiedByUserID    INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    UNIQUE (RoleID, PageID, OperationID)
);

-- ---- 3g. Navigation Sidebar Menu ------------------------------
-- Sidebar items are shown only when the logged-in role has
-- a matching active SEC_RolePage row for this menu's PageID.

CREATE TABLE SEC_Menu (
    MenuID              INTEGER PRIMARY KEY AUTOINCREMENT,
    ModuleID            INTEGER
                                REFERENCES SEC_Module(ModuleID) ON DELETE RESTRICT,
    SubModuleID         INTEGER
                                REFERENCES SEC_SubModule(SubModuleID) ON DELETE RESTRICT,
    ParentMenuID        INTEGER
                                REFERENCES SEC_Menu(MenuID) ON DELETE RESTRICT,
    PageID              INTEGER
                                REFERENCES SEC_Page(PageID) ON DELETE RESTRICT,
    MenuName            TEXT    NOT NULL UNIQUE COLLATE NOCASE,
    MenuNo              INTEGER UNIQUE,
    DisplayName         TEXT    NOT NULL,
    IconClassName       TEXT,
    Sequence            INTEGER NOT NULL DEFAULT 0,
    IsActive            INTEGER NOT NULL DEFAULT 1
                                CHECK (IsActive IN (0,1)),
    IsDeveloperMenu     INTEGER NOT NULL DEFAULT 0
                                CHECK (IsDeveloperMenu IN (0,1)),
    IsExternalURL       INTEGER NOT NULL DEFAULT 0
                                CHECK (IsExternalURL IN (0,1)),
    IsForMobileApp      INTEGER NOT NULL DEFAULT 0
                                CHECK (IsForMobileApp IN (0,1)),
    Description         TEXT,
    Created             TEXT    NOT NULL DEFAULT (datetime('now')),
    CreatedByUserID     INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    Modified            TEXT,
    ModifiedByUserID    INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT
);

-- =============================================================
-- 4. MNU_  :  MULTILINGUAL MENU, VARIANTS & RECIPES (7 Tables)
-- =============================================================

CREATE TABLE MNU_Category (
    CategoryID          INTEGER PRIMARY KEY AUTOINCREMENT,
    ClientID            INTEGER NOT NULL
                                REFERENCES SHP_Client(ClientID) ON DELETE RESTRICT,
    Emoji               TEXT,
    SortOrder           INTEGER NOT NULL DEFAULT 0,
    IsActive            INTEGER NOT NULL DEFAULT 1
                                CHECK (IsActive IN (0,1)),
    Created             TEXT    NOT NULL DEFAULT (datetime('now')),
    CreatedByUserID     INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    Modified            TEXT,
    ModifiedByUserID    INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    UNIQUE (CategoryID, ClientID)
);

CREATE TABLE MNU_CategoryTranslation (
    CategoryTranslationID   INTEGER PRIMARY KEY AUTOINCREMENT,
    CategoryID              INTEGER NOT NULL
                                    REFERENCES MNU_Category(CategoryID) ON DELETE CASCADE,
    LanguageCode            TEXT    NOT NULL
                                    REFERENCES LOC_Language(LanguageCode) ON DELETE RESTRICT,
    Name                    TEXT    NOT NULL,
    Created                 TEXT    NOT NULL DEFAULT (datetime('now')),
    CreatedByUserID         INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    Modified                TEXT,
    ModifiedByUserID        INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    UNIQUE (CategoryID, LanguageCode)
);

CREATE TABLE MNU_Item (
    ItemID              INTEGER PRIMARY KEY AUTOINCREMENT,
    ClientID            INTEGER NOT NULL,
    CategoryID          INTEGER NOT NULL,
    Price               REAL    NOT NULL CHECK (Price >= 0),
    PrepTime            TEXT,
    IsJain              INTEGER NOT NULL DEFAULT 0 CHECK (IsJain IN (0,1)),
    IsBestseller        INTEGER NOT NULL DEFAULT 0 CHECK (IsBestseller IN (0,1)),
    IsSpicy             INTEGER NOT NULL DEFAULT 0 CHECK (IsSpicy IN (0,1)),
    ImgURL              TEXT,
    IsAvailable         INTEGER NOT NULL DEFAULT 1 CHECK (IsAvailable IN (0,1)),
    IsActive            INTEGER NOT NULL DEFAULT 1 CHECK (IsActive IN (0,1)),
    SortOrder           INTEGER NOT NULL DEFAULT 0,
    Created             TEXT    NOT NULL DEFAULT (datetime('now')),
    CreatedByUserID     INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    Modified            TEXT,
    ModifiedByUserID    INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    FOREIGN KEY (CategoryID, ClientID) REFERENCES MNU_Category(CategoryID, ClientID) ON DELETE RESTRICT,
    UNIQUE (ItemID, ClientID)
);

CREATE TABLE MNU_ItemTranslation (
    ItemTranslationID   INTEGER PRIMARY KEY AUTOINCREMENT,
    ItemID              INTEGER NOT NULL
                                REFERENCES MNU_Item(ItemID) ON DELETE CASCADE,
    LanguageCode        TEXT    NOT NULL
                                REFERENCES LOC_Language(LanguageCode) ON DELETE RESTRICT,
    Name                TEXT    NOT NULL,
    ShortDesc           TEXT,
    FullDesc            TEXT,
    Created             TEXT    NOT NULL DEFAULT (datetime('now')),
    CreatedByUserID     INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    Modified            TEXT,
    ModifiedByUserID    INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    UNIQUE (ItemID, LanguageCode)
);

CREATE TABLE MNU_ItemVariant (
    VariantID           INTEGER PRIMARY KEY AUTOINCREMENT,
    ClientID            INTEGER NOT NULL,
    ItemID              INTEGER NOT NULL,
    Price               REAL    NOT NULL CHECK (Price >= 0),
    PortionMultiplier   REAL    NOT NULL DEFAULT 1.0 CHECK (PortionMultiplier > 0),
    SortOrder           INTEGER NOT NULL DEFAULT 0,
    IsActive            INTEGER NOT NULL DEFAULT 1 CHECK (IsActive IN (0,1)),
    Created             TEXT    NOT NULL DEFAULT (datetime('now')),
    CreatedByUserID     INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    Modified            TEXT,
    ModifiedByUserID    INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    FOREIGN KEY (ItemID, ClientID) REFERENCES MNU_Item(ItemID, ClientID) ON DELETE RESTRICT,
    UNIQUE (VariantID, ClientID)
);

CREATE TABLE MNU_ItemVariantTranslation (
    VariantTranslationID    INTEGER PRIMARY KEY AUTOINCREMENT,
    VariantID               INTEGER NOT NULL
                                    REFERENCES MNU_ItemVariant(VariantID) ON DELETE CASCADE,
    LanguageCode            TEXT    NOT NULL
                                    REFERENCES LOC_Language(LanguageCode) ON DELETE RESTRICT,
    Label                   TEXT    NOT NULL,
    Created                 TEXT    NOT NULL DEFAULT (datetime('now')),
    CreatedByUserID         INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    Modified                TEXT,
    ModifiedByUserID        INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    UNIQUE (VariantID, LanguageCode)
);

-- Req #5 : Recipe Mapping
-- VariantID NULL = base recipe (scaled by PortionMultiplier at deduction time)
-- VariantID SET  = variant-specific ingredient override

CREATE TABLE MNU_ItemIngredient (
    ItemIngredientID    INTEGER PRIMARY KEY AUTOINCREMENT,
    ClientID            INTEGER NOT NULL,
    ItemID              INTEGER NOT NULL,
    VariantID           INTEGER,
    IngredientID        INTEGER NOT NULL,
    QuantityRequired    REAL    NOT NULL CHECK (QuantityRequired > 0),
    ShowOnMenu          INTEGER NOT NULL DEFAULT 1 CHECK (ShowOnMenu IN (0,1)),
    Created             TEXT    NOT NULL DEFAULT (datetime('now')),
    CreatedByUserID     INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    Modified            TEXT,
    ModifiedByUserID    INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    FOREIGN KEY (ItemID, ClientID)       REFERENCES MNU_Item(ItemID, ClientID) ON DELETE CASCADE,
    FOREIGN KEY (IngredientID, ClientID) REFERENCES INV_Ingredient(IngredientID, ClientID) ON DELETE RESTRICT,
    FOREIGN KEY (VariantID, ClientID)    REFERENCES MNU_ItemVariant(VariantID, ClientID) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX uq_item_ing_base ON MNU_ItemIngredient(ItemID, IngredientID)
    WHERE VariantID IS NULL;
CREATE UNIQUE INDEX uq_item_ing_var  ON MNU_ItemIngredient(ItemID, IngredientID, VariantID)
    WHERE VariantID IS NOT NULL;

-- =============================================================
-- 5. INV_  :  INVENTORY, STOCK & LEDGER (3 Tables)
-- =============================================================

CREATE TABLE INV_Ingredient (
    IngredientID        INTEGER PRIMARY KEY AUTOINCREMENT,
    ClientID            INTEGER NOT NULL
                                REFERENCES SHP_Client(ClientID) ON DELETE RESTRICT,
    Unit                TEXT    NOT NULL
                                CHECK (Unit IN ('g','kg','ml','L','pcs')),
    CurrentStock        REAL    NOT NULL DEFAULT 0,
    MinThreshold        REAL    NOT NULL DEFAULT 0 CHECK (MinThreshold >= 0),
    AvgCostPerUnit      REAL    NOT NULL DEFAULT 0 CHECK (AvgCostPerUnit >= 0),
    IsActive            INTEGER NOT NULL DEFAULT 1 CHECK (IsActive IN (0,1)),
    Created             TEXT    NOT NULL DEFAULT (datetime('now')),
    CreatedByUserID     INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    Modified            TEXT,
    ModifiedByUserID    INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    UNIQUE (IngredientID, ClientID)
);

CREATE TABLE INV_IngredientTranslation (
    IngredientTranslationID INTEGER PRIMARY KEY AUTOINCREMENT,
    IngredientID            INTEGER NOT NULL
                                    REFERENCES INV_Ingredient(IngredientID) ON DELETE CASCADE,
    LanguageCode            TEXT    NOT NULL
                                    REFERENCES LOC_Language(LanguageCode) ON DELETE RESTRICT,
    Name                    TEXT    NOT NULL,
    Created                 TEXT    NOT NULL DEFAULT (datetime('now')),
    CreatedByUserID         INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    Modified                TEXT,
    ModifiedByUserID        INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    UNIQUE (IngredientID, LanguageCode)
);

CREATE TABLE INV_StockTransaction (
    TransactionID       INTEGER PRIMARY KEY AUTOINCREMENT,
    ClientID            INTEGER NOT NULL,
    IngredientID        INTEGER NOT NULL,
    TransactionDate     TEXT    NOT NULL,
    ChangeQty           REAL    NOT NULL CHECK (ChangeQty != 0),
    Reason              TEXT    NOT NULL
                                CHECK (Reason IN ('order_deduction','order_restore','restock','wastage','adjustment')),
    UnitCost            REAL    NOT NULL DEFAULT 0 CHECK (UnitCost >= 0),
    ReferenceOrderID    INTEGER,
    Notes               TEXT,
    Created             TEXT    NOT NULL DEFAULT (datetime('now')),
    CreatedByUserID     INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    Modified            TEXT,
    ModifiedByUserID    INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    FOREIGN KEY (IngredientID, ClientID)     REFERENCES INV_Ingredient(IngredientID, ClientID) ON DELETE RESTRICT,
    FOREIGN KEY (ReferenceOrderID, ClientID) REFERENCES ORD_Order(OrderID, ClientID) ON DELETE RESTRICT
);

-- =============================================================
-- 6. ORD_  :  CUSTOMER ORDERS - ZERO CUSTOMER PII (2 Tables)
-- =============================================================

CREATE TABLE ORD_Order (
    OrderID             INTEGER PRIMARY KEY AUTOINCREMENT,
    ClientID            INTEGER NOT NULL
                                REFERENCES SHP_Client(ClientID) ON DELETE RESTRICT,
    OrderDate           TEXT    NOT NULL,
    OrderNumber         TEXT    NOT NULL,
    OrderStatus         TEXT    NOT NULL DEFAULT 'pending'
                                CHECK (OrderStatus IN ('pending','preparing','completed','cancelled')),
    PaymentMode         TEXT    NOT NULL DEFAULT 'unpaid'
                                CHECK (PaymentMode IN ('cash','upi','card','unpaid')),
    Subtotal            REAL    NOT NULL CHECK (Subtotal >= 0),
    DiscountSource      TEXT    NOT NULL DEFAULT 'none'
                                CHECK (DiscountSource IN ('none','repeat','festival','both')),
    DiscountAmount      REAL    NOT NULL DEFAULT 0 CHECK (DiscountAmount >= 0),
    TotalAmount         REAL    NOT NULL CHECK (TotalAmount >= 0),
    IsRepeatCustomer    INTEGER NOT NULL DEFAULT 0 CHECK (IsRepeatCustomer IN (0,1)),
    StockDeducted       INTEGER NOT NULL DEFAULT 0 CHECK (StockDeducted IN (0,1)),
    LanguageCode        TEXT    NOT NULL
                                REFERENCES LOC_Language(LanguageCode) ON DELETE RESTRICT,
    TableOrNote         TEXT,
    CompletedByUserID   INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    CompletedAt         TEXT,
    Created             TEXT    NOT NULL DEFAULT (datetime('now')),
    CreatedByUserID     INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    Modified            TEXT,
    ModifiedByUserID    INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    UNIQUE (ClientID, OrderDate, OrderNumber),
    UNIQUE (OrderID, ClientID)
);

CREATE TABLE ORD_OrderItem (
    OrderItemID         INTEGER PRIMARY KEY AUTOINCREMENT,
    ClientID            INTEGER NOT NULL,
    OrderID             INTEGER NOT NULL,
    ItemID              INTEGER NOT NULL,
    VariantID           INTEGER,
    ItemName            TEXT    NOT NULL,
    VariantLabel        TEXT,
    Quantity            INTEGER NOT NULL CHECK (Quantity > 0),
    UnitPrice           REAL    NOT NULL CHECK (UnitPrice >= 0),
    LineTotal           REAL    NOT NULL CHECK (LineTotal >= 0),
    Created             TEXT    NOT NULL DEFAULT (datetime('now')),
    CreatedByUserID     INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    Modified            TEXT,
    ModifiedByUserID    INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    FOREIGN KEY (OrderID, ClientID)   REFERENCES ORD_Order(OrderID, ClientID) ON DELETE CASCADE,
    FOREIGN KEY (ItemID, ClientID)    REFERENCES MNU_Item(ItemID, ClientID) ON DELETE RESTRICT,
    FOREIGN KEY (VariantID, ClientID) REFERENCES MNU_ItemVariant(VariantID, ClientID) ON DELETE RESTRICT
);

-- =============================================================
-- 7. EXP_  :  EXPENSES & PROFIT REPORTING (1 Table)
-- =============================================================

CREATE TABLE EXP_Expense (
    ExpenseID           INTEGER PRIMARY KEY AUTOINCREMENT,
    ClientID            INTEGER NOT NULL
                                REFERENCES SHP_Client(ClientID) ON DELETE RESTRICT,
    Title               TEXT    NOT NULL,
    Category            TEXT    NOT NULL
                                CHECK (Category IN ('raw_material','utilities','packaging','staff','other')),
    PaymentMode         TEXT    NOT NULL
                                CHECK (PaymentMode IN ('cash','upi','card','bank')),
    Amount              REAL    NOT NULL CHECK (Amount > 0),
    ExpenseDate         TEXT    NOT NULL,
    StockTransactionID  INTEGER REFERENCES INV_StockTransaction(TransactionID) ON DELETE RESTRICT,
    Notes               TEXT,
    Created             TEXT    NOT NULL DEFAULT (datetime('now')),
    CreatedByUserID     INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT,
    Modified            TEXT,
    ModifiedByUserID    INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT
);

-- =============================================================
-- INDEXES - MULTI-CLIENT, RBAC & REPORTING PERFORMANCE
-- =============================================================

-- SHP
CREATE INDEX idx_client_active          ON SHP_Client(IsActive);
CREATE INDEX idx_client_lang            ON SHP_ClientLanguage(ClientID, SortOrder);

-- SEC
CREATE INDEX idx_user_client            ON SEC_User(ClientID);
CREATE INDEX idx_userrole_role          ON SEC_UserRole(RoleID);
CREATE INDEX idx_submodule_module       ON SEC_SubModule(ModuleID);
CREATE INDEX idx_page_submodule         ON SEC_Page(SubModuleID);
CREATE INDEX idx_pageoperation_page     ON SEC_PageOperation(PageID);
CREATE INDEX idx_pageoperation_op       ON SEC_PageOperation(OperationID);
CREATE INDEX idx_rolepage_role          ON SEC_RolePage(RoleID);
CREATE INDEX idx_rolepage_page          ON SEC_RolePage(PageID);
CREATE INDEX idx_rolepageop_role_page   ON SEC_RolePageOperation(RoleID, PageID);
CREATE INDEX idx_menu_module            ON SEC_Menu(ModuleID, Sequence);
CREATE INDEX idx_menu_parent            ON SEC_Menu(ParentMenuID);

-- MNU
CREATE INDEX idx_category_client        ON MNU_Category(ClientID, IsActive, SortOrder);
CREATE INDEX idx_item_client_cat        ON MNU_Item(ClientID, CategoryID, IsActive, SortOrder);
CREATE INDEX idx_variant_item           ON MNU_ItemVariant(ItemID, IsActive, SortOrder);

-- INV
CREATE INDEX idx_ingredient_client      ON INV_Ingredient(ClientID, IsActive, CurrentStock);
CREATE INDEX idx_stocktx_client_date    ON INV_StockTransaction(ClientID, TransactionDate, Reason);
CREATE INDEX idx_stocktx_order          ON INV_StockTransaction(ReferenceOrderID);

-- ORD
CREATE INDEX idx_order_client_status    ON ORD_Order(ClientID, OrderDate, OrderStatus);
CREATE INDEX idx_orderitem_order        ON ORD_OrderItem(OrderID);

-- EXP
CREATE INDEX idx_expense_client_date    ON EXP_Expense(ClientID, ExpenseDate, Category);
