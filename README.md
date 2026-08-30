# CRS Invoice Automation

Full-stack implementation of the CRS Liberia invoice-processing specification:
five invoice types, ordered approval chains, Finance payment tracking, central
reference data, and an Excel export.

**Stack:** Next.js 16 (App Router) · Supabase (Postgres + Auth + Storage) · Vercel

---

## Setup

### 1. Create the Supabase project

1. Go to [supabase.com](https://supabase.com) → **New project**. Choose a region
   close to Liberia (`eu-west-1` is usually the best available) and save the
   database password somewhere safe.
2. Wait for provisioning to finish (about two minutes).

### 2. Run the migrations

In the Supabase dashboard, open **SQL Editor** → **New query**, then run these
two files in order, pasting the contents of each and pressing **Run**:

1. `supabase/migrations/0001_init.sql` — tables, enums, RLS policies, audit rules
2. `supabase/migrations/0002_seed.sql` — reference/master data (placeholder
   names and vendors; replace with real CRS Liberia values)

### 3. Configure environment variables

Copy `.env.example` to `.env.local` and fill in the values from
**Project Settings → API** in Supabase:

```bash
cp .env.example .env.local
```

| Variable | Where it comes from |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `anon` / publishable key |
| `SUPABASE_SERVICE_ROLE_KEY` | `service_role` key — server-only, never expose it |
| `NEXT_PUBLIC_APP_URL` | `http://localhost:3000` locally, the Vercel URL once deployed |
| `RESEND_API_KEY` | [resend.com](https://resend.com) API key. Leave blank to queue mail without sending |

### 4. Run it

```bash
npm run dev
```

Open http://localhost:3000, create an account, then make yourself an
administrator by running this in the Supabase SQL editor:

```sql
update profiles set is_admin = true where email = 'you@example.org';
```

Assign approval roles to accounts the same way:

```sql
insert into user_roles (user_id, role)
select id, 'finance' from profiles where email = 'finance.person@example.org';
```

Valid roles: `requestor`, `checked`, `verified`, `pm`, `hoops`, `entered`,
`country`, `finance`.

### 5. Deploy to Vercel

1. Push this folder to a GitHub repository.
2. On [vercel.com](https://vercel.com), **Add New → Project**, import the repo.
3. Add the same environment variables under **Settings → Environment Variables**
   (set `NEXT_PUBLIC_APP_URL` to the Vercel URL).
4. Deploy, then set the same URL under **Manage lists → App settings** so
   notification emails link back correctly.

---

## How the spec maps onto the code

| Spec section | Where it lives |
|---|---|
| 2–3 Fiscal year, reference numbering | `src/lib/fiscal.ts`, `next_reference()` in `0001_init.sql` |
| 4 Per-type fields, chains, POET columns | `src/lib/invoice-config.ts` |
| 5 POET master lists | `poet_values` table, Manage lists screen |
| 6 Approval stage mechanics | `signStage` / `returnInvoice` in `src/lib/actions.ts` |
| 7 Finance status, PAID stamp, payment advice | `setFinanceStatus`, `sendPaymentAdvice` |
| 8–9 Signatures and documents | `invoice_stages.signature_path`, `invoice_documents` |
| 10 Excel export | `src/app/api/export/route.ts` (server-side, exceljs) |
| 11 Dashboard | `src/app/(app)/page.tsx` |
| 12 All invoices | `src/app/(app)/invoices/page.tsx` |
| 13 Manage lists | `src/app/(app)/lists/page.tsx` |
| 14 Print | `@media print` rules in `globals.css` |
| 15 Roles | `user_roles` table, `src/lib/auth.ts`, `src/proxy.ts` |
| 17 Audit, concurrency, real email | `invoice_log` (append-only), `version` column, `src/lib/mail.ts` |

## What changed from the prototype

- The "Acting as" role switcher is gone. Identity comes from Supabase Auth and
  roles come from the `user_roles` table.
- `mailto:` links are replaced by server-side sending via Resend. Every message
  is recorded in `email_outbox` first, so there is a delivery record even when
  sending fails or no API key is set.
- The Excel export is generated on the server from the database.
- Invoice edits use optimistic locking (`version`) so two people acting on the
  same record cannot silently overwrite each other.
- The activity log is an append-only table — `update` and `delete` are blocked
  by database rules, not just convention.

## Attachments

Two private Supabase Storage buckets hold attachments:

| Bucket | Holds | Limits |
|---|---|---|
| `invoice-documents` | Supporting documents (spec §9) | 10 MB, any type |
| `signatures` | Signature images per approval step (spec §8) | 2 MB, PNG / JPEG / WebP |

Neither is public. The browser never talks to storage directly — uploads go
through server actions that check whose turn it is, and download links are
short-lived signed URLs minted when the invoice page renders. Every stage in
the chain can see the attachments, not just whoever uploaded them.

Signatures are stored as images and render inline on the voucher and the
printed copy. They are optional and do not block Submit, matching the prototype;
§8 leaves "should this be mandatory?" open as a business decision.

Run `node scripts/check-storage.mjs` to verify both buckets round-trip
correctly and that private objects reject unsigned access.

## Still to do

- **Entra ID / SSO.** Supabase supports Azure AD on paid plans (spec §18).
- **Restricted sign-up.** Any email address can currently create an account.
- **Two ambiguous rules** flagged in the spec are implemented as the most
  literal reading and marked in code — confirm both with the business owner:
  - Liquidation "Received the amount of" formula (`src/lib/totals.ts`)
  - POET code segment count in the export (`poetCode` in the same file)
