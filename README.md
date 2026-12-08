# Wishdeck

A clean, zero-bloat, self-hosted wishlist web app built with **Next.js 15**, **React 19**, **Tailwind CSS v4**, and **SQLite (`better-sqlite3`)**.

## Features

- **Link Aggregation & Smart Scraping**: Paste any product URL (or share from mobile) to extract titles, prices, store names, and product images via JSON-LD, Open Graph, and retailer fallbacks — with **1-click Fix Match** (`POST /api/items/[id]/refresh`), manual image uploads, clipboard photo paste (`Ctrl+V`), local image caching (preserving existing local assets if remote re-fetch falls back), and direct deep links back to each store.
- **Instant Quick-Add Routing**: Desktop bookmarklet popup, Android PWA Web Share Target (`/share`), and Apple Shortcuts save straight to your pinned default list or automatically to your only / most recently active wishlist without pulling you away from browsing (configurable under `/settings#quick-add`).
- **Grid / List Views, Resize Slider & Reordering**: Switch between cards and compact list rows, adjust Grid card width smoothly with the **Grid Card Size** slider (`180px`–`420px` with container-responsive card density), 2D pointer grab-drag or keyboard arrow-reorder items in **both** Grid and List views, and edit item details inline.
- **Flexible Priority Modes**: Configure each wishlist between **3-Tier Categories** (`Must Have`, `Normal`, `Nice to Have`, all badged across owner and shared views) and **Numerical Ranking (`#1`–`#N`)** driven live by your custom drag order. Switching modes is non-destructive and preserves existing tier tags and custom sort order.
- **Collapsible Grouping & Wishlist Totals**: Group items into collapsible **By Shop** sections (sorting higher-priority items first within each store alongside single-currency store subtotals) or **By Priority** sections (in 3-tier mode) with **Collapse All / Expand All**, plus single-currency wishlist totals (`price × quantity`) across dashboards, public profiles, and list headers.
- **Multi-User & Live Shared Lists**: Multiple users with isolated dashboards, public profiles (`/u/<username>`), secret/unlisted share links (`/s/<slug>`), QR codes, a **Save Live List** button so friends and family stay synced, and per-list **Preferred Shared View** (`No Preference`, `By Priority Category` / `By Numerical Priority`, or `By Store`). Shoppers can still filter and re-sort freely (with a subtle reset notice if switching away from an owner preference, while `No Preference` suppresses `#1`–`#N` rank badges on shared links).
- **Strict Surprise Mode**: Gift givers can reserve (`Intend to Buy`) or mark items `Purchased` (including multi-quantity items and guest claiming without requiring an account). Shoppers see claimed items to prevent duplicates, while the server strips all claim data from the owner unless Surprise Mode is intentionally turned off.
- **Per-Account Themes & Dynamic Favicon**: Saves your Light/Dark/System mode and 7 accent themes (**Cobalt**, **Teal**, **Emerald**, **Indigo**, **Amber**, **Violet**, **Graphite**) directly to your account with zero flash and a theme-matched dynamic SVG browser tab icon.
- **Hardened Self-Hosted Security**: DNS-pinned SSRF protection (`safeFetch` with private IPv4/IPv6 CIDR filtering), HTTP security headers & CSP, `Cache-Control: private, no-store` + `Vary: Cookie` on viewer-scoped API endpoints (preventing Surprise Mode proxy leaks), per-IP/per-user rate limiting (including remote image caching), and optional Authentik / OpenID Connect PKCE login.

---

## Local Development

**Prerequisites:**
- **Node.js 22+** (`npm` included)
- Build tools for native SQLite compilation if installing from scratch (`python3`, `make`, `g++` for `better-sqlite3`)

```bash
cp .env.example .env
npm install
npm run dev
```

Visit `http://localhost:3040`.

### Scripts

- `npm run dev` — Start development server on port `3040`
- `npm run build` — Build standalone production bundle
- `npm run start` — Run production server on port `3040`
- `npm run typecheck` — Run `tsc --noEmit`
- `npm run lint` — Run ESLint
- `npm test` — Run Vitest unit and integration tests

---

## Docker Deployment

### Using Prebuilt GHCR Image

```yaml
services:
  wishdeck:
    image: ghcr.io/tyancolte/wishdeck:latest
    container_name: wishdeck
    restart: unless-stopped
    read_only: true
    tmpfs:
      - /tmp
    cap_drop:
      - ALL
    security_opt:
      - no-new-privileges:true
    mem_limit: 512m
    ports:
      - "3040:3000"
    volumes:
      - ./data:/app/data
    environment:
      DATA_DIR: /app/data
      APP_URL: https://wishdeck.example.com
```

### Building Locally from Source

```bash
cp .env.example .env
docker compose up -d --build
```

