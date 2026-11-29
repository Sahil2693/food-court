# Digital QR Menu & Wait-Time Arcade — Complete Website Blueprint

This document is the master specification, client onboarding checklist, technical guide, and deployment manual for launching a fully functional, watermark-free **Bilingual Digital QR Menu & Wait-Time Arcade** website for your first client and scaling it to restaurants and future software products.

---

## 1. Project Overview & Business Vision

* **Product Concept:** A fast, mobile-first, no-app-required web application accessed via a counter/table QR code. It combines a visual bilingual menu with interactive wait-time mini-games.
* **Core Value Proposition for Clients:**
  * **Zero Counter Friction:** Strictly view-only menu—customers browse prices, photos, and Jain options before reaching the counter, without forcing staff to manage online orders.
  * **Instant Bilingual Support:** 1-tap switching between **English (`EN`)** and **Gujarati (`ગુજ`)**.
  * **Wait-Time Engagement:** Keeps families, kids, and groups entertained during rush hours with 4 built-in mini-games.
  * **Organic Growth:** Built-in 1-tap **5★ Google Review** and **Instagram Story Tag** prompts.
* **Long-Term Scaling Vision:**
  * **Phase 1:** Street-food stalls & evening snack counters (free/ad-supported model).
  * **Phase 2:** Cafes & full-service restaurants (custom branding, analytics, premium plans).
  * **Phase 3:** Umbrella technology company housing multiple products (Hospitality/Hotel Management, Event Management Systems, etc.) under one parent brand.

---

## 2. Client Onboarding & Data Collection Checklist

Before building or finalizing the client's live website, collect the following details from the owner:

### A. Business Identity & Operations
- [ ] **Business Name (English):** *(e.g., Shreeji Gola & Snacks)*
- [ ] **Business Name (Gujarati):** *(e.g., શ્રીજી ગોલા એન્ડ સ્નેક્સ)*
- [ ] **Short Tagline (EN & GU):** *(e.g., Authentic Rajkot Gola, Malai Dish & Hot Snacks)*
- [ ] **Logo or 2-Letter Monogram:** *(e.g., `SG`)*
- [ ] **Brand Accent Color Preference:** *(Default: Warm Amber `#D97706`, Berry `#BE185D`, Pure Veg Green `#15803D`)*
- [ ] **Exact Landmark & Address (EN & GU):**
- [ ] **Google Maps Location Link:**
- [ ] **Daily Timings & Open Days:** *(e.g., 5:00 PM – 11:30 PM • Open All Days)*
- [ ] **Accepted Payment Methods:** *(UPI, GPay, PhonePe, Cash, Card)*

### B. Contact, Socials & Trust Badges
- [ ] **Calling Phone Number:**
- [ ] **WhatsApp Number** *(plus default pre-filled greeting message)*
- [ ] **Instagram Handle & Profile URL:**
- [ ] **Direct Google Review Link:** *(from their Google Business Profile)*
- [ ] **3 Hygiene / Quality Trust Badges:** *(e.g., RO Water Ice, 100% Pure Veg, Freshly Made)*

### C. Menu Sheet (Per Category & Item)
Capture clear photos of their existing menu board and verify each item against this structure:

| Field | Required? | Notes |
| :--- | :---: | :--- |
| Category Name (EN & GU) + Emoji | Yes | Keep to 4–6 clean categories |
| Dish Name (EN & GU) | Yes | Exact spelling used at the counter |
| Base Price (`₹`) | Yes | Starting counter price |
| Portion / Variant Rates | Optional | e.g., Regular vs. Full Dish, Extra Cheese |
| Short Description (1 line, EN & GU) | Yes | Shown on the main menu card |
| Full Description (2 lines, EN & GU) | Yes | Shown in the Dish Detail sheet |
| Key Ingredients (3–5 tags, EN & GU) | Yes | Helps reduce staff questions |
| Prep Time Estimate | Optional | e.g., `5–6 mins` |
| Dietary & Highlight Flags | Yes | `jain: true/false`, `bestseller: true/false`, `spicy: true/false` |
| Dish Photo | Yes | Real client photo (preferred) or clean stock image + color fallback |

---

## 3. Client Demo Feedback & Revision Tracker

