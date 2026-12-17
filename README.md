# Budyetti

Private-by-design credit card budgeting. Statement files are parsed in the browser; only reviewed and confirmed structured details are saved.

## Local setup

1. Install dependencies with `npm install`.
2. Create a Supabase project and enable email/password sign-ups in Authentication settings, with email confirmations disabled and an eight-character minimum password length. `supabase/config.toml` sets these policies for local Supabase CLI development; configure the same settings in the remote project.
3. Copy `.env.example` to `.env.local` and set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
4. Apply the versioned SQL migrations in `supabase/migrations` to the Supabase project. The migration enables `pg_cron` and schedules daily purging of cards whose 30-day recovery period has elapsed.
5. Set the Supabase Auth Site URL to `http://localhost:3000` and add `http://localhost:3000/auth/reset` to its redirect URL allow-list. For local development, use `http://localhost:3000` consistently. If you choose `127.0.0.1` instead, add the corresponding reset URL and do not switch hosts during the flow. Use HTTPS for the production Site URL, redirect URLs, and Supabase project URL.
6. Run `npm run dev`, then visit `http://localhost:3000`.

Without Supabase environment variables, the dashboard opens in preview mode. Grocery preview carts are stored only in this browser's local storage; they are not account-backed or synced. Configure Supabase before using Budyetti with real information.

## Architecture

- Next.js App Router with Supabase claim verification in the request proxy and browser-only statement parsing.
- Supabase Auth email/password accounts, with a minimum password length of eight characters.
- Supabase SSR stores sessions in provider-managed cookies. The request proxy verifies claims and refreshes the session once per request, then forwards a trusted request-only auth context to route guards. Temporary verification failures show a retry state instead of redirecting to sign-in; sanitized server diagnostics omit provider messages and credentials. Production auth cookies are secure, and Supabase URLs must use HTTPS outside loopback-only development.
- Passwords are read from form submissions rather than retained in React state or browser storage. They are sent directly to Supabase Auth over HTTPS; visibility of the request body to the browser owner in DevTools is expected.
- Normalized PostgreSQL tables for profiles, account records, settings, cards, statements, and transactions, with user ownership, foreign keys, constraints, and query indexes. Each `user_main` row references its matching profile and is created when that profile is created.
- Row-level security policies restrict every user's data to their own account. The Supabase service-role key is not used by the app.
- Confirmed statement and transaction rows are saved atomically through a database function. PDFs/images are never uploaded, retained, or sent to a third-party OCR service.
- Grocery carts and items are account-scoped with row-level security. CSV and XLSX grocery lists are parsed in the browser, reviewed before import, and saved atomically with explicit duplicate handling. Completed carts retain immutable historical totals.
- Budget Management stores income sources (in the currency used when added), validated category plans, and immutable monthly snapshots. Current periods can be closed into read-only history and the next date range can be prepared through a five-step income and allocation walkthrough. Completed grocery carts and manually recorded card payments feed the matching budget category; statement purchases are not counted a second time. Different currencies are reported separately without conversion.
- Expenses are dated, account-backed records. A category's actual spending is its logged expenses plus completed grocery carts, card payments, and paid loan installments. Credit card purchases are counted when the card is paid. Apply the `budget_expenses` migration before deploying an app version that reads it.
- Income sources can include an optional starting amount. Monthly plans can carry forward the previous plan's unallocated funds (the default) or re-add enabled starting amounts every month. Editing income recalculates current and future plan snapshots while historical monthly plans remain unchanged; allocations cannot exceed projected available funds.
- Budget status uses a per-user Near Limit percentage setting (20% by default), calculated from the remaining allocation rather than the amount already spent.
- Soft-deleted cards can be restored for 30 days. A daily Supabase Cron job permanently removes expired cards and their linked history. Immediate permanent deletion requires typing the card name in the UI.
- Statement currencies remain as imported. The settings currency affects defaults only and does not convert saved amounts.

## Validation

Run `npm run lint`, `npm test`, and `npm run build`.

To generate a clean, updated production build from a Windows terminal, run:

```batch
build-hostinger.cmd
```

The script replaces `.next`, verifies the production build, and creates `hostinger-deploy.zip` for manual upload. The archive contains the project source with `package.json` at its root and excludes generated output, dependencies, Git metadata, and `.env.local`. Configure the production environment variables in Hostinger before publishing.

Dependencies are installed from `package-lock.json` automatically when `node_modules` is missing or incomplete. After changing dependencies, run `build-hostinger.cmd --install` to refresh the installation first.
