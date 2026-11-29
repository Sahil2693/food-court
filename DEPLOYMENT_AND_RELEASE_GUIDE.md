# Cloudflare Live Deployment & Future Release Guide

Step-by-step guide for deploying **Multi-Client Digital QR Menu & Stall OS** live on **Cloudflare Workers + Cloudflare D1**, plus a safe checklist for shipping **future releases** without losing live client, menu, stock, or order data.

---

## Part 1: First-Time Live Deployment (Initial Go-Live)

### 1. Authenticate Wrangler with Cloudflare
Run from the repository root (`D:\Hotel Management System`):
```powershell
npx wrangler login
```
Sign in to your Cloudflare account in the browser and click **Allow**.

---

### 2. Create the Production Cloudflare D1 Database
```powershell
npx wrangler d1 create qrmenu-db
```
Copy the `database_id` UUID printed in the terminal output.

---

### 3. Configure [wrangler.toml](wrangler.toml)
Update [wrangler.toml](wrangler.toml) with your real `database_id` and set production `APP_ENV`:

```toml
name = "qr-menu-system"
main = "api/src/index.ts"
compatibility_date = "2024-11-01"
compatibility_flags = ["nodejs_compat"]

[assets]
directory = "./web/dist"
binding = "ASSETS"
not_found_handling = "single-page-application"

[[d1_databases]]
binding = "DB"
database_name = "qrmenu-db"
database_id = "<PASTE-YOUR-REAL-DATABASE-ID-HERE>"

[vars]
APP_ENV = "production"
```

> **Note:** If you prefer keeping `[vars]` as `"local"` and using `[env.production]`, make sure you also duplicate `[[env.production.d1_databases]]` (`binding = "DB"`, `database_name = "qrmenu-db"`, `database_id = "<UUID>"`) and deploy with `--env production`, because Wrangler environments do not automatically inherit top-level D1 bindings.

---

### 4. Initialize Production D1 Tables & Seed Data
Run **only once** during initial setup (against the `--remote` database):
```powershell
npx wrangler d1 execute qrmenu-db --remote --file=schema.sql
npx wrangler d1 execute qrmenu-db --remote --file=seed.sql
```

This creates all tables, RBAC roles/pages/menus (all 23 menu items including `/super-admin/users`), supported languages (`en`, `gu`, `hi`), initial `SuperAdmin`, and `Twister Potato` (`twister-potato`).

---

### 5. Set the Production `JWT_SECRET`
Generate a strong random 48-character secret and store it in Cloudflare Secrets (never commit production secrets into `wrangler.toml`):

```powershell
# Optional: generate a random 48-char secret in PowerShell
-join ((48..57) + (65..90) + (97..122) | Get-Random -Count 48 | ForEach-Object {[char]$_})

# Save it to Cloudflare Worker secret
npx wrangler secret put JWT_SECRET
```
*(If using `[env.production]`, run `npx wrangler secret put JWT_SECRET --env production`.)*

> **Troubleshooting (`code: 10053 — Binding name 'JWT_SECRET' already in use`):** If the Worker was previously deployed with `JWT_SECRET` inside `[vars]` in [wrangler.toml](wrangler.toml), remove `JWT_SECRET` from `[vars]`, run `npm run deploy` first so Cloudflare clears the plain-text var binding, and then run `npx wrangler secret put JWT_SECRET`. Also ensure `[[d1_databases]]` keeps `binding = "DB"` (because the API reads `c.env.DB`).

---

### 6. Build Frontend & Deploy Live
```powershell
npm run deploy
```
*(Defined in [package.json](package.json): runs `npm run build --workspace=web && npx wrangler deploy`.)*

Wrangler outputs your live URL, e.g.:
`https://qr-menu-system.<your-subdomain>.workers.dev`

*(If using `[env.production]`, run `npm run build:web && npx wrangler deploy --env production`.)*

---

### 7. Immediate Post-Deploy Verification & Security Hardening
1. **Health Check:** Open `https://<your-live-url>/api/health` and verify `"status": "ok"` and `"env": "production"`.
2. **Rotate All Default Seed Passwords Immediately** (seeded from [seed.sql](seed.sql)):
   - `superadmin` / `Admin@123` → Change Password + Recovery Code
   - `twister_owner` / `Twister@123` → Change Password + Recovery Code
   - `twister_staff` / `Staff@123` → Change Password / Reset as needed
