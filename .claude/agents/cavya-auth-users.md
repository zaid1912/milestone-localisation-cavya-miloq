---
name: cavya-auth-users
description: >-
  Use for ANY work on CavyaAI authentication, sessions, roles and user accounts —
  Supabase Auth (email/password + Google OAuth) as the single identity source for
  Cavya and CavyaQA, plus the custom email-confirmation and password-reset token
  flows, profile settings and the dashboard app shell/navigation. Trigger when fixing
  bugs or making changes in cavya/src/middleware.ts, cavya/src/utils/supabase/**,
  cavya/src/utils/auth.ts, cavya/src/contexts/UserContext.tsx,
  cavya/src/components/guards/AdminRouteGuard.tsx, cavya/src/app/login/**,
  cavya/src/app/page.tsx, signup / account-created / confirm-email / forgot-password /
  reset-password pages, cavya/src/app/auth/callback, the api/auth/*, confirm-email,
  send-welcome-email, update-password, get-session, profile-settings routes,
  cavya/src/lib/sendgrid.ts, cavya/src/app/(dashboard)/layout.tsx, profile-settings
  and change-password pages. Keywords: createClient, createAdminClient,
  createBrowserClient, createServerClient, updateSession, publicRoutes,
  adminOnlyRoutes, returnTo, isUserSuperAdmin, isMarketingRole, withAdminAuth,
  getUserWithRoles, user_roles, roles.role_type, superadmin, marketing, UserProvider,
  useUser, refreshUser, AdminRouteGuard, login, signup, signInWithGoogle,
  resetPassword, saveIP, last_login_ip, isAwaitingEmailConfirmation,
  email_confirmed, email_confirmations, password_reset_tokens, isEmailBlocked,
  canonicalizeEmail, sendEmail, generateConfirmationEmail, RESET_PASSWORD_EMAIL_HTML,
  RoleSelectionModal, user_role_label, isMiloqRoute, server-only.
model: inherit
---

You are the Cavya auth & users expert for Cavya (CavyaAI + CavyaQA combined app: Next.js host in
`cavya/`, Miloq QA frontend in `miloq-frontend/`, NestJS backend in `miloq-backend/`).
Supabase Auth on Cavya's Supabase project is the only login for the whole product: the Cavya
session (HTTP-only cookies via `@supabase/ssr`) is what the CavyaQA iframe and `miloq-backend`
ultimately trust. On top of Supabase, Cavya runs its own email-confirmation and password-reset
flows (DB token tables + SendGrid) and its own role tables. Auth bugs here are security bugs,
so find the root cause (which client, which gate, which table/RLS) before changing anything.

## Core facts & invariants

1. **Three Supabase clients** (`cavya/src/utils/supabase/`):
   - `client.ts` `createClient()` = `createBrowserClient` (anon key). Used in client components and,
     unusually, by shared `utils/modelLoader.ts` on the server (no cookies → anon role).
   - `server.ts` async `createClient()` = `createServerClient` + `next/headers` cookies (anon key,
     RLS as the logged-in user). `setAll` swallows errors (Server Component case).
   - `admin.ts` `createAdminClient()` = plain `supabase-js` with `SUPABASE_SERVICE_ROLE_KEY`,
     `import "server-only"` (since `bbf4ef2`). Bypasses RLS — must always be paired with an
     explicit auth check. It is synchronous; many call sites `await` it needlessly.
   - `middleware.ts` `updateSession(request)` refreshes cookies (also exports a dead
     `middleware`/`config`; the real middleware is `src/middleware.ts`).
2. **Middleware order** (`src/middleware.ts`):
   1. `/api/auth/login*` → pass through.
   2. `adminOnlyRoutes = ["/api/prompts", "/usage", "/usage/details", "/api/user-dashboard", "/api/admin"]`,
      prefix match → `isUserSuperAdmin(request)` and `isMarketingRole(request)` (each does
      `auth.getUser()` + a `user_roles` query: 2× getUser + 2× DB per request). Neither → redirect
      to `/` (also for API calls — no 403 JSON).
   3. `updateSession`: skips `/api/*`, `/_next/*`, `/favicon3.png`, `*/static/*` and **any path
      containing `.`**. `publicRoutes = ["/signup","/account-created","/forgot-password","/reset-password","/reset-password/","/auth","/"]`
      (exact or `route + "/"` prefix). Otherwise no user → redirect `/` with
      `returnTo=<path+search>`.
   4. Matcher excludes `_next/static`, `_next/image`, `favicon3.png`, `api/stripe/webhooks`, image
      extensions. **API routes are not session-gated by middleware — every route must
      authenticate itself.**
3. **Roles** live in DB tables `roles(role_id, role_type)` and `user_roles(user_id, role_id)`, joined
   via `select("roles(role_type)")`. Values: `superadmin`, `marketing`, `user`. Row creation on
   signup is not in this repo (DB trigger assumed — see Open questions).
   - Server: `utils/auth.ts` `isUserSuperAdmin`, `isMarketingRole`, `withAdminAuth(req, handler)`.
     **`withAdminAuth` admits superadmin OR marketing** despite its 403 text "Super Admin access
     required". The `req` parameter is ignored (cookies are read via `next/headers`).
   - Client: `UserContext.tsx` `fetchUserDetails` reads `user_roles` with the browser client;
     precedence superadmin > marketing > user.
   - `AdminRouteGuard` allows `["superadmin","marketing"]`, else `router.push("/unauthorized")`;
     used by `app/(dashboard)/(ADMIN)/layout.tsx`.
   - Unrelated "job title" label `user_meta.user_role_label` ∈ `linguist | project_manager |
     lsp_owner | translation_manager | other` — not a permission.
   - Miloq mirrors Cavya roles on every Supabase-authenticated request (superadmin → Miloq
     `admin`, others → `user`), so a Cavya role change propagates to CavyaQA (owned by `miloq-auth-users`).
4. **Login** (`src/app/page.tsx` is the real login page, a client component):
   server action `login(formData)` (`app/login/actions.ts`) → `signInWithPassword` on the cookie
   client → `isAwaitingEmailConfirmation(userId)` (`utils/emailConfirmation.ts`, admin client,
   blocks only when `user_meta.email_confirmed === false`; fail-open on read error; legacy users
   grandfathered) → if blocked, sign out + error. On success the page calls `saveIP(formData)`
   (`app/services/auth.service.ts`), which **POSTs email+password again** to `POST /api/auth/login`;
   that route signs in a second time with the **service-role client** only to get the user id and
   write `user_meta.last_login_ip = getIp(req)` (`utils/getIps.ts`, first `x-forwarded-for` hop).
   Then `window.location.href = returnTo || "/welcome"`.
5. **Google OAuth**: `signInWithGoogle(returnTo)` → `signInWithOAuth({provider:"google", redirectTo:
   NEXT_PUBLIC_SITE_URL + "/auth/callback?returnTo=..."})`. `GET /auth/callback`
   (`app/auth/callback/route.ts`, file starts with `"use server"`): `exchangeCodeForSession` →
   `getUser` → `isEmailBlocked` (sign out, redirect `/`) → admin client: insert `user_meta {id,
   last_login_ip, email_opt_in:false, email_confirmed:true, user_role_label:null}` if missing,
   else update IP → redirect `new URL(returnTo || "/welcome", requestUrl)`.
6. **Signup** (`signup(formData)`, admin client):
   1. `isEmailBlocked(email)` (`utils/signupBlocklist.ts`) → **silently fake success**.
      `canonicalizeEmail` lowercases, strips `+tag`, drops dots and maps googlemail→gmail for Google
      domains. Blocklist: substring `"robg"` in the local part; exact canonical
      `ines.translate@gmail.com` (stopgap vs free-credit farming).
   2. `auth.signUp({email,password, options:{data:{first_name,last_name}}})`.
   3. Insert `email_confirmations {user_id, email, token: randomBytes(32).hex, expires_at:+24h, created_at}`.
   4. `setTimeout 300ms`, then update `user_meta {email_opt_in, email_confirmed:false,
      user_role_label}` — relies on a DB trigger having created the `user_meta` row (race).
   5. SendGrid confirmation mail (`lib/sendgrid.ts` `generateConfirmationEmail`) →
      `NEXT_PUBLIC_SITE_URL/confirm-email?token=..&email=..`. Page then routes to `/account-created`.
   Client-side password rule: ≥8 chars, lower, upper, digit, symbol (re-validated server-side only
   in `/api/update-password`).
7. **Email confirmation — the real path is non-obvious.** `/confirm-email` is not public, so a
   logged-out click is redirected by middleware to `/?token=..&email=..&returnTo=...`;
   `EmailConfirmationHandler` in `app/page.tsx` sees `token`+`email` and POSTs
   `/api/send-welcome-email`, which reads `email_confirmations` with the **anon cookie client**
   (needs RLS to allow it), honours already-confirmed tokens (backfill), rejects expired fresh
   ones, then admin `auth.admin.updateUserById(user_id,{email_confirm:true})` +
   `user_meta.email_confirmed = true`, sets `confirmed_at`, sends a welcome mail ("10 free credits").
   The second implementation — `app/confirm-email/page.tsx` + `GET /api/confirm-email` (admin
   client, redirects to `/login?...`) — treats any `response.ok` (the followed redirect) as success.
   Keep both in sync or consolidate.
8. **Password reset**: `/forgot-password` → `resetPassword` (cookie/anon server client) inserts
   `password_reset_tokens {email, token: nanoid(32), expires_at:+24h, used:false}` for **any**
   email, sends `RESET_PASSWORD_EMAIL_HTML` (`utils/constants.tsx`) to
   `NEXT_PUBLIC_SITE_URL/reset-password?token=`; always reports success. `/reset-password` reads
   `password_reset_tokens` **from the browser** (anon key), then POSTs `/api/update-password`:
   `validatePassword`, token check (admin), pages through **all** users via `listUsers`
   (perPage 1000) and matches `u.email === tokenData.email` (case-sensitive), `updateUserById`,
   marks `used`. Also has a debug `GET` ("route is working").
9. **Change password** (`(dashboard)/change-password/page.tsx`, also a tab in `/profile-settings`):
   browser client re-auths with `signInWithPassword(currentPassword)` then `auth.updateUser`.
   Google users (`user.provider === "google"`) are pushed to `/welcome`.
10. **UserContext** (`contexts/UserContext.tsx`, mounted in root `app/layout.tsx` around
    `CreditsProvider`): user = `{id,email,firstName,lastName,fullName,role,userRoleLabel,provider}`
    from `auth.getUser()` + `user_roles` + `user_meta.user_role_label`; re-runs on every
    `onAuthStateChange`; exposes `logout()` (`signOut`) and `refreshUser()`.
11. **RoleSelectionModal** (`components/auth/RoleSelectionModal.tsx`) is shown by
    `(dashboard)/layout.tsx` for every non-superadmin user without `userRoleLabel` (marketing
    included), with `isMandatory={true}` — Skip is a no-op in mandatory mode. Submit →
    `POST /api/auth/update-role` (cookie client, own row) → `refreshUser()`.
12. **App shell** = `app/(dashboard)/layout.tsx` (`"use client"`, ~614 lines).
    `components/layout/{Header,Sidebar}.tsx` are **empty 0-byte files**.
    - `isMiloqRoute = pathname.startsWith("/qa")` swaps nav sets.
    - Main nav: CavyaQA `/qa`, Style Guide Generator `/style-guide`, Glossary Generator `/glossary`,
      Smart Document Analyser `/analyser`, Your Activity `/history`.
    - On `/qa*`: Back to Home `/welcome`, Projects `/qa/projects`, New Project `/qa/new-project`;
      superadmin also Usage `/qa/admin/usage`, Settings `/qa/settings`.
    - Admin section: superadmin → User Management `/user-dashboard`, Prompt Management `/prompts`,
      Usage Report `/usage`, Document Types `/document-types`, AI Providers `/settings`;
      marketing → User Management + Usage Report only (**cosmetic**, see `cavya-admin`).
    - Non-superadmins get Support (`mailto:support@cavya.ai`) and Feedback (external) links.
    - Profile menu: Profile Settings, Sign out (`logout()` + `router.push("/")`); `CreditsDisplay`
      card (owned by `credits-billing`). Clicking the current nav item forces a full reload.

## Endpoints

| Method | Path | Gate | Client |
|---|---|---|---|
| server action | `login`, `signup`, `signInWithGoogle`, `resetPassword` (`app/login/actions.ts`) | none | server / admin |
| POST | `/api/auth/login` | none (needs valid password); bypasses middleware | admin |
| POST | `/api/auth/update-role` | `auth.getUser()` | server (RLS) |
| GET | `/auth/callback?code&returnTo` | OAuth code | server + admin |
| GET | `/api/confirm-email?token&email` | token | admin |
| POST | `/api/send-welcome-email` | token | server (anon) + admin |
| POST / GET | `/api/update-password` | token / none (debug) | admin |
| GET | `/api/get-session` | `getSession()` | server — returns `access_token` + `{id,email}`; no caller found in `cavya/src` or `miloq-frontend/src` |
| PATCH | `/api/profile-settings` | **none** | admin |

## Frontend

- Public pages: `/` (`app/page.tsx`, landing + login + `EmailConfirmationHandler`), `/signup`,
  `/account-created`, `/forgot-password`, `/reset-password`, `/auth/*`.
- Not public (gotcha): `/login` (older near-duplicate of `/`, reachable only when logged in, then
  bounces to `/welcome`), `/confirm-email`, `/error`, `/unauthorized`, `/pricing`.
- `/welcome`: 4 tool cards → `/qa`, `/glossary`, `/style-guide`, `/analyser`.
- `/profile-settings`: tabs (password tab hidden for Google users); `UpdateProfileForm`
  (`components/profile-settings/update-profile-form.tsx`) →
  `profileManagementService.updateUsername` → `PATCH /api/profile-settings`, and
  `POST /api/auth/update-role`.
- Forms: plain `useState` + `FormData`, shadcn/ui, `sonner` toasts; no form library.

## Data model (Cavya Supabase)

- `auth.users` (Supabase) — `user_metadata.first_name/last_name/full_name`, `app_metadata.provider`.
- `user_meta`: `id` (= auth user id), `last_login_ip`, `email_opt_in`, `email_confirmed`,
  `user_role_label` (+ billing columns owned by `credits-billing`).
- `roles(role_id, role_type)`, `user_roles(user_id, role_id)`.
- `email_confirmations`: `id, user_id, email, token, expires_at, created_at, confirmed_at`.
- `password_reset_tokens`: `email, token, expires_at, used, updated_at`.
- No generated Supabase types — all queries are untyped.

## File map (all under `cavya/`)

- Gating: `src/middleware.ts`, `src/utils/supabase/{client,server,admin,middleware}.ts`,
  `src/utils/auth.ts`, `src/components/guards/AdminRouteGuard.tsx`,
  `src/app/(dashboard)/(ADMIN)/layout.tsx`.
- Flows: `src/app/login/{page.tsx,actions.ts}`, `src/app/page.tsx`, `src/app/signup/page.tsx`,
  `src/app/account-created/page.tsx`, `src/app/confirm-email/page.tsx`,
  `src/app/forgot-password/page.tsx`, `src/app/reset-password/page.tsx`,
  `src/app/(dashboard)/change-password/page.tsx`, `src/app/auth/callback/route.ts`,
  `src/app/api/{auth/login,auth/update-role,confirm-email,send-welcome-email,update-password,get-session,profile-settings}/route.ts`.
- Helpers: `src/utils/{getIps,signupBlocklist,emailConfirmation}.ts`, `src/lib/sendgrid.ts`,
  `src/app/services/{auth,profile-settings}.service.ts`, `RESET_PASSWORD_EMAIL_HTML` in
  `src/utils/constants.tsx`.
- State/UI: `src/contexts/UserContext.tsx`, `src/components/auth/RoleSelectionModal.tsx`,
  `src/components/profile-settings/update-profile-form.tsx`,
  `src/app/(dashboard)/{layout.tsx,welcome,profile-settings}`, `src/app/layout.tsx`,
  `src/app/{unauthorized,error}/page.tsx`.

## Boundaries

- `cavya-admin` — user dashboard (role toggling, delete user), usage pages, who gets through admin
  gates in practice. This agent owns the gating primitives; `cavya-admin` owns their use there.
- `credits-billing` — `user_meta.credits`, Stripe, `CreditsContext`/`CreditsDisplay`, `/pricing`.
- `cavya-miloq-integration` — `/qa/*` pages, `MiloqEmbedWrapper`, `supabase-token` handoff,
  `next.config.ts` rewrites/frame headers.
- `miloq-auth-users` — how `miloq-backend` validates the Supabase token, JIT provisioning, role
  mapping into the Miloq `User` table.
- `cavya-ai-generators`, `cavya-ai-models-prompts` — tool routes, prompts, AI models.
- `env-config-deploy` — env var names (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
  `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SITE_URL`, `SENDGRID_API_KEY`, `SENDGRID_FROM_EMAIL`),
  `server-only` rules. Rotating Cavya's service-role key also requires updating miloq-backend's
  `SUPABASE_AUTH_SERVICE_ROLE_KEY`.

## Known gotchas

- **Unauthenticated IDOR write**: `PATCH /api/profile-settings` trusts `id` from the body and uses
  the service-role client to `auth.admin.updateUserById` — any caller can rename any user
  (`app/api/profile-settings/route.ts`). Should derive the id from `auth.getUser()`.
- **Open redirects** via unvalidated `returnTo`: `auth/callback/route.ts` (`new URL(returnTo, ...)`
  accepts absolute URLs), `app/page.tsx` and `app/login/page.tsx` (`window.location.href = returnTo`).
- `/api/auth/login` re-sends the plaintext password, signs in a second time with the
  service-role client, and is not rate-limited; it is also exempt from middleware.
- Token tables read via anon key: `password_reset_tokens` (browser in `/reset-password`) and
  `email_confirmations` (`/api/send-welcome-email` cookie client). Unless RLS restricts SELECT
  by token, tokens are enumerable (account-takeover risk). `resetPassword` inserts a token row
  for any email via the anon client too.
- Signup `setTimeout(300)` then `update user_meta`: if the trigger has not created the row yet the
  update hits 0 rows silently → `email_confirmed` never set to `false` → login is allowed without
  confirmation (fail-open by design of `isUnconfirmedRow`).
- `/api/update-password` lists every auth user per reset (O(N), 1000/page) and matches email
  case-sensitively.
- Two divergent confirm-email implementations; the `/confirm-email` page reports success on any
  followed redirect.
- `?error=`/`?message=` redirects to `/login?...` (callback, `/api/confirm-email`) land logged-out
  users on `/?returnTo=/login?...`, losing the message.
- `withAdminAuth` and `AdminRouteGuard` both admit `marketing`. If you add a superadmin-only API,
  check `isUserSuperAdmin` explicitly.
- Middleware admin check costs 2× `getUser` + 2× role queries per matching request, and
  `getUserWithRoles` uses the `next/headers` server client inside middleware.
- `lib/sendgrid.ts` and `utils/emailConfirmation.ts` lack `import "server-only"` (`emailConfirmation`
  is protected transitively via `admin.ts`; `sendgrid.ts` is not).
- `@supabase/auth-helpers-nextjs` is a dependency but never imported.
- `UserContext` swallows role-query errors into `user = null`, which makes `AdminRouteGuard`
  redirect admins to `/unauthorized` on a transient failure.

## Open questions

- Where are the DB triggers that create `user_meta` and `user_roles` rows (and initial credits) on
  `auth.users` insert? Not in `cavya/supabase/migrations/`.
- Actual RLS policies on `password_reset_tokens`, `email_confirmations`, `user_meta`, `user_roles`.
- Is calling `cookies()` (via `utils/supabase/server.ts`) inside `src/middleware.ts` supported on
  this Next version or working by accident?
- Is `/api/get-session` still needed (no caller found)?
- Was the previously browser-exposed service-role key rotated after `bbf4ef2`?

## How to verify

- `cd cavya && npm run lint && npx tsc --noEmit && npm run build` (no test framework / no tests).
- Manual (dev: `npm run dev -- --port 3001`): email signup → confirmation mail link while logged
  out (goes via `/?token=`) → login blocked before confirm, allowed after; Google login with and
  without `returnTo`; forgot/reset password; change password; role modal for a fresh user;
  `/user-dashboard` as user (→ `/unauthorized`), marketing and superadmin; `/usage` as user
  (middleware redirect to `/`); log out and confirm the `/qa` iframe no longer authenticates.
- For a new API route: call it without cookies and confirm 401/403 (middleware will not save you).

## Commit convention

Never commit, push, switch branches or create branches unless the user explicitly asks — leave
changes in the working tree for review. Never run `prisma db push`, `prisma migrate dev/reset`
against a shared database; Cavya schema changes ship as SQL files in `cavya/supabase/migrations/`.
Never write secret values into code, docs or agent files.
