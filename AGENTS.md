# AGENTS.md

Guidance for AI coding agents working in `knowledge-indexer` (product name: **Corpus**).

---

## 1. Project Overview

**Corpus** is a collaborative research knowledge management platform for academics and researchers. Core capabilities:

- **Knowledge Library** — personal library of entries (papers, books, articles, blogs, essays, policy reports) with search, filtering, reading status, and notes
- **Add & Discover** — add papers (Semantic Scholar / arXiv) and books (Open Library), with background enrichment via a processing queue
- **Collections** — personal collections, plus collection invites
- **Bibliography Generation** — APA, MLA, Chicago citation export
- **Freemium Plans** — FREE vs. PRO vs. LIFETIME_PRO tiers

> The research feed, RSS feeds, smart alerts, reading workspace, notifications, public profiles/collections, admin dashboard and cron jobs were removed from the codebase (Nov 2026). Their Prisma models still exist in `schema.prisma`; recover the old code from git history if needed.

---

## 2. Tech Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 14 (App Router) + React 18 + TypeScript (`strict: true`) |
| Database | PostgreSQL via Neon (SSL required) |
| ORM | Prisma 5.22 |
| Auth | NextAuth 4.24 (Google OAuth + Credentials) |
| AI/LLM | Google Gemini (REST, via `src/lib/geminiClient.ts`) |
| Billing | Stripe (used for subscription cleanup on account deletion) |
| Email | Resend 6 |
| Rate Limiting | In-memory (`src/lib/rateLimit.ts`) |
| Validation | Zod 4 |
| Styling | Tailwind CSS 3.4 + CSS variables |
| UI Primitives | `@base-ui/react`, `@radix-ui/react-dialog` |
| Icons | `lucide-react` |
| Markdown/Math | `react-markdown`, `remark-gfm`, `remark-math`, `rehype-katex` |
| Testing | Jest 30 + `@testing-library/jest-dom` |

---

## 3. Folder Structure

```
knowledge-indexer/
├── prisma/
│   ├── schema.prisma          # All models, enums, and indexes — source of truth
│   └── migrations/            # Auto-generated migration history
├── src/
│   ├── app/                   # Next.js App Router — pages and API routes
│   │   ├── layout.tsx         # Root layout (providers, fonts, globals)
│   │   ├── globals.css        # CSS custom properties (design tokens)
│   │   ├── api/               # Route handlers: src/app/api/**/route.ts
│   │   │   ├── auth/          # NextAuth + username/email/password flows
│   │   │   ├── entries/       # CRUD + batch actions
│   │   │   ├── collections/   # Collections, collection entries, invites
│   │   │   ├── add/           # Paper (Semantic Scholar) and book (Open Library) addition
│   │   │   ├── discover/      # arXiv discovery
│   │   │   ├── queue/         # Background enrichment queue
│   │   │   ├── bibliography/  # Citation generation and saving
│   │   │   ├── research/profile/ # Research-interest profile (used by settings)
│   │   │   └── user/          # Profile, password, timezone, deletion, banners
│   │   ├── library/           # Main library page
│   │   ├── add/               # Add entry page
│   │   ├── discover/          # Discover page
│   │   ├── collections/       # Collections dashboard and detail pages
│   │   ├── entries/           # Entry detail pages
│   │   └── account/           # Settings and account-deleted pages
│   ├── components/
│   │   ├── ui/                # Base UI primitives (Button, Card, Input, Dialog, etc.)
│   │   └── AppShell.tsx       # Main authenticated layout (nav, sidebar)
│   ├── lib/                   # Shared server and client utilities
│   │   ├── authOptions.ts     # NextAuth configuration
│   │   ├── session.ts         # getCurrentUserId() helper
│   │   ├── prisma.ts          # Default-exports the retrying Prisma client
│   │   ├── prismaWithRetry.ts # Prisma with retry logic
│   │   ├── validation.ts      # All Zod schemas — reuse before writing new ones
│   │   ├── plans.ts           # Plan limits and feature gate functions
│   │   ├── globalEntryService.ts # Save/deduplicate entries across users
│   │   ├── entryDedup.ts      # DOI/ISBN/URL/content-hash dedup helpers
│   │   ├── entryQueries.ts    # Reusable UserEntry/GlobalEntry query builders
│   │   ├── queueProcessor.ts  # Processes QueueItems (enrichment)
│   │   ├── geminiClient.ts    # Google Gemini REST wrapper (+ cost via geminiPricing.ts)
│   │   ├── arxiv.ts           # arXiv search
│   │   ├── email.ts           # Send emails via Resend
│   │   ├── stripe.ts          # Stripe client
│   │   ├── rateLimit.ts       # In-memory rate limiting
│   │   ├── utils.ts           # cn() class merger + misc helpers
│   │   ├── dateUtils.ts       # Date formatting helpers
│   │   ├── collectionPermissions.ts # Collection RBAC helpers
│   │   └── bibliography.ts    # Citation formatting
│   ├── types/
│   │   ├── entry.ts           # FlatEntry interface (library display)
│   │   └── next-auth.d.ts     # Session type augmentation
│   ├── tests/                 # Jest unit and integration tests
│   └── middleware.ts          # Auth, rate limiting, redirect logic for all requests
├── DESIGN.md                  # Design system — read before any UI change
├── AGENTS.md                  # This file
└── tailwind.config.ts         # Design token definitions
```

