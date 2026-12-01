# Public pages and brand asset review

## Branch
`feat/brand-assets-public-footer-docs`

## Implemented in this branch
- Replaced the legacy text-based K mark in the homepage, sign-in page and workspace navigation with the supplied Karacter Hub logo.
- Added `public/logo.png`, `public/favicon.png`, `public/logo.svg` and a replacement multi-resolution `public/favicon.ico` generated from the supplied artwork.
- Updated browser icon metadata for ICO, PNG and Apple touch icon.
- Added a responsive public footer with Legal, About Us, References and Status links.
- Added `/resources.html?topic=<slug>` public information pages for Terms of Service, Privacy Policy, Cookies Policy, Disclaimers, Certificate, About, FAQ, Guides, Community, Subscriptions & Billing, Newsletters, Referrals and Status.

## Favicon findings
The existing `public/favicon.ico` was inspected as an ICO container. It has one directory entry for a 256×256 embedded PNG. Its directory byte-size and image offset are internally consistent. The primary compatibility limitation is the single-resolution icon. The replacement includes 16, 32, 48 and 256 pixel images, plus a 256×256 PNG.

## Content status and required validation
- Terms, Privacy, Cookies and Disclaimers are preliminary drafts and require qualified legal review.
- Certificate is an explicit placeholder; no certification or audit claim is made.
- About/contact information uses placeholders where operator details are not confirmed.
- Subscription/Billing, Newsletter and Referrals are marked as not currently active or implemented in the inspected project.
- Status explicitly says no live monitoring feed is connected; it does not claim the service is operational.
- Privacy and Cookies text requires validation against production data flows, storage, providers, retention and third-party scripts.

## Verification
This is a source-level implementation. A local install, lint, build, browser check and production favicon validation have not been run in this connected repository environment. Run the project's checks and inspect `/favicon.ico`, `/favicon.png`, `/logo.png` and `/logo.svg` in the preview deployment before merging.


## Wider source-level audit observations

### Positive controls observed
- The chat API authenticates requests server-side, validates the conversation UUID and message payload, limits request size and message length, checks conversation ownership with the authenticated user's ID, and bounds the history sent to the model.
- The AI gateway call and `LOVABLE_API_KEY` check remain server-side. No AI runtime or authentication behavior was changed in this implementation.
- The browser Supabase client uses the publishable key and user session. The existing RLS integration test checks account A/B isolation for profiles, conversations and messages.

### Follow-up hardening
- The RLS integration suite is conditionally skipped unless two dedicated test accounts and their credentials are configured. Ensure CI/preview verification reports whether it ran or skipped; run it with two separate test accounts before production changes to policies.
- No `.github/workflows/` CI workflow was present in the inspected repository tree. The project defines `bun run lint`, `bun run test` and `bun run test:rls`; add a protected CI check when ready so lint and unit tests are not dependent only on local execution.
- `vercel.json` currently permits `'unsafe-inline'` in both `script-src` and `style-src`. This reduces CSP protection against injected inline code. Plan a separate tested hardening task to externalize the public resource page script and move the app toward nonce/hash-based CSP where the framework permits it.
- The public resources page uses one query-string document (`/resources.html?topic=...`) and client-side rendering. It is functional for the footer links, but individual topics are not distinct server-rendered routes; for better search indexing, canonical URLs and no-JavaScript accessibility, consider dedicated static pages or SSR routes in a later pass.
- Validate the Privacy and Cookies drafts against actual production storage, OAuth redirects, AI provider processing, retention, and third-party scripts before publication.

## Preview build
Vercel created a preview deployment for branch commit `e1fa125e492031188ae26ef9c904c8f9a2b53f15`. The deployment reached `READY`; its build log reported `Build Completed in /vercel/output [13s]` and `Deployment completed`. This verifies the Vercel build for that commit. ESLint, Vitest, the RLS integration test and a browser-level visual/functional check were not run in this audit.

- The chat route currently uses `@lovable.dev/ai-gateway` and checks for server-side `LOVABLE_API_KEY`. This branch intentionally leaves the AI provider unchanged. If the product later moves to direct Gemini, treat that as a separate provider/runtime migration with updated environment variables, failure handling and tests.
- The Vercel build emitted a non-blocking Vite warning: `vite-tsconfig-paths` is detected while Vite 8 supports native `resolve.tsconfigPaths`. Review `vite.config.ts` and remove the plugin only after confirming path resolution and tests.
