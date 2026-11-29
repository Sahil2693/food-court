# Multi-Client Digital QR Menu, Ordering & Stall Management System

A **multi-client, international, database-driven** web platform that combines a **QR Digital Menu & Wait-Time Arcade** for customers with a complete **Live Orders, Recipe-Based Stock, Expense, Day-End & Reporting System** for food stalls, cafes, and restaurants.

---

## 1. Tech Stack (100% Free & Live Ready)

| Layer | Technology | Why |
| :--- | :--- | :--- |
| **Frontend** | **React (Vite + Tailwind CSS)** | Fast mobile-first customer menu + interactive Owner & SuperAdmin dashboards |
| **Backend API** | **Hono (Cloudflare Workers)** | Express-like syntax, ultra-fast edge API, zero cold-start sleep |
| **Database** | **Cloudflare D1 (SQLite)** | Persistent relational DB (5 GB free), zero external DB server needed |
| **Hosting** | **Cloudflare Workers / Pages** | UI + API + DB hosted in one free Cloudflare account (`*.workers.dev` / custom `.in` domain) |

---

## 2. Three Portals & URL Routing

| Route | Who Uses It | Main Capabilities |
| :--- | :--- | :--- |
| **`/s/:slug`** *(e.g. `/s/twister-potato`)* | **Customers** (via single QR code) | Multi-language menu, search/filters, time-gated ordering cart, Repeat & Festival discounts, live order token, Wait-Time Arcade (4 mini-games), Google Review & Instagram links |
| **`/owner`** | **Shop `Owner` & `Staff`** | Login, Forgot/Change Password, Live Orders Queue (`Pending → Preparing → Complete`), Ingredient Stock & Low-Stock Alerts, Menu & Recipe Manager, Expenses, Day-End Summary, Reports |
| **`/super-admin`** | **Platform `SuperAdmin`** (You) | Onboard new clients (`SHP_Client`), pause/activate client shops, create Owner logins, send WhatsApp password-reset links |

---

## 3. Complete Feature Checklist (Blueprint + 15 Core Requirements)

| # | Requirement / Feature | How It Works |
| :---: | :--- | :--- |
| **1** | **Single QR Menu & Ordering** | Customers scan one QR (`/s/:slug`) to browse dishes, portions, Jain flags, and place orders. |
| **2** | **Live Orders List** | Customer orders appear immediately on the shop owner's live queue. |
| **3** | **Order Completion Status** | Owner/Staff updates order status: `pending` → `preparing` → `completed` (or `cancelled`). |
| **4** | **Owner Dashboard** | Shows live active orders, current ingredient stock status, and low-stock warnings in one view. |
| **5** | **Menu Recipe Mapping** | Every dish maps to exact ingredient quantities (e.g., *Sev Tameta Shak* = `Sev` + `Tomato`). Completing an order auto-deducts stock (scaled by portion multiplier). |
| **6** | **Day-End Summary** | Shows **Today's Total Business** (orders, Cash vs. UPI sales, discounts, expenses, net profit) + **Tomorrow's Needed Items** (low stock + usage-forecasted restock list). |
| **7** | **Low-Stock Alerts** | Automatically flags any ingredient where `CurrentStock <= MinThreshold`. |
| **8** | **Menu & Ingredient CRUD** | Owner can add/edit categories, dishes, portion variants, ingredients, recipes, and prices. |
| **9** | **Shop Owner Login (RBAC)** | Secure login backed by `SEC_User`, `SEC_Role`, and `SEC_UserRole` (`SuperAdmin`, `Owner`, `Staff`). |
| **10** | **Time-Based Customer Ordering** | Ordering works only within `OrderStartTime`–`OrderEndTime` on active `OpenDaysJSON` (when `IsOrdersPaused = 0`). Outside shop hours (e.g., morning), customers can still browse the menu as view-only. |
| **11** | **Repeat Customer Detection (Zero DB Storage)** | **No customer personal data or `customers` table exists.** When an order is placed, a signed `HttpOnly` anonymous browser cookie tracks order counts per `ClientID`. |
| **12** | **Change / Forgot Password** | Built-in **Change Password**, self-service **Offline Recovery Code** (`RecoveryCodeHash`), and **Owner/SuperAdmin Reset Link** (`ResetTokenHash`) shareable via WhatsApp—₹0 email service needed. |
| **13** | **Repeat Customer Discount** | Automatically unlocks a configured `%` or flat discount for repeat visitors meeting `RepeatMinOrder`. |
| **14** | **Festival All-Menu Discount** | Owner can toggle a global festival offer (name, `%` or flat amount, optional start/end dates) across the menu. |
| **15** | **All-in-One Reports Screen** | Dedicated reporting tabs for **Orders/Sales**, **Stock/Consumption**, and **Expenses/Net Profit** by date range. |
| **+** | **International Multi-Language** | Customers switch languages on the fly (`en`, `gu`, `hi`, `ar`, etc.) with `ltr`/`rtl` support and automatic fallback to the shop's `DefaultLanguageCode`. |
| **+** | **Wait-Time Arcade** | 4 built-in mini-games (*Chokadi Mindu*, *Snack Match*, *Tap the Gola*, *Confused? Pick For Me!*) keep customers entertained while waiting. |

