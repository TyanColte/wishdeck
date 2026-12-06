# Security Policy

## Supported Versions

Security fixes are applied to the latest `main` branch and published to the
`latest` container tag (`ghcr.io/tyancolte/wishdeck:latest`).

| Version / Branch | Supported |
| --- | --- |
| `main` / `:latest` | Yes |
| Older commits | No |

---

## Reporting a Vulnerability

If you discover a security vulnerability in Wishdeck, please **do not** open a
public GitHub issue or pull request.

Instead, report it privately via GitHub Security Advisories:

- <https://github.com/TyanColte/wishdeck/security/advisories/new>

Please include:
- A clear description of the issue and affected component or route
- Steps to reproduce or a minimal proof of concept
- Potential impact (e.g., auth bypass, SSRF, Surprise Mode spoiler leak)

You can expect an acknowledgment once the advisory is reviewed, and we will
coordinate a fix before public disclosure.

---

## Security Architecture Notes

- **Outbound Fetching & SSRF Guard (`src/lib/ssrf.ts`)**: All link previews and remote image downloads run through `safeFetch` using dial-time IP validation (`safeLookup`) and strict IPv4/IPv6 private/reserved CIDR filtering, uniform error messages, and shared redirect deadlines.
- **Authentication & Sessions (`src/lib/auth.ts`, `src/lib/oidc.ts`)**: Local passwords use `crypto.scrypt`; optional OIDC uses PKCE + verified email checks (`email_verified === true`) before linking; changing your password revokes other active sessions.
- **Strict Surprise Mode (`src/lib/wishlist-service.ts`)**: Claim rows are withheld at the query layer when the list owner views a Surprise Mode list.
- **Container & HTTP Hardening (`next.config.ts`, `Dockerfile`, `docker-compose.yml`)**: Enforces CSP, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, non-root user execution, read-only root filesystem, `cap_drop: [ALL]`, and `no-new-privileges`.