Use this table right after the demo to log every requested change before finalizing the live version:

| # | Section / Feature | Client's Requested Change | Priority | Status |
| :---: | :--- | :--- | :---: | :---: |
| 1 | Branding / Colors | *e.g., Update logo & stall name* | High | [ ] Pending |
| 2 | Menu Prices / Items | *e.g., Add/remove items, adjust rates* | High | [ ] Pending |
| 3 | Gujarati Translations | *e.g., Verify local dish spellings* | High | [ ] Pending |
| 4 | Photos | *e.g., Replace stock photos with real dish photos* | Medium | [ ] Pending |
| 5 | Links (Maps / Insta / Review) | *e.g., Connect client's actual Google Review link* | High | [ ] Pending |
| 6 | Games / Arcade | *e.g., Keep all 4 games or customize icons* | Low | [ ] Pending |

---

## 4. Website Architecture & Feature Specification

### Technical Stack
* **Format:** Single, self-contained `index.html` file (HTML5 + CSS3 + Vanilla JavaScript).
* **Styling:** Tailwind CSS (via CDN) + minimal custom CSS animations (3D card flips, slide-up sheets, pop-in effects).
* **Typography:** Google Fonts — `Plus Jakarta Sans` (English) + `Noto Sans Gujarati` (Gujarati).
* **Layout:** Mobile-first container (`max-w-[480px]`, centered on desktop, full-bleed on phones).
* **Performance:** Zero backend required, lazy-loaded images with automatic placeholder fallbacks, `localStorage` for game high scores.

### Core Modules

#### 1. Sticky Top Header
* Brand avatar/logo, stall name, and animated green "Open" status dot.
* **Bilingual Pill (`EN | ગુજ`)**: Instantly translates all UI labels, categories, dish details, modals, and games without reloading the page.
* **QR Standee Modal (`QR`)**: Opens a counter standee preview with a 1-tap **Copy Menu Link** button.

#### 2. Tab 1 — Strictly View-Only Digital Menu
* **Hero Section:** Appetizing banner image, location badge, tagline, 3-badge Hygiene Trust Strip, 4-button Quick Action Bar (**Directions, Instagram, WhatsApp, Call**), and a slim teaser banner linking to the Wait-Time Arcade.
* **Must-Try Carousel:** Horizontal swipeable strip highlighting signature/bestseller dishes.
* **Sticky Discovery Bar:**
  * Live search across English names, Gujarati names, ingredients, and `Jain` tags.
  * Quick filter chips: **All**, **Jain Available**, **Under ₹100**, **Bestseller**.
  * Scroll-spy category tabs that highlight automatically as the user scrolls.
* **Dish Cards & Detail Bottom Sheet:** Tapping any dish opens a slide-up detail modal showing full description, prep time, ingredient chips, Jain customization notice, and a **Price & Portion Guide** table.
* **Growth & Info Footer:** 1-tap **5★ Google Review** & **Instagram Tag** card, followed by Landmark, Daily Timings, and Accepted Payments.

#### 3. Tab 2 — Wait-Time Arcade (4 Mini-Experiences)
1. **Chokadi Mindu (Tic-Tac-Toe):** 3×3 grid with **Vs Smart Bot** and **2 Players** modes + live scoreboard.
2. **Snack Match (Memory Game):** 4×4 grid (8 street-food pairs) with move counter, timer, and `localStorage` best score.
3. **Tap the Gola (20s Reflex Game):** Fast-paced tapping game (`🍧 Gola +10`, `🍦 Malai +20`, `🌶️ Chilli -10`) with floating score animations and high-score tracking.
4. **Confused? Pick For Me! (Dish Spinner):** Slot-machine style random dish picker with a **Jain Only** toggle and a direct **View Dish Details** button for the winning dish.

#### 4. Fixed Bottom Navigation
* Strictly **2 tabs only**: **Menu** and **Play Games**.
* Hosted without third-party floating badges/watermarks so bottom controls remain 100% unobstructed.

---

## 5. Fast Customization Guide (Code Structure)

To adapt the master `index.html` template for any new client, update only these 4 areas inside `<script>` and `<header>`:

