# Visual review of PolicyWallet

December 2026 · Runtime eb3ffcda · Synthetic records only

## Interaction and accessibility defects

| Surface | Evidence before correction | Change and acceptance check |
|---|---|---|
| Greek scenarios at 320 px | A 288 px control needed 303 px. The document had no horizontal scroll, so the first layout check missed it. | Six choices now wrap within one column on phones and two on wider screens. The active topic has aria-current. The owner browser test measures text bounds and selects the child abroad scenario. |
| Value periods | A selected period could only be distinguished visually. The previous term was difficult to compare on a narrow device. | Month, year and prior year share a labelled navigation group. The chosen link identifies itself to screen readers. Each amount includes a period for screen readers. The test switches to the month and back. |
| Agent queue | At 320 px the action and date squeezed the client name and explanation into a sliver. Long bottom labels competed with one another. | The client has a separate line with wrapping. Date and action share the following line. Short labels and singular forms fit English and Greek. The desktop layout stays horizontal. |
| Admin dashboard | Four initial main-region scans reported insufficient contrast on latency text. | The contrast fix cleared all four scans. The legacy admin console still uses English operational labels under either language preference. |

## Design refinements

- The value report shows today’s recorded premium above the period selector. Aligned categories make it possible to compare two years or adjacent months without matching two separate lists. A dash with a legend indicates an absent amount. The report keeps paid premiums, used benefits, negotiated savings, personal estimates and subscription invoices separate.
- A price increase uses neutral styling. The first and last term remain visible alongside the difference, with changes tied to available evidence.
- Emergency contacts and claims avoid repeating a policy number already present in the heading. The missing-number case directs owners to the original or their advisor.
- The Greek review home keeps one recommended action above the remaining agenda. Synthetic member and provider names retain the language in which they were entered.

## Inspection method

On the optimized build, inspect main content for headings, horizontal scrolling, internal control overflow and axe WCAG 2 A/AA and 2.1 A/AA findings. Use 320 and 1280 px in both languages on the ten review destinations, owner dashboard, wallet, protection, wellness, advisor and admin dashboards. Inspect representative screenshots and exercise keyboard disclosure, period links, topic navigation and upgrade dismissal separately. Use the [scorecard](PRODUCT_QUALITY_SCORECARD.md) for counts.

The scan covers initial main regions. It cannot certify accessibility, all expanded controls or physical devices. Independent assistive technology review and localization of the wider operations console remain separate work.
