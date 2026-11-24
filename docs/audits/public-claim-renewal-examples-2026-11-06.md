# Public claim and renewal examples — release verification

The homepage and product page now use the same fictional motor policy examples in Greek and English. No customer document, insurer contact or live price was published. The application change is [PR #415](https://github.com/moniaros/policy-wallet/pull/415).

| What visitors see | Basis in the wallet |
| --- | --- |
| A parked car is hit; the guide explains what to photograph and which details to have ready. Contact details are shown only if found. The policyholder reports the damage to the insurer. | The existing «Δήλωση ζημιάς» section uses the motor claims steps and ClaimsGuidanceCard. It does not submit a claim. |
| Two documents for one policy show premiums of 240 € and 260 €, a difference of +20 €. A renewal that does not mention glass cover does not prove that it ended. | differentialFromDocuments compares the two most recent read documents for the same policy. buildRenewalDifferential only reports stated, comparable values. The numbers here are examples, not market or plan prices. |

## Checks

- Repository checks: API auth, ESLint, changed i18n, UTF-8, TypeScript, 7,975 unit tests and local production build passed. A read-only dev migration check found 88 migrations in sync. No database changes.
- [Protected preview](https://policy-wallet-pzzynvzl8-moniaros-projects.vercel.app): browser followed each homepage link in Greek and English at 320, 390 and 1440 px. Verified one/two-column layout, sample label, both premiums, delta, product-only details, URL fragment, unobscured destination heading and absence of horizontal overflow. No form was submitted.
- Scoped mobile axe checks reported no WCAG A/AA violations on either examples section in light and dark themes; keyboard Tab moves between the two homepage links.

[PR CI](https://github.com/moniaros/policy-wallet/actions/runs/42228607435) and [production-branch CI](https://github.com/moniaros/policy-wallet/actions/runs/42231527595) passed. The merged application tree (`32894f91`) matched the preview branch tree exactly.

## Production

[Deploy to Production](https://github.com/moniaros/policy-wallet/actions/runs/42233991264) succeeded on 6 November 2026. Before the deploy the canonical product page contained neither example anchor. After the deploy the same 12 browser journeys passed on www.policywallet.gr: both links from the [homepage](https://www.policywallet.gr/) to the [claim guide](https://www.policywallet.gr/product#claims-guide) and the [renewal comparison](https://www.policywallet.gr/product#renewal-comparison), in EL and EN, at 320, 390 and 1440 px. The destination headings remained visible below the fixed header. These checks exercised the public examples, not a real claim or purchase.
