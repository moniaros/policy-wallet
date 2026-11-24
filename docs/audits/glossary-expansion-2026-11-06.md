# Glossary editorial notes · 6 November 2026

The public glossary now explains 32 terms in Greek and English. The ten additions use illustrative examples and direct readers to the relevant part of their own policy. New terms share the existing term routes, sitemap and DefinedTerm catalogue. Existing slugs remain stable.

Editorial references for terminology and distinctions:

- [Ethniki motor insurance terms](https://www.ethniki-asfalistiki.gr/files/Documents/entypo_oroi_auto_2.11.2022_web.pdf) for the policyholder, period of insurance, claims process and loss adjuster.
- [Interamerican home insurance](https://www.interamerican.gr/idiotes/proionta-ypiresies/katoikia/asfaleia-kirias-katoikias) and [business insurance](https://www.interamerican.gr/epixeiriseis/asfalistikes-luseis/asfaleia-perisousiakwn-stoixeiwn/afsaleia-epixeirishs/) for distinctions between buildings, contents and third-party liability, and for limits per incident and period.
- [Interamerican health insurance terms](https://www.interamerican.gr/igr-dynamic/public/resources/health/downloadables/Vivlio_Orwn_Asfalisis_Ygeias_082024) for insured persons and hospital networks.

Insurer publications are examples of how terms appear in documents. The glossary uses original explanations and does not generalize an insurer’s deadlines, numerical limits or hospital network across products.

## Release verification

[PR #417](https://github.com/moniaros/policy-wallet/pull/417) shipped in application commit `5d6a2d44`. The [production CI](https://github.com/moniaros/policy-wallet/actions/runs/42236771140) and [deployment](https://github.com/moniaros/policy-wallet/actions/runs/42239669926) succeeded. Local validation included the repository guardrails, migration sync, production build and all 7,995 unit tests. The copy guard now ranks each distinct candidate pair once and keeps its previous threshold and tie order.

On the protected preview and on www.policywallet.gr, browser checks passed at 320, 390 and 1440 px in both locales. They verified alphabetical order, all 32 index links, accent- and case-insensitive Greek, alternative names in either language, a query with no matches, reset and focus, localized article navigation and horizontal overflow. Each of the 20 new localized pages returned its document-reading guidance, DefinedTerm, FAQ and language alternates.