---

## 4. Database Architecture (`schema.sql` — 21 Tables)

Full SQL definition is in [schema.sql](file:///D:/Hotel%20Management%20System/schema.sql). Tables follow a strict **`PREFIX_PascalCase`** naming convention across 7 modules:

```mermaid
flowchart LR
    LOC["LOC_Language"] --> SHP["SHP_Client / SHP_Settings / SHP_ClientLanguage / SHP_ClientTranslation"]
    SHP --> SEC["SEC_Role / SEC_User / SEC_UserRole"]
    SHP --> MNU["MNU_Category / MNU_Item / MNU_ItemVariant + *_Translation"]
    SHP --> INV["INV_Ingredient / INV_IngredientTranslation"]
    MNU --> REC["MNU_ItemIngredient (Recipes)"]
    INV --> REC
    SHP --> ORD["ORD_Order / ORD_OrderItem"]
    ORD --> TX["INV_StockTransaction"]
    INV --> TX
    TX --> EXP["EXP_Expense"]
```

### Table Reference by Prefix

| Prefix | Tables | Purpose |
| :--- | :--- | :--- |
| **`LOC_`** | `LOC_Language` | Platform-wide language master (`en`, `gu`, `hi`, `ar`, `es`, `ltr`/`rtl`). |
| **`SHP_`** | `SHP_Client`, `SHP_ClientLanguage`, `SHP_Settings`, `SHP_ClientTranslation` | Multi-client tenant registry (`Slug`), enabled languages, currency/timezone, open hours, discounts, and translated branding/address/badges. |
| **`SEC_`** | `SEC_Role`, `SEC_User`, `SEC_UserRole`, `SEC_Module`, `SEC_SubModule`, `SEC_Page`, `SEC_Operation`, `SEC_PageOperation`, `SEC_RolePage`, `SEC_RolePageOperation`, `SEC_Menu` | Full enterprise RBAC: identity, role assignment, Module→SubModule→Page hierarchy, granular Operation permissions (SelectPage, Insert, Update, Delete, SelectPK, SelectView, SelectComboBox, SelectForExport + custom), role-to-page access, role-to-page-to-operation control, and dynamic sidebar navigation menu. |
| **`MNU_`** | `MNU_Category`, `MNU_CategoryTranslation`, `MNU_Item`, `MNU_ItemTranslation`, `MNU_ItemVariant`, `MNU_ItemVariantTranslation`, `MNU_ItemIngredient` | Multilingual categories, dishes, dietary flags (`IsJain`, `IsBestseller`, `IsSpicy`), portion multipliers, and dish-to-ingredient recipe mappings. |
| **`INV_`** | `INV_Ingredient`, `INV_IngredientTranslation`, `INV_StockTransaction` | Raw material inventory (`g`, `kg`, `ml`, `L`, `pcs`), `MinThreshold` alerts, and full stock ledger (`order_deduction`, `order_restore`, `restock`, `wastage`, `adjustment`). |
| **`ORD_`** | `ORD_Order`, `ORD_OrderItem` | Daily token orders (`ORD-001`), status workflow, payment mode, discount tracking, idempotent `StockDeducted` flag, and price/name snapshots. |
| **`EXP_`** | `EXP_Expense` | Daily expenses (`raw_material`, `utilities`, `packaging`, `staff`, `other`) with `PaymentMode` and optional link to `INV_StockTransaction`. |

### Industrial Database Standards Used
1. **Multi-Client Isolation:** Every tenant table includes `ClientID`, and child links (`MNU_Item`, `MNU_ItemVariant`, `MNU_ItemIngredient`, `ORD_OrderItem`, `INV_StockTransaction`) enforce **composite foreign keys `(ParentID, ClientID)`** so Client A can never accidentally reference Client B's records.
2. **True Internationalization (i18n):** Zero hardcoded `*EN` / `*GU` columns. Optional translated text uses `NULL` (not `''`) so `COALESCE(requested_lang, default_lang)` falls back cleanly, and `SHP_Settings` stores `CurrencyCode`, `CurrencySymbol`, and `Timezone` per shop.
3. **Standard 4 Audit Columns on Every Table:**
   - `Created` (`TEXT NOT NULL DEFAULT (datetime('now'))`)
   - `CreatedByUserID` (`INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT`)
   - `Modified` (`TEXT`, starts `NULL`, updated only on `UPDATE`)
   - `ModifiedByUserID` (`INTEGER REFERENCES SEC_User(UserID) ON DELETE RESTRICT`, starts `NULL`)
4. **No Silent Data Loss (`ON DELETE RESTRICT` + Soft Delete):** `ON DELETE SET NULL` is never used. Historical records use `ON DELETE RESTRICT`, while users, dishes, variants, categories, and ingredients are deactivated via `IsActive = 0`.
5. **Timezone-Accurate Reporting:** `ORD_Order.OrderDate`, `INV_StockTransaction.TransactionDate`, and `EXP_Expense.ExpenseDate` store the shop's local `'YYYY-MM-DD'` date so late-night sales (e.g., 12:15 AM IST) never shift to the wrong UTC day.

---

## 5. Key Business Logic Flows

### A. Time-Based Ordering & Discount Calculation
1. Check `SHP_Client.IsActive = 1` and `SHP_Settings.IsOrdersPaused = 0`.
2. Convert current UTC time to `SHP_Settings.Timezone` and check if today's weekday is in `OpenDaysJSON` and current `HH:MM` falls inside `OrderStartTime`..`OrderEndTime` (supports overnight ranges like `18:00`–`01:00`).
3. If outside hours, customer sees the menu in **view-only mode** with ordering disabled.
4. When ordering is open, calculate active **Repeat Customer Discount** (from signed cookie per `ClientID` if `Subtotal >= RepeatMinOrder`) and **Festival Discount** (if within `FestivalStartDate`..`FestivalEndDate`), applying whichever gives the customer the higher savings.

### B. Order Completion & Automatic Stock Deduction
1. Customer submits order → saved as `OrderStatus = 'pending'`, `StockDeducted = 0`.
2. Owner/Staff marks order **`completed`** → if `StockDeducted = 0`:
   - Reads each `ORD_OrderItem`, looks up `MNU_ItemIngredient` (base recipe × `PortionMultiplier`, plus any variant-specific ingredients), multiplies by `Quantity`, subtracts from `INV_Ingredient.CurrentStock`, logs `INV_StockTransaction` (`Reason = 'order_deduction'`), and sets `StockDeducted = 1`.
3. If a completed order is later **`cancelled`** (`StockDeducted = 1`):
   - Reverses the exact `INV_StockTransaction` deduction rows (`Reason = 'order_restore'`) and sets `StockDeducted = 0`.

### C. Role Permissions (`SEC_Role`)

| Capability | `SuperAdmin` | `Owner` | `Staff` |
| :--- | :---: | :---: | :---: |
| Onboard / Pause Clients (`SHP_Client`) | Yes | — | — |
| Live Orders Queue & Complete Status | — | Yes | Yes |
| View Current Stock & Low-Stock Alerts | — | Yes | Yes |
| Edit Menu, Prices, Recipes & Timings | — | Yes | — |
| Restock Stock & Log Expenses | — | Yes | — |
| Configure Repeat & Festival Discounts | — | Yes | — |
| Day-End Revenue & All Reports | — | Yes | — |
| Manage Shop `Staff` & Reset Passwords | Yes *(Owners)* | Yes *(Staff)* | — |

---

## 6. Planned Project Structure & Build Phases

```text
Hotel Management System/
├── schema.sql                  # Verified 21-table Cloudflare D1 schema (Done)
├── seed.sql                    # Phase 1: Languages, roles, demo clients, bilingual menu & recipes
├── README.md                   # Complete architecture & project guide (This file)
├── client_website_blueprint_delivery_guide.md
├── wrangler.toml               # Phase 1: Cloudflare Workers + D1 + Static Assets config
├── api/                        # Phase 2: Hono API (auth, public menu/orders, owner, super-admin, reports)
└── web/                        # Phase 3–4: React + Vite + Tailwind (Customer QR, Owner, SuperAdmin)
```

### Roadmap
- **Phase 1:** `seed.sql` + Wrangler/Hono/React project scaffolding + local D1 initialization.
- **Phase 2:** Hono API routes (RBAC auth, offline password recovery, time-gated orders, zero-PII repeat cookie, recipe stock deduction, day-end & reports).
- **Phase 3:** Customer QR web app (`/s/:slug`) — bilingual menu, cart/checkout, Wait-Time Arcade.
- **Phase 4:** Owner (`/owner`) & SuperAdmin (`/super-admin`) dashboards.
- **Phase 5:** End-to-end verification + Cloudflare live deployment.