3. **Shop Stock, Recipes & Shop QR:**
   - Log in as Shop Owner → **Stock & Inventory** (`/owner/ingredients`) and **Menu & Recipes** (`/owner/items`) to enter live opening stock and map dish recipes.
   - Open **Owner → Shop Settings** or **SuperAdmin → Client Shops** and use **Download / Print Shop QR** (it automatically uses your live domain `/s/twister-potato`).
4. **Custom Domain (Optional):** Cloudflare Dashboard → **Workers & Pages → `qr-menu-system` → Settings → Domains & Routes → Add**.

---

## Part 2: Future Releases & Safe Production Updates

Use this checklist whenever you ship new features, UI changes, bug fixes, or database updates after the app is already live.

> **CRITICAL WARNING:** After initial launch, **NEVER** re-run `seed.sql` or `DROP TABLE` scripts on `--remote`, or you risk overwriting/conflicting with live orders, clients, users, and stock balances.

### A. Pre-Release Checks (Before Touching Production)
1. **Typecheck both workspaces:**
   ```powershell
   npx --workspace=api tsc --noEmit
   npx --workspace=web tsc --noEmit
   ```
2. **Test the full build locally:**
   ```powershell
   npm run build:web
   npx wrangler dev --local
   ```
3. Verify affected portals locally:
   - Customer QR flow (`/s/:slug`)
   - Shop Owner / Staff (`/owner/login` → `/owner/orders`, inventory, reports)
   - SuperAdmin (`/super-admin/clients`, RBAC & dynamic menus)

---

### B. Backup Live D1 Database Before Any Schema/Data Change
Before applying any SQL migration on production:
```powershell
npx wrangler d1 export qrmenu-db --remote --output=backup-before-release.sql
```
*(Keep backups outside git or clean up sensitive exports after verifying the release.)*

---

### C. Applying Database Changes in Future Releases (Migrations)
If a new release adds columns, tables, or new `SEC_Page` / `SEC_Menu` entries:
1. Write an **idempotent migration file** (for example `migrations/YYYY-MM-DD_feature.sql`) using:
   - `CREATE TABLE IF NOT EXISTS ...`
   - `ALTER TABLE ... ADD COLUMN ...`
   - `INSERT OR IGNORE INTO SEC_Page ...` / `SEC_Menu ...` / `SEC_PageOperation ...` / `SEC_RolePage ...`
2. Test the migration against **local D1** first:
   ```powershell
   npx wrangler d1 execute qrmenu-db --local --file=migrations/YYYY-MM-DD_feature.sql
   ```
3. Run the migration against **remote D1** *before* or alongside deploying the updated Worker:
   ```powershell
   npx wrangler d1 execute qrmenu-db --remote --file=migrations/YYYY-MM-DD_feature.sql
   ```

---

### D. Deploy the New Release
1. For frontend + API releases (standard):
   ```powershell
   npm run deploy
   ```
   *(Or `npm run build:web && npx wrangler deploy --env production` if deploying to `env.production`.)*
2. Watch live edge logs during smoke testing:
   ```powershell
   npx wrangler tail
   ```

---

### E. Post-Release Smoke Test Checklist
- [ ] `GET /api/health` returns `200 OK` (`env: "production"`)
- [ ] Customer menu loads cleanly at `/s/twister-potato` (and other active client slugs)
- [ ] Placing a test order works and reflects on `/owner/orders`
- [ ] Completing an order deducts mapped ingredient stock and updates Day-End/Reports
- [ ] SuperAdmin `/api/auth/me` shows all expected dynamic sidebar menus (`/super-admin/clients`, `/super-admin/users`, `/super-admin/menus`, `/super-admin/role-pages`, etc.)
- [ ] No console or Worker errors appear in `npx wrangler tail`

---

### F. Fast Rollback (If Anything Breaks After Deploy)
1. List recent Worker deployments:
   ```powershell
   npx wrangler deployments list
   ```
2. Roll back immediately to the previous working version in Cloudflare Dashboard (**Workers & Pages → `qr-menu-system` → Deployments → Rollback**) or via `npx wrangler rollback`.
3. If a bad SQL migration ran, restore from `backup-before-release.sql` created in Step B.