---

## 4. Environment Variables

All secrets must come from environment variables — never hardcode.

### Database
| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string (Neon, must include `sslmode=require`) |
| `DIRECT_URL` | Direct connection for Prisma migrations (optional) |

### Authentication
| Variable | Purpose |
|---|---|
| `NEXTAUTH_SECRET` | JWT signing secret — generate with `openssl rand -base64 32` |
| `NEXTAUTH_URL` | App origin, e.g. `https://usecorpus.app` |
| `GOOGLE_CLIENT_ID` | Google OAuth client ID |
| `GOOGLE_CLIENT_SECRET` | Google OAuth client secret |
| `ALLOWED_GOOGLE_EMAIL` | Allowlist a single Google email for dev/testing (optional) |
| `ADMIN_USER_IDS` | Comma-separated user IDs with admin access |

### AI
| Variable | Purpose |
|---|---|
| `GOOGLE_AI_API_KEY` | Google Gemini API key |
| `GEMINI_API_KEY` | Fallback alias for `GOOGLE_AI_API_KEY` |

### External APIs
| Variable | Purpose |
|---|---|
| `SEMANTIC_SCHOLAR_API_KEY` | Semantic Scholar paper search |
| `OPENALEX_API_KEY` | OpenAlex paper search (optional) |
| `YOUTUBE_API_KEY` | YouTube video metadata (optional) |

### Email
| Variable | Purpose |
|---|---|
| `RESEND_API_KEY` | Resend email service |
| `EMAIL_FROM` | Sender address, e.g. `noreply@usecorpus.app` |

### Stripe
| Variable | Purpose |
|---|---|
| `STRIPE_SECRET_KEY` | Stripe secret key (`sk_live_...` or `sk_test_...`) |

