# Budyetti

Private-by-design credit card budgeting. Statement files are parsed in the browser; only reviewed and confirmed structured details are saved.

## Local setup

1. Install dependencies with `npm install`.
2. Create a Supabase project and enable email/password sign-ups in Authentication settings, with email confirmations disabled and an eight-character minimum password length. `supabase/config.toml` sets these policies for local Supabase CLI development; configure the same settings in the remote project.
3. Copy `.env.example` to `.env.local` and set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
4. Apply the versioned SQL migrations in `supabase/migrations` to the Supabase project. The migration enables `pg_cron` and schedules daily purging of cards whose 30-day recovery period has elapsed.
5. Set the Supabase Auth Site URL to `http://localhost:3000` and add `http://localhost:3000/auth/reset` to its redirect URL allow-list. For local development, use `http://localhost:3000` consistently. If you choose `127.0.0.1` instead, add the corresponding reset URL and do not switch hosts during the flow. Set the production equivalents for deployed environments.
6. Run `npm run dev`, then visit `http://localhost:3000`.

Without Supabase environment variables, the dashboard opens in preview mode. It displays honest empty states and does not persist entered data. Configure Supabase before using Budyetti with real information.

## Architecture

- Next.js App Router with server-side session verification and browser-only statement parsing.
- Supabase Auth email/password accounts, with a minimum password length of eight characters.
- Normalized PostgreSQL tables for profiles, account records, settings, cards, statements, and transactions, with user ownership, foreign keys, constraints, and query indexes. Each `user_main` row references its matching profile and is created when that profile is created.
- Row-level security policies restrict every user's data to their own account. The Supabase service-role key is not used by the app.
- Confirmed statement and transaction rows are saved atomically through a database function. PDFs/images are never uploaded, retained, or sent to a third-party OCR service.
- Soft-deleted cards can be restored for 30 days. A daily Supabase Cron job permanently removes expired cards and their linked history. Immediate permanent deletion requires typing the card name in the UI.
- Statement currencies remain as imported. The settings currency affects defaults only and does not convert saved amounts.

## Validation

Run `npm run lint` and `npm run build`.