1. **`I18N` Object (`en` & `gu`):** Update `stallName`, `statusOpen`, `locationShort`, `tagline`, `ftrLandmarkVal`, `ftrTimingVal`, and social handle strings.
2. **Contact & Social Links (HTML):** Update the `href` attributes for Google Maps, Instagram, WhatsApp (`https://wa.me/91XXXXXXXXXX`), Phone (`tel:+91XXXXXXXXXX`), and the `handleGoogleReview()` / `handleInstagramTag()` functions.
3. **`CATEGORIES` Array:** Define the client's category IDs, emojis, and EN/GU titles.
4. **`MENU_ITEMS` Array:** Populate each item's `id`, `category`, `price`, `jain`, `bestseller`, `spicy`, `img`, `en`, and `gu` objects.

---

## 6. Deployment & Hosting Workflow (Cloudflare Pages)

Cloudflare Pages provides free, fast, HTTPS-enabled, **watermark-free** static hosting.

### Step 1: Prepare the `.zip` File Correctly
* Rename the finalized HTML file to exact lowercase **`index.html`**.
* Compress **only `index.html`** directly into a `.zip` file (e.g., `client-name.zip`).
* **Critical Rule (Prevents 404 Errors):** `index.html` must sit at the **root** of the `.zip` file—never inside an extra subfolder.

### Step 2: Initial Deployment
1. Log in to **`dash.cloudflare.com`**.
2. Navigate to **Workers & Pages** → **Create application**.
3. Select **Continue to Pages** (bottom link) → **Drag and drop your files** (**Get started**).
4. Enter a clean lowercase project name (e.g., `client-name`) → **Create project**.
5. Upload `client-name.zip` → tap **Deploy site**.
6. Live URL will be ready at `https://client-name.pages.dev`.

### Step 3: Pushing Client Revisions Later
1. Open the client's project under **Workers & Pages** → **Deployments**.
2. *(On mobile Chrome, enable **Desktop site** if the button is hidden.)*
3. Tap **Create new deployment** → upload the updated `index.zip` → **Save and Deploy**.
4. The live URL and printed QR code stay **identical**—no need to reprint QR standees when prices or items change.

---

## 7. Domain, Scaling & Monetization Roadmap

### A. Single Domain for All Clients
Instead of buying a separate domain per client, purchase **one** parent `.in` domain (₹500–₹900/year) and connect it to Cloudflare Pages (hosting remains ₹0):
* **Path structure:** `yourbrand.in/shreeji-gola`, `yourbrand.in/client-2`
* **Or multi-product subdomains:** `menu.yourbrand.in`, `events.yourbrand.in`

### B. Monetization Path
1. **Stage 1 — Direct Local Sponsors (₹0 Setup Cost):**
   * Keep hosting on free `.pages.dev` or your `.in` domain.
   * Place 1–2 clean, non-intrusive static banner ads from **non-competing local businesses** (gyms, salons, coaching institutes, electronics stores, local events) for a flat monthly fee.
   * *Rule:* Never show a rival food stall's ad on a client's menu.
2. **Stage 2 — Google AdSense (Requires Custom `.in` Domain):**
   * Once you have 8–10 live clients, add a homepage directory plus **About**, **Contact**, and **Privacy Policy** pages to meet AdSense approval requirements.
3. **Stage 3 — Paid Restaurant SaaS Plans:**
   * Offer ad-free custom menus, dedicated analytics (top viewed dishes, scan counts), festive banners, and optional WhatsApp/table ordering for cafes and full-service restaurants.

---

## 8. Final Pre-Launch QA Checklist

Before handing over the QR code to the client, verify every item on a real smartphone over mobile data:

- [ ] Website opens cleanly with zero 404 errors and zero hosting watermarks.
- [ ] `EN | ગુજ` toggle translates every heading, dish, modal, and game cleanly.
- [ ] All dish prices, Jain tags, and portion guides match the client's approved list.
- [ ] Search bar and all 4 quick filters (`All`, `Jain`, `Under ₹100`, `Bestseller`) work accurately.
- [ ] Directions, Instagram, WhatsApp, Call, and Google Review buttons open the client's exact profiles.
- [ ] All 4 Wait-Time Arcade games load smoothly and bottom navigation tabs stay completely clickable.
- [ ] Static QR code is generated for the final live URL and tested with at least 2 different phones (Android & iPhone).