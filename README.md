# Ledger

Personal finance app. All data is stored as JSON in a folder of your own Google Drive (`db-ledger/`); there is no backend. Built on the same base as the Vault app, but with its own Drive folder and file tags (`appProperties.ledger`), so the two never read each other's data.

## Stack

React + Vite + TypeScript, Tailwind CSS v4 + shadcn/ui, Recharts. Google Identity Services for sign-in and Drive API v3 (`drive.file` scope) for storage.

## Modules

In top-bar order:

- **Início** (`#/overview`): net worth, what is left this month (money in minus money out, so far and forecast), what is free in the budget, spending against last month, the next card statements and what is due in the next 30 days.
- **Lançamentos** (`#/transactions`): everything that came in or went out in a month, in one list by day: transactions, recurring items not yet paid and the part of card statements with no transactions. Filters by account and category, and totals by category against the monthly budget: a limit per category, set from a month on (the same limits show on Início, split into spent and still scheduled). A transaction can also be a transfer between the person's own accounts (a card bill paid from checking, money moved to savings): it shows in the list but counts as neither spending nor income, and one to a card pays a statement.
- **Bank statement import** (Lançamentos › Importar extrato): a Nubank account CSV, a similar CSV from another bank (columns found by name, lines above the header skipped) or an OFX file. Descriptions lose the bank's prefixes and account details ("Transferência enviada pelo Pix - MARIA - •••…" becomes "MARIA"); card bill payments become transfers paying the statement closed by then; investments moving in and out become transfers to the investment account of the same bank; bills tracked in Recorrentes are recognized (by a word of their name, or by the exact amount near the due date) and marked paid; lines already registered are left out (the same bank id; or, against one typed by hand, the same amount and direction within 3 days); categories come from earlier transactions of the same payee, then keyword rules. An OFX file's closing balance can be recorded as the account's balance. `samples/NU_conta_01DEZ2026_13DEZ2026.csv` is an example file.
- **Cartões** (`#/cards`, one card at `#/cards/<id>`): credit cards (last 4 digits only) and their statements, built from the card's transactions. A statement can be paid (from a bank account, which records the payment as a transfer), given the total the bank charged (anything beyond its transactions shows as "não detalhado") and carry files. A Nubank statement exported as CSV can be imported: categories are suggested (from earlier purchases of the same merchant, then keyword rules), "Parcela k/n" lines become installment purchases, credits become refunds, purchases already registered and recurring charges already tracked on the card are left out, and the file's total can become the statement amount. `samples/Nubank_2027-01-15.csv` is an example file.
- **Recorrentes** (`#/recurring`): what repeats, money out or in: rent, electricity, taxes, subscriptions, salary. Each month lists its occurrences to mark as paid or received (with the real amount and boleto files), next to the fixed monthly cost and the next due date. Items charged to a card fall on its statements instead.
- **Patrimônio** (`#/finance`): accounts by institution with dated balances, net worth over time, and an Investimentos tab (CDB, LCI, LCA, Tesouro…) with maturity warnings and return on redemption. An account can be closed instead of deleted: from that date it counts as zero, and its history stays. Each investment points to the account it sits in, so it never adds to net worth: the account balance already includes it.

A credit card is an account (type `creditCard`, kept with the others in `finance.json`). Every purchase, Pix, refund or salary is a transaction; a purchase in installments is one transaction per installment, each in its own statement and sharing a `groupId`. Categories are one list for all of them (`src/domain/categories.ts`). A recurring item is a schedule; paying or receiving one of its occurrences creates a transaction linked to it (`recurring: {id, date}`), which takes the occurrence's place everywhere.

UI text is in Brazilian Portuguese; code, file names, routes and stored values are in English. Money is stored in cents.

## Drive layout

```
db-ledger/
  data/
    finance.json         ← accounts (cards included), balances, investments
    transactions.json    ← transactions and card statement records
    recurring.json       ← bills, subscriptions and income that repeat
    budgets.json         ← monthly limits per category
  attachments/
backup-db-ledger/<date time>/   ← backups made from the user menu
```

Every write is read → merge → write: each item has an `id`, `updatedAt` and `deleted` flag, and the newest `updatedAt` wins.

## Google Cloud setup

The Ledger reuses the Vault's OAuth client (same `VITE_GOOGLE_CLIENT_ID` in `.env.local`). Its data stays apart because it uses its own Drive folder and `appProperties` tag. On that client, add:

- **Authorized JavaScript origins**: `http://localhost:5181` and the Ledger's production URL.
- **Authorized redirect URIs**: the same URLs with a trailing slash.

```
VITE_GOOGLE_CLIENT_ID=xxxx.apps.googleusercontent.com
```

## Running locally

```bash
npm install
npm run dev
```

To try it without Google sign-in, run the demo mode: it signs in as a demo user and keeps example data in the browser's localStorage (the banner at the top restores the examples).

```bash
npm run dev:mock
```

The dev server runs on port 5181 (the Vault uses 5180), demo mode on 5182, and `npm run preview` on 4174.

## Checks

```bash
npm run lint
npm run typecheck
npm test
```

## Deploy

Static site (`npm run build` → `dist/`) deployed on Vercel from `main`; routes are hash-based (`#/…`), so no rewrites are needed. `vercel.json` sets the security headers (Content-Security-Policy and the rest), which `npm run preview` also sends.

1. Import the GitHub repo in Vercel (framework **Vite**, the defaults for build and output).
2. Set `VITE_GOOGLE_CLIENT_ID` as an environment variable for Production and Preview. Vite inlines it at build time, so redeploy after changing it. It identifies the OAuth client and is not a secret. Preview deploys get their own URLs, which aren't OAuth origins, so Google sign-in only works on the production URL.
3. On the OAuth client, add the production URL to **Authorized JavaScript origins**, and the same URL with a trailing slash to **Authorized redirect URIs**.
