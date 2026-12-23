# Search visibility review, 23 December 2026

Sources: Google Search Console (`sc-domain:policywallet.gr`, web search, 22 September to 21 December 2026), its Generative AI report for the same period, GA4 property 467560784 (23 September to 22 December), and the live hosts read in a browser. Google counts are small, so read them as direction, not as rates.

## Baseline to compare against

| Measure | Three months to 21 Dec |
|---|---|
| Search clicks / impressions | 41 / 10,200 |
| Click-through rate / average position | 0.4% / 40.5 |
| Appearances in Google's AI answers / clicks from them | 858 / 5 |
| GA4 sessions / users | 243 / 80 |
| Sessions from organic search / AI assistants | 63 / 15 |
| GA4 key events | 0 (none of the configured ones was ever sent) |

GA4 only sees visitors who accept analytics cookies.

### Strong

| Page | Clicks | Impressions | Position |
|---|---|---|---|
| `/en/guides/prostimo-anasfalistou-oximatos` | 3 | 416 | 5.4 (and 313 AI appearances) |
| `/en/guides/poso-kostizei-i-asfalisi-seismou` | 2 | 447 | 7.0 (and 84) |
| `/en/guides/diaxeirisi-asfalistirion-se-ena-simeio` | 0 | 341 | 6.8 (and 58) |
| `/lexiko/asfalismeno-kefalaio` | 1 | 286 | 8.4 |
| `/lexiko/exairesi` | 0 | 156 | 7.9 |

### Weak: demand exists, the page ranks on page five or later

| Page | Impressions | Position | What people typed |
|---|---|---|---|
| `/product/property` | 2,226 | 64.5 | ασφάλεια σπιτιού και ΕΝΦΙΑ (about 900), ασφάλιση περιεχομένου |
| `/product/business` | 1,038 | 61.3 | τι καλύπτει, κόστος ασφάλειας επιχείρησης |
| `/product/travel` | 441 | 63.4 | ταξιδιωτική ασφάλεια |
| `/product/life` | 243 | 56.5 | ασφάλεια ζωής για στεγαστικό δάνειο (about 250 across variants) |

## Broken or insecure

1. **`admin.policywallet.gr` serves an old build.** It answers 200 on public pages with a canonical to `app.policywallet.gr`, and collected about 750 impressions. An old build also lacks the security fixes released in December. Whether it reaches the production database was not checked. **Owner:** in Vercel, move the domain to the current production project or remove it. Code here cannot reach that build.
2. **`app.policywallet.gr` duplicated the public site.** Fixed: a public page on another policywallet.gr host now answers 308 to www (`lib/seo/canonical-host.ts`). The app, sign-in, APIs and invitations stay on the host asked for.
3. **Old WordPress addresses returned 404** while Google still showed them (`/insurance-policy-wallet-blog/`: 313 impressions). Fixed with permanent redirects in `next.config.ts`.
4. **Sign-ups were filed under a false traffic source.** Events carried a parameter named `source`, which GA4 reads as the visit's source. It now leaves as `entry_point`. `accounts.google.com` appeared as the only referrer; that is the Google sign-in return, and it and Stripe's pages are now sent with gtag's `ignore_referrer` flag.
5. **Nothing counted as a result.** Contact messages, newsletter sign-ups and clicks on a sign-up link sent no event. They now send `generate_lead`, `newsletter_signup` and `signup_cta_click`. Events also carry `page_type`, `page_language`, `insurance_branch` and `content_slug`.
6. **The English earthquake description promised "indicative rates"** the guide no longer has. Fixed.

Search Console's 753 "crawled, not indexed" entries look alarming and are not: about 700 are JavaScript files. The 25 or so real pages are mostly English product and glossary pages.

## Content changes, each tied to a query

- ENFIA guide and property page moved to the 2027 tax year, with a worked table and direct answers on which year counts and wrong data. Property page title and heading now use «ασφάλεια σπιτιού»; contents cover has its own answer.
- New guide `/guides/asfaleia-gia-stegastiko-daneio` (life and home insurance with a mortgage), linked from the life, property and ENFIA pages.
- Business page: answers on cost and on when the law requires cover. Travel and life pages: a direct answer to the main question.
- Titles and descriptions rewritten for the pages above that rank but are not clicked.
- Statutory facts: SRC-017 to SRC-020 in `docs/growth/SOURCES.md`.

No pages were mass-produced. Google's own guidance on AI answers asks for indexed, accurate, non-duplicated pages and says special files or markup are not needed.

## Measuring the next round

- Eight section sitemaps (`/sitemaps/products-el.xml` and so on) list what `/sitemap.xml` lists. After release, submit them in Search Console: the page-indexing report then answers "how many English glossary pages are indexed?".
- Set in GA4 on 23 December: six event-scoped custom dimensions (page type, page language, insurance branch, guide or term, entry point, CTA location); key events `signup_completed`, `onboarding_completed`, `first_policy_uploaded` and `generate_lead`; a report "Search and AI landing pages" in the Search Console menu. The new dimensions and `generate_lead` stay empty until this release is live.
- On release day: submit the section sitemaps, add a chart annotation in Search Console and GA4, and request indexing for the property page and the two new or rewritten home-insurance guides.
- Compare against the baseline table four and eight weeks after release. Change a title again only with at least 28 days of data.
- **When AADE publishes the 2027 instructions (expected in January):** confirm the value per square metre and the deadline, then update the ENFIA guide and SRC-018.

## Not changed, by preference rather than defect

- 16 product pages share one layout. More first-hand material per branch (sample documents, screenshots) would help the English ones get indexed.
- Guides still cite some sources by home page only (GB-04 in `SOURCES.md`).
