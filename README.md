# Wishdeck

A clean, zero-bloat, self-hosted wishlist web app built with **Next.js 15**, **React 19**, **Tailwind CSS v4**, and **SQLite (`better-sqlite3`)**.

## Features

- **Link Aggregation & Smart Scraping**: Paste any product URL (or share from mobile) to extract titles, prices, store names, and product images via JSON-LD, Open Graph, and retailer fallbacks — with local image caching and direct deep links back to each store.
- **Instant Quick-Add Routing**: Desktop bookmarklet popup, Android PWA Web Share Target (`/share`), and Apple Shortcuts save straight to your pinned default list or automatically to your only / most recently active wishlist without pulling you away from browsing (configurable under `/settings#quick-add`).
- **Grid / List Views & Reordering**: Switch between cards and compact list rows, drag-reorder items via pointer or keyboard handles, and use inline quick-edit controls.
- **Multi-User & Live Shared Lists**: Multiple users with isolated dashboards, public profiles (`/u/<username>`), secret/unlisted share links (`/s/<slug>`), QR codes, and a **Save Live List** button so friends and family stay synced.
- **Strict Surprise Mode**: Gift givers can reserve (`Intend to Buy`) or mark items `Purchased` (including multi-quantity items and guest claiming without requiring an account). Shoppers see claimed items to prevent duplicates, while the server strips all claim data from the owner unless Surprise Mode is intentionally turned off.
- **Per-Account Themes & Dynamic Favicon**: Saves your Light/Dark/System mode and 7 accent themes (**Cobalt**, **Teal**, **Emerald**, **Indigo**, **Amber**, **Violet**, **Graphite**) directly to your account with zero flash and a theme-matched dynamic SVG browser tab icon.
- **Hardened Self-Hosted Security**: DNS-pinned SSRF protection (`safeFetch` with private IPv4/IPv6 CIDR filtering), HTTP security headers & CSP, per-IP/per-user rate limiting, and optional Authentik / OpenID Connect PKCE login.

---

## Local Development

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

Persistent SQLite data (`wishdeck.db`) and cached/uploaded product thumbnails (`images/`) are stored under `/app/data` (mounted via `./data` or `WISHDECK_DATA`).

### Authentik / OIDC Configuration

1. Create an **OAuth2 / OpenID Provider** in Authentik (or any OIDC IdP).
2. Add Redirect URI: `https://<your-domain>/api/auth/oidc/callback`.
3. Set environment variables:
   - `APP_URL=https://<your-domain>`
   - `OIDC_ISSUER=https://auth.example.com/application/o/<app-slug>/`
   - `OIDC_CLIENT_ID=...`
   - `OIDC_CLIENT_SECRET=...`
   - `OIDC_PROVIDER_NAME=Authentik`

---

## Share Sheets Setup

Once signed in, open **`/tools`** in Wishdeck for:
- **Android PWA** installation and native Share Sheet auto-add
- **Apple Shortcuts** 1-tap iCloud Shortcut installer with Import Questions (or manual silent `POST /api/quick-add` / `/share` setup)
- **Desktop Bookmarklet** auto-closing popup for one-click saves (including anti-bot stores like Etsy — uses whichever account is signed into that browser)

`/tools` includes a built-in generic Apple iCloud Shortcut link by default. Admins can set `IOS_SHORTCUT_URL` in `.env` to override it with a custom `https://` shortcut URL, or `IOS_SHORTCUT_URL=none` to hide the 1-tap installer.

---

## Contributing & Community

- Contributions are welcome! See [CONTRIBUTING.md](CONTRIBUTING.md) and our [Code of Conduct](CODE_OF_CONDUCT.md).
- To report a security issue privately, see [SECURITY.md](SECURITY.md).

## License

Wishdeck is open-source software licensed under the [MIT License](LICENSE).
