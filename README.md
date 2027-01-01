# Harvest Consulting — Vercel compatibility pilot

A copy of the public bilingual Harvest website for compatibility testing in TikTok's in-app browser. No private analytics, inquiries or credentials are included. Existing live Harvest site continues to collect inquiries; the pilot links to its contact form. The original pilot did not collect analytics; the independent analytics added below are disabled until explicitly configured. Do not replace the production profile link permanently until both navigation and the production backend are verified.

Import this repository into Vercel. Configuration is provided in vercel.json. Use the public deployment URL and /tiktok-test to test the four navigation methods and the same-origin control. The public directory contains the standard site, using native links.

## Independent website analytics (Vercel, not the older Instagram site)

The public pages retain their native links; analytics is asynchronous and never blocks navigation. Open `/admin` after deployment and choose the period and channel. The dashboard counts page views, pseudonymous unique browsers, program clicks, contact clicks and **outbound clicks to the existing inquiry form**. It does not count successful inquiries because that form is still hosted on the older site. No existing Firestore data is imported or queried.

### Connect storage before publishing

Use a **separate Firebase project/database dedicated to this website** (not SmartIrrigation or any other production database). Enable Firestore in Native mode. Give a dedicated service account the minimum Firestore data access needed for this isolated project. Keep client Firestore rules closed; the server uses Admin SDK. Configure the following server environment variables in the Vercel project (Settings → Environment Variables; never commit them, expose them with public prefixes or paste secrets into chat):

- `HARVEST_ANALYTICS_PROJECT_ID`: ID of the dedicated project.
- `HARVEST_FIREBASE_SERVICE_ACCOUNT`: the service account JSON for **that project**, secret, server only. Prefer workload identity/short-lived credentials where available; the current implementation uses a secret server-only key for this dedicated project.
- `HARVEST_ADMIN_SECRET`: independently generated random secret (at least 32 characters; use a password manager).
- `HARVEST_ANALYTICS_ENABLED`: set `1` only once storage is configured and approved.

Set variables only in the desired deployment environment and redeploy. An unconfigured deployment does not write data or display fake statistics. Test a preview using a different dedicated test project if needed. Only the named collection `harvest_website_analytics_v1` is read/written; its documents contain daily counters by traffic source, random hashed browser ID and page/event. No IP, full URL, full user agent or contacts are stored. Set usage/billing alerts and consider retention appropriate to the website; public analytics can still receive automated requests.

1. Visit the production site's `/admin` and enter the admin secret. This sets an HttpOnly admin session cookie and a one-year analytics-exclusion cookie; visit it on each administrator browser **before** ordinary browsing. Signing out keeps exclusion. Existing counts are not removed. The cookies do not grant access to any other service.
2. Choose TikTok in the link generator and copy the production URL with `utm_source=tiktok&utm_medium=bio&utm_campaign=organic` into the TikTok profile.
3. Test in a separate browser without admin exclusion; inspect the new record in the protected panel. Data starts only after the feature is activated. The admin page has no tracking script; DNT and GPC are respected.
4. To test without a real database: `npm test` (mocked storage, browser script, source attribution, auth, opt-out). Do not use real credentials for unit tests.

The admin page does not read or merge stats from the old ChatGPT Site, and does not claim to know TikTok platform click totals or confirmed app launches.
