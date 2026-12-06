# Contributing to Wishdeck

Thank you for helping improve Wishdeck! Please take a moment to review this
guide before opening an issue or pull request.

By participating in this project, you agree to abide by our
[Code of Conduct](CODE_OF_CONDUCT.md).

---

## Local Development Setup

**Prerequisites**
- Node.js **22+** (`npm` included)
- Build tools for native dependencies if installing from scratch (`python3`, `make`, `g++` for `better-sqlite3`)

```bash
git clone https://github.com/TyanColte/wishdeck.git
cd wishdeck
cp .env.example .env
npm ci
npm run dev
```

Visit `http://localhost:3040`.

---

## Verification Requirements

Every pull request should pass all checks cleanly before review:

```bash
npm run typecheck
npm test
npm run lint
```

Optional Docker smoke check:

```bash
docker compose build
```

---

## Architecture & Invariants

When modifying Wishdeck, please preserve these core design principles:

1. **Strict Server-Side Surprise Mode** (`src/lib/wishlist-service.ts`):
   - When an owner views their own list with `surpriseMode` enabled, claim queries must never run and `claimSummary` must remain `null` on serialized responses.
2. **SSRF & Scraper Guardrails** (`src/lib/ssrf.ts`, `src/lib/scraper.ts`, `src/lib/images.ts`):
   - All outbound product scraping and remote image caching must go through `safeFetch` (DNS-pinned socket lookup + IPv4/IPv6 private range blocking + decompressed byte limits).
   - Never add anti-bot/CAPTCHA bypasses; anti-bot storefronts fall back cleanly to client-side bookmarklet metadata or manual photo upload/clipboard paste.
3. **Per-Account Theme Isolation** (`src/lib/db.ts`, `src/components/ThemeProvider.tsx`):
   - Authenticated users store `theme_mode` and `theme_accent` in SQLite (`users` table), never in session cookies or cross-account browser storage.
4. **SQLite Schema Evolution** (`src/lib/db.ts`):
   - Whenever modifying tables or indexes in `initSchema()`, increment `SCHEMA_VERSION` and include an idempotent column/index check (`PRAGMA table_info(...)` / `IF NOT EXISTS`) so existing self-hosted databases upgrade safely.
5. **Input Validation & Security Headers** (`src/lib/http.ts`, `next.config.ts`):
   - Validate numeric quantities with `parsePositiveInt`, apply `checkRateLimit` on sensitive mutations, and keep CSP/header policies strict.

---

## Submitting a Pull Request

1. Fork the repository and create a topic branch from `main` (e.g., `fix/scraper-price-parsing` or `feat/compact-print-view`).
2. Keep commits focused and well-scoped, with clear commit messages.
3. Add or update unit/integration tests under `tests/` for bug fixes or new behavior.
4. Run `npm run typecheck`, `npm test`, and `npm run lint` locally.
5. Open a PR targeting `main` and fill out `.github/PULL_REQUEST_TEMPLATE.md`.

For security issues, please **do not** open a public issue or PR — see [SECURITY.md](SECURITY.md).
