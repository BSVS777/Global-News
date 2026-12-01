# GlobalNews - Bold Editorial redesign (feature document)

Objective: restyle every existing EJS view to the "Bold Editorial" design system. Keep all features, routes, HTTP contracts, auth, paywall, models, schema, validators and business rules unchanged.
Design source (outside repo): `C:\Users\uyv31\Downloads\Proyecto_BD\design` (DESIGN.md, CLAUDE.design.md, design-tokens.css, reference.html, references/*.webp). Visual reference = `reference.html`.
Branch: `feature/bold-editorial` (from `feature/globalnews`). Delivery strategy: ask-on-risk; forecast ~2000 authored changed lines -> chain strategy (stacked-to-main | feature-branch-chain) still to be asked before any PR; push/PR/merge stay the user's decisions.
TDD: enabled (source: session config "Strict TDD Mode"). Runner: `npx vitest run` (vitest + supertest + pg-mem). Baseline: 22 files, 371/371 pass.
Environment: `gentle-ai` CLI not installed (no RDD/assessment, no CodeGraph index). Playwright via `playwright-core` + Edge (`C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`), demo server `npm run demo` (pg-mem, port 3000; creds in odd/tasks/globalnews.md).

## Decisions (writers must follow)
- No new frameworks/deps. Bootstrap 5 CDN stays (forms/admin use it) but is overridden through tokens; all custom styles centralized in `src/public/css/theme.css` (tokens first, then base, layout, components, per-area sections). No duplicated hex values outside the token block.
- Fonts: system stack only (Arial / Arial Black / Georgia for long article body). Remove the Google Fonts links (design forbids CDN fonts without authorization).
- Radius 0, no gradients/shadows/glass, tags rectangular, tilt <= 3deg only on decorative accents (never on news titles or forms).
- Light theme default + dark theme via `data-theme="dark"` on `<html>` (small `src/public/js/theme.js`, localStorage + prefers-color-scheme, toggle in masthead with aria-pressed). Also set Bootstrap `data-bs-theme` for consistency.
- Official logo kept (`partials/brand.ejs`, `logo-light.svg` on the black masthead). The yellow tilted wordmark of the prototype is NOT adopted without authorization.
- Home: feature block (1 large + 2 secondary) only on unfiltered page 1 (first 3 items of the page); grid shows the rest of the page, so nothing is duplicated or dropped; with search/category/page>1 show results only. No controller/model change.
- Category colour tags are derived in the view from the real category name/id via a small partial/helper; no new data, no demo text.
- No-image cards: CSS/typographic category cover (never broken-image icon).
- Premium: explicit tag, paywall unchanged (server-side), no restricted content in HTML.
- Ads: visibly labelled "Publicidad". Widgets (weather/FX) keep JS, states and geolocation.
- Accessibility: skip link, visible focus, AA contrast in both themes, reduced motion, 44px targets, no overflow at 320px.

## Tasks
- [x] R1 Foundation: tokens + base CSS, masthead/navbar, edition bar, footer, flash, theme toggle, remove Google Fonts (route: delegated; trigger: writer)
- [x] R2 Home/listing: intro+search, category bar, feature block, news cards, widgets panels, premium panel, ad block, pagination, empty state (route: delegated; trigger: writer) - commit 5330446
- [x] R3 Public content views: news-detail, premium-required, plans, login, register, error (route: delegated; trigger: writer) - commit 4cf0f3c
- [ ] R4 Advertiser + admin views: ads/*, admin/* (route: delegated; trigger: writer)
- [ ] R5 Visual verification (Playwright, 1440/768/390/320, light+dark), fixes, final checks (route: delegated; trigger: per-action worker)

## Progress / evidence
- R1 done in commit 4e48de6 (route: delegated writer). RED: 33 of 46 new tests failed before implementation (layout.test.ts, designSystem.test.ts); GREEN: 23 files, 407/407 pass (371 baseline + 36 new); `npx tsc --noEmit` and `npm run build` clean.
- R1 visual check (Edge, light+dark, 1440/390; plus 320/1000/1200/1280): no horizontal overflow, masthead on one row from 1200px for every role, skip link first focusable, theme toggle persists across reload. Screenshots kept outside the repo.
- R1 decisions: navbar breakpoint xl (1200px); account area (theme toggle + login/logout) outside the collapse; masthead not sticky; btn-sm 40px, other buttons 44px; edition date computed server-side in America/Costa_Rica; docs/brand.md kept in Spanish like the rest of that file; `.gn-stripe` is the only gradient (flat bands).
- Handoff to R2: reusable classes `.gn-tag(--blue|green|orange|pink|yellow|red)`, `.gn-eyebrow`, `.gn-stripe`, `.gn-section-title`, `.gn-panel(-title|-body)`, `.gn-btn(--outline|--ink)`, `.gn-article-body`; legacy `.gn-hero`/`.gn-chips`/`.gn-news-card`/`.gn-widget` keep a minimal restyle until R2 recomposes them.
- R2 done in commit 5330446 (route: delegated writer). RED: tests/homeLayout.test.ts, 19 of 21 new tests failed before implementation. GREEN: 24 files, 428/428 pass (407 + 21 new); `npx tsc --noEmit` and `npm run build` clean.
- R2 assertions changed (old markup legitimately replaced): publicNews "placeholder image" test now expects a category cover and no `/img/placeholder.svg`; designSystem gradient test now also allows flat-colour patterns inside `.gn-cover` rules (not only `.gn-stripe`).
- R2 visual check (Edge, demo with 19 news incl. photos, long title, premium, 1 ad; `/`, `/?q=`, `/?category=`, `/?page=2`; 1440/768/390/320; light+dark): no horizontal overflow in all 32 captures, widgets reach data state, focus ring visible on chips, feature button, mini/card titles, current page, geolocate button, premium CTA and ad CTA in both themes. Screenshots kept outside the repo.
- R2 decisions: lead only when no q, no category and the active page link is page 1 (derived in the view from `pageLinks`); premium panel shown when `!user || (role !== 'admin' && plan === 'free')` (inverse of `canReadPremium`); DOM order feed -> sidebar so widgets follow the feed on mobile with no CSS reordering; `partials/pagination.ejs` is shared with admin news list and now renders `.gn-pagination` (Bootstrap `.pagination` mapping removed); `.gn-hero`, `.gn-news-card`, `.badge-ad` and the `.gn-widget .card-header` rules were removed (no other view used them); `.gn-chips`, `.gn-empty`, `.badge-category/-premium` kept for admin/detail views (R3/R4); widgets.js untouched (same classes/data hooks); world category maps to yellow, other unknown categories to a stable id-based palette colour.
- Handoff to R3/R4: reusable `partials/category-tag.ejs` (tag/cover), `partials/premium-tag.ejs`, `.gn-cover--*`, `.gn-tags`, `.gn-meta`, `.gn-premium-panel`, `.gn-page`; legacy `.gn-chips`, `.gn-empty` icon, `.badge-category`, `.badge-premium` still used outside the home.

- R3 done in commit 4cf0f3c (route: delegated writer). RED: tests/contentLayout.test.ts, 20 of 24 new tests failed before implementation (page-header, detail, gate, plans, login/register, error, CSS section). GREEN: 25 files, 452/452 pass (428 + 24 new); `npx tsc --noEmit` and `npm run build` clean.
- R3 assertions changed (old markup legitimately replaced): publicNews "cover image ... placeholder" test now expects the category cover (`gn-cover gn-cover--`) and no `/img/placeholder.svg` on a detail without photo (the controller still passes `cover`, now unused by the view; controllers untouched by decision).
- R3 visual check (Edge, demo with a photo+map+long-title story, free/standard users, `/news/:id` x3, premium as anonymous/free/standard, `/plans` anonymous/free/standard, `/login` and `/register` plain and with errors, 404; 1440/768/390/320; light+dark): scrollWidth == clientWidth in all 120 captures; focus ring (3px, blue light / yellow dark) confirmed on inputs, submit buttons, plan CTAs and keyword tags in both themes; register (free plan) and login (lector) submitted end to end through the real forms. Screenshots kept outside the repo; demo stopped, upload removed, port 3000 free.
- R3 decisions: new `partials/page-header.ejs` (plans, login, register); plans list a derived "Noticias premium: Incluidas/No incluidas" row from the same rule as `canReadPremium` (plan !== free) plus real name/price/summary, no invented benefits; the current plan gets the text label "Tu plan actual" + `aria-current` + outline (no CTA), the others keep `Elegir <plan>` -> /register; login error is form-level (as the controller returns one message) so both fields reference `#login-error`; register field errors get ids `#<field>-error`, password also `#password-hint`; role/plan radios became selectable `.gn-choice` blocks with the same ids/names; map height moved from inline style to `.gn-map`; removed dead CSS `.gn-auth-card`, `.gn-plan-featured`, `.gn-ribbon`, `.gn-article h1`; `.gn-price` stays (used by ads/packages).
- Known, not changed: the 404 message "Resource not found" comes from the server in English (controllers/middleware out of scope).
- Handoff to R4: `partials/page-header.ejs`, `.gn-form`/`.gn-field`/`.gn-form-error`/`.gn-choice` (account-style forms), `.gn-keyword`, `.gn-map-panel`; legacy `.gn-chips`, `.gn-empty`, `.gn-empty-icon`, `.badge-category`, `.badge-premium`, `.gn-page-head`, `.gn-price` are still used or kept for admin/ads views.

## Next step
R4 Advertiser + admin views.
