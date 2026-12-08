# HubSpot Monthly Goals Dashboard Card

A HubSpot CRM card (UI Extension) that shows, directly on a Deal record, **planned budget vs. actual vs. remaining balance, month by month**, for annual business plans (JBP, Joint Business Plan).

> UI text is in Brazilian Portuguese and values are shown in BRL. All portal IDs and client data have been replaced with placeholders.

## The problem

Account managers tracked annual plans in spreadsheets: the monthly goals lived on the Deal, while the actual results lived in separate monthly closing records. Nobody could see at a glance how much of the plan had been delivered.

## What it does

- Reads the 12 monthly goals stored on the Deal, split by budget type.
- Reads all associated monthly closing records ("Fechamentos") and sums the actual values per month.
- Shows KPIs at the top (total, achieved, % achieved, remaining) and a 12-row table with color tags for the balance.
- Handles plans that cross calendar years (e.g. March to February), with a year selector.
- Warns about inconsistent data (missing start month, end before start, more than 12 months).
- Returns structured error details (stage, elapsed time) to make debugging easier.

## Stack

- HubSpot Developer Projects (platform `2025.2`), UI Extensions
- React 18 + `@hubspot/ui-extensions`
- Node.js app function + `@hubspot/api-client` (CRM v3/v4 APIs)
- `node:test` for unit tests of the period logic

## Structure

```
src/app/
├── app-hsmeta.json
├── cards/
│   └── JbpMensalCard.jsx            # card UI: KPIs, tabs per year, monthly table
└── functions/
    ├── getJbpDashboard.js           # reads Deal + closing records, aggregates by month
    ├── jbpMonthPeriod.js            # builds the plan's month periods and matches references
    └── jbpMonthPeriod.test.js       # unit tests
```

## Setup

1. Install the HubSpot CLI: `npm install -g @hubspot/cli` and run `hs init`.
2. In `getJbpDashboard.js`, replace `FECHAMENTO_OBJECT_TYPE` with your closing-records object type ID, and adjust the property names to your data model.
3. Add the secret `PRIVATE_APP_ACCESS_TOKEN` to the app.
4. Install and deploy:
   ```bash
   cd src/app/cards && npm install
   cd ../functions && npm install
   cd ../../.. && hs project upload
   ```

## Tests

```bash
node --test src/app/functions/jbpMonthPeriod.test.js
```