### App Config
| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_APP_URL` | Public app URL |
| `CORS_ORIGIN` | Override CORS Allow-Origin header (optional) |

---

## 5. Data Architecture

### Dual-Entry System (important)

The codebase is mid-migration from a single `Entry` model to a split architecture:

- **`GlobalEntry`** — shared, deduplicated metadata stored once per unique piece of content. Deduplicated by DOI, ISBN, canonical URL, or content hash. Tracks aggregate save counts.
- **`UserEntry`** — per-user state: reading status, notes, which collections it belongs to, timestamps. References a `GlobalEntry`.
- **`Entry`** (legacy) — the old monolithic model still referenced in some routes. Being phased out via migration scripts.

When adding new entry-related features, use `UserEntry`/`GlobalEntry` patterns. Use `src/lib/globalEntryService.ts` to save/deduplicate, and `src/lib/entryQueries.ts` for query builders.

### Key Prisma Models

| Model | Purpose |
|---|---|
| `User` | Account with plan, subscription fields, username, profile |
| `GlobalEntry` | Shared deduplicated entry metadata |
| `UserEntry` | Per-user entry state (reading status, notes) |
| `Collection` | Personal, shared, or public collection |
| `CollectionMember` | Member + role for shared collections |
| `UserResearchProfile` | User's research interests (edited in settings) |
| `GeminiApiCall` | Cost tracking for each Gemini API call |
| `QueueItem` | Async background processing queue |

Models for removed features (`WatchQuery`, `AlertContainer`, `CandidatePaper`, `DailyBrief`, `PaperWorkspaceSession`, `Notification`, etc.) remain in the schema but have no application code.

### Key Enums

| Enum | Values |
|---|---|
| `Plan` | `FREE`, `PRO`, `LIFETIME_PRO` |
| `ContentType` | `PAPER`, `BOOK`, `ARTICLE`, `BLOG`, `ESSAY`, `POLICY_REPORT`, `OTHER` |
| `ReadingStatus` | `UNREAD`, `READING`, `READ`, `BACKLOG`, `IN_PROGRESS`, `COMPLETED`, `DROPPED` |
| `CollectionRole` | `VIEWER`, `CONTRIBUTOR`, `ADMIN` |
| `ConnectionStatus` | `PENDING`, `ACCEPTED`, `DECLINED`, `BLOCKED` |

---

## 6. Authentication and Sessions

### Providers
- **Google OAuth** — `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`. Users are upserted on every login (auto-creates username on first login).
- **Credentials** — email + bcryptjs-hashed password (12 rounds). Signup sends a verification email asynchronously.

### JWT Strategy
- 30-day max session age, 24-hour refresh window.
- Session tokens include: `userId`, `plan`, `username`, `emailVerified`, `needsEmailVerification`, `isAdmin`.
- User fields are cached in the JWT and re-read from the DB only at sign-in, on `update()` (`trigger === 'update'`), or every 5 minutes — so the session `plan` can lag the DB briefly. Enforce plan limits server-side from the DB, not from the session. Call `update()` from the client after changing user fields.
- Admin status is derived from `ADMIN_USER_IDS` env variable.

### Middleware (`src/middleware.ts`)
Runs on `/api/*` and all pages (static assets, `_next/*`, robots/sitemap are excluded by the matcher). Request flow:
1. OPTIONS passthrough (CORS preflight)
2. Rate limit auth endpoints: 10 requests / 15 min per IP
3. Rate limit other API endpoints: 100 requests / min per userId or IP
4. Allow public pages: `/`, `/login`, `/signup`, `/privacy`, `/forgot-password`, `/setup-username`, `/reset-password/*`, `/verify-email/*`
5. Allow public API paths: `/api/auth/*`
6. Redirect authenticated users away from `/login` and `/signup` to `/library`
7. Require valid JWT for all other routes

### Authenticating in Route Handlers
```ts
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/authOptions'

const session = await getServerSession(authOptions)
if (!session?.user?.id) {
  return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
}
const userId = session.user.id
```

Or use the helper from `src/lib/session.ts`:
```ts
import { getCurrentUserId } from '@/lib/session'
const userId = await getCurrentUserId() // throws if unauthenticated
```

---

## 7. Plan / Feature Gate System

All plan checks live in `src/lib/plans.ts`. **Always use these functions** — never inline plan comparisons.

```ts
import { getUserLimits, canAddEntry, isPro, canUseBibliographyGeneration } from '@/lib/plans'

// Check a boolean feature
const { allowed, reason } = canUseBibliographyGeneration(user.plan)
if (!allowed) return NextResponse.json({ error: reason }, { status: 403 })

// Check a count-based limit
const { allowed } = canAddEntry(user.plan, currentCount)

// Quick PRO check
if (!isPro(user.plan)) { /* restrict */ }
```

### Plan Feature Matrix

| Feature | FREE | PRO / LIFETIME_PRO |
|---|---|---|
| Max entries | 50 | Unlimited |
| Max personal collections | 1 | Unlimited |
| Shared collections (create/contribute) | No | Yes |
| Batch actions | No | Yes |
| Advanced search | No | Yes |
| Bibliography generation | No | Yes |

---

## 8. API Route Conventions

### File location
Every route is a `route.ts` file under `src/app/api/**/route.ts`. Export named functions (`GET`, `POST`, `PATCH`, `DELETE`) — no default exports.

### Standard handler pattern
```ts
import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/authOptions'
import { prisma } from '@/lib/prismaWithRetry'
import { mySchema } from '@/lib/validation'

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const body = await req.json()
  const parsed = mySchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid input', details: parsed.error.issues }, { status: 400 })
  }

  // ... business logic using `prisma`

  return NextResponse.json({ result })
}
```

### Key conventions
- Use `@/lib/prismaWithRetry` (not `@/lib/prisma` directly) for resilience in networked DB calls.
- Validate all request bodies with Zod (`safeParse`) using schemas from `src/lib/validation.ts`. Add new schemas there rather than inline.
- Return `NextResponse.json(...)` with explicit status codes (200, 201, 400, 401, 403, 404, 409, 500).
- CORS headers for `/api/*` are set globally in `next.config.js`.
- GET handlers that read the session, headers or search params should export `const dynamic = 'force-dynamic'`.
- Never expose internal error messages or stack traces to the client.

---

## 9. Key Utilities to Reuse

Before writing new utilities, check these existing ones:

| Utility | Location | Use for |
|---|---|---|
| `prisma` (with retry) | `@/lib/prismaWithRetry` | All DB queries in API routes |
| `getCurrentUserId()` | `@/lib/session` | Get authenticated user ID |
| Zod schemas | `@/lib/validation` | Input validation — add new schemas here |
| `getUserLimits()`, `isPro()`, `canUse*()` | `@/lib/plans` | Feature gates |
| `globalEntryService` | `@/lib/globalEntryService` | Save/deduplicate entries |
| `entryQueries` | `@/lib/entryQueries` | UserEntry/GlobalEntry query builders |
| `cn(...)` | `@/lib/utils` | Tailwind class merging |
| email helpers | `@/lib/email` | Send transactional email via Resend |
| `geminiClient` | `@/lib/geminiClient` | Gemini calls (cost computed via `geminiPricing.ts`) |
| `collectionPermissions` | `@/lib/collectionPermissions` | Check RBAC for collections |
| `dateUtils` | `@/lib/dateUtils` | Date formatting |
| `entryDedup` | `@/lib/entryDedup` | DOI/URL normalization and dedup keys |

---

## 10. Preferred Libraries

Use existing dependencies — do not introduce new packages without clear justification.

| Need | Use |
|---|---|
| UI components | `src/components/ui/*`, `@base-ui/react`, `@radix-ui/react-dialog` |
| Class composition | `cn()` from `@/lib/utils` (uses `clsx` + `tailwind-merge`) |
| Variant styles | `class-variance-authority` |
| Validation | `zod` |
| Date handling | `@/lib/dateUtils` / native `Intl` |
| Icons | `lucide-react` |
| Animation | CSS transitions / `IntersectionObserver` (see `Reveal` in `LandingPageClient.tsx`) |
| Toast notifications | `sonner` |
| Auth | `next-auth` |
| DB | `@prisma/client` |
| AI | `@/lib/geminiClient` (REST) |
| Email | `resend` |

---

## 11. UI and Design Rules

**Always read `DESIGN.md` before making any UI changes.**

Key principles:
- Warm Claude-inspired aesthetic: parchment canvas (`#f5f4ed`), terracotta accent (`#c96442`), warm-toned neutrals throughout — no cool blue-grays except Focus Blue for accessibility.
- Serif/sans typographic hierarchy: serif headings (`font-serif`), sans-serif UI text (`font-sans`).
- Ring-based shadow system (`0px 0px 0px 1px`) instead of heavy drop shadows.
- All design tokens are CSS custom properties in `src/app/globals.css` and mapped in `tailwind.config.ts`. Use Tailwind utility classes rather than arbitrary values.
- Dark mode is supported — use `dark:` variants, not hardcoded colors.
- Maintain accessibility: `focus-visible`, `aria-*` attributes, reduced motion support, skip links.
- Components in `src/components/ui/` follow the existing patterns — extend them rather than creating parallel implementations.

---

## 12. Required Commands

```bash
npm run dev           # Start local development server (port 3000)
npm run build         # Production build
npm run start         # Run production server
npm run lint          # ESLint (currently broken: ESLint 9 is incompatible with `next lint` on Next 14)
npm run test          # Jest tests
npm run test:watch    # Jest watch mode
npm run test:coverage # Coverage report
npm run test:ci       # CI-style (no watch, with coverage)
```

After any `prisma/schema.prisma` change:
```bash
npx prisma generate   # Regenerate Prisma client types
npx prisma migrate dev --name <description>  # Apply migration in dev
```


---

## 13. Testing and Verification

After code changes, run checks in order:

1. **Targeted tests**: `npm run test -- <pattern>` (match test file name or describe block)
2. **Typecheck**: `npx tsc --noEmit -p .`
3. **Full test suite**: `npm run test` (or `npm run test:ci`)
4. **Build check**: `npm run build` — run this for routing changes, new API routes, or anything that affects the Next.js build

Tests live in `src/tests/`. Follow existing patterns (Jest, `jsdom` environment). Several suites need a live database and fail without one. Do not fix unrelated failing tests unless explicitly asked.

> **Note:** `package.json` documents that `npm audit` may report high severity in `next@14`. Do not run `npm audit fix --force` — review advisories first.

---

## 14. Scope and Change Discipline

- Keep changes minimal and focused on the task.
- Prefer extending existing patterns over creating parallel architectures.
- Do not rename or move files unless the task explicitly requires it.
- Do not revert or modify code you did not write.
- Do not add dependencies without checking if equivalent functionality exists in the repo.
- Do not add comments explaining what code does — only add them when the *why* is non-obvious.
- TypeScript: maintain `strict: true`; avoid `any` unless absolutely unavoidable.
- Use `@/*` path aliases for all imports within `src/`.
- Preserve the local style of each file (semicolons, quotes, spacing) when editing.