- Persistent SQLite data (`wishdeck.db`) and cached/uploaded product thumbnails (`images/`) are stored under `/app/data` (mounted via `./data` or `WISHDECK_DATA`).
- The image runs as non-root UID/GID `1001` (`nextjs`) by default with a read-only root filesystem (`cap_drop: [ALL]`, `no-new-privileges`). If you override `user:` (for example `user: "1000:1000"` to match a host user) or bind-mount a fresh host directory, pre-create `./data/images` owned by that matching UID/GID so `/app/data` is writable.
- Built-in container `HEALTHCHECK` probes `GET /api/health` (returns `{"status":"ok","db":"ok"}`).

### Authentik / OIDC Configuration

1. Create an **OAuth2 / OpenID Provider** in Authentik (or any OIDC IdP) supporting **`authorization_code`** grants and `openid profile email` scopes.
2. Add Redirect URI: `https://<your-domain>/api/auth/oidc/callback`.
3. Set environment variables:
   - `APP_URL=https://<your-domain>`
   - `OIDC_ISSUER=https://auth.example.com/application/o/<app-slug>/`
   - `OIDC_CLIENT_ID=...`
   - `OIDC_CLIENT_SECRET=...`
   - `OIDC_PROVIDER_NAME=Authentik`

Note: Auto-linking an OIDC login to an existing local email account requires the IdP to return `email_verified: true`.

---

## Environment Variables

See [`.env.example`](.env.example) for a starter configuration:

| Variable | Default | Description |
| --- | --- | --- |
| `DATA_DIR` | `./data` (`/app/data` in Docker) | Directory for `wishdeck.db` and `images/` |
| `APP_URL` | `http://localhost:3040` | Public canonical URL used for OIDC callbacks and generated share/shortcut URLs |
| `NEXT_PUBLIC_APP_NAME` | `Wishdeck` | Application branding name in titles and PWA manifest |
| `ALLOW_REGISTRATION` | `true` | Allow new local account sign-ups (`false` disables `/register`) |
| `COOKIE_SECURE` | `auto` | Session/guest `Secure` cookie flag (`true`, `false`, or `auto`) |
| `ALLOWED_DEV_ORIGINS` | — | Optional comma-separated dev origins (e.g., LAN IPs for `next dev`) |
| `OIDC_ISSUER` | — | OpenID Connect issuer URL (enables PKCE SSO login when set with client credentials) |
| `OIDC_CLIENT_ID` | — | OIDC client ID |
| `OIDC_CLIENT_SECRET` | — | OIDC client secret |
| `OIDC_PROVIDER_NAME` | `Authentik` | Display label on the SSO sign-in button |
| `IOS_SHORTCUT_URL` | Built-in iCloud Shortcut | Custom `https://` iCloud Shortcut override for `/tools`, or `none` to hide the 1-tap button |
| `WISHDECK_PORT` | `3040` | Host port used by root `docker-compose.yml` |
| `WISHDECK_DATA` | `./data` | Host data volume path used by root `docker-compose.yml` |

---

## Share Sheets Setup

Once signed in, open **`/tools`** in Wishdeck for:
- **Android PWA** installation and native Share Sheet auto-add
- **Apple Shortcuts** 1-tap iCloud Shortcut installer with Import Questions (or manual silent `POST /api/quick-add` / `/share` setup; `/api/quick-add` accepts `Authorization: Bearer wd_...`, bare `Authorization: wd_...`, or `X-Api-Key: wd_...`)
- **Desktop Bookmarklet** auto-closing popup for one-click saves (including anti-bot stores like Etsy — uses whichever account is signed into that browser)

`/tools` includes a built-in generic Apple iCloud Shortcut link by default. Admins can set `IOS_SHORTCUT_URL` in `.env` to override it with a custom `https://` shortcut URL, or `IOS_SHORTCUT_URL=none` to hide the 1-tap installer.

---

## To-Do (Future State)

- [ ] Support more OAuth/SSO authentication types (Google, Apple, Amazon, Facebook, etc.)
- [ ] Admin GUI (using the existing `admin` user role) for managing instance settings and operations:
  - Configure and test OAuth/OIDC/SSO providers (issuers, client credentials, callback URLs, provider buttons, and account linking rules)
  - Toggle registration & guest-claiming defaults (`ALLOW_REGISTRATION`, invite/approval mode, default wishlist visibility/Surprise Mode policies)
  - Manage users, roles (`admin`/`user`), active sessions, and API tokens (password resets, revoking sessions/tokens, disabling accounts)
  - Customize branding & sharing tools (instance name, default theme/accent, custom `IOS_SHORTCUT_URL` override)
  - Monitor & maintain storage (SQLite DB health/backup download, orphaned image cleanup/storage usage, and scrape/rate-limit diagnostics)

---

## Contributing & Community

- Contributions are welcome! See [CONTRIBUTING.md](CONTRIBUTING.md) and our [Code of Conduct](CODE_OF_CONDUCT.md).
- To report a security issue privately, see [SECURITY.md](SECURITY.md).

## License

Wishdeck is open-source software licensed under the [MIT License](LICENSE).
