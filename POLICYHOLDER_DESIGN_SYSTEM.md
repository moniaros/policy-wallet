# Policyholder design system

Use [globals.css](app/globals.css), the existing component library and AppShell. Scope workspace-specific rules to the policyholder root so professional screens retain their navigation. Use the existing foreground, muted foreground, primary, surface, border and semantic tokens across themes. Reserve mint for legible emphasis on dark surfaces.

| Surface | Implementation contract |
|---|---|
| Shell | One page heading, main content landmark and predictable back destination. Use pw-page-shell and existing responsive containers. Keep mobile destinations stable, respect safe areas and reserve space for fixed navigation. |
| Hierarchy | Use the shared heading scale, body text for explanations, captions for metadata and tabular digits for comparable amounts. Wrap long names, policy numbers and Greek labels. |
| Groups | Use pw-card and shared padding, radius, border and elevation. Use dividers for related rows. Reserve raised surfaces for menus, dialogs and transient actions. |
| Actions | One visually primary next step. Use pw-primary-button, secondary links and labelled Lucide icons. Aim for 44 CSS pixel controls. Keep the focus outline visible and restore focus after closing an action menu. |
| Fields | Use pw-input, persistent labels, explicit units and associated error feedback. Keep entered values after recoverable failure. Never rely on placeholder text for a label. |
| Navigation | Use links for destinations, buttons for actions and tabs for related sections. BillingPeriodPicker is a single radio group with arrow, Home and End support. |
| Tables and charts | Keep row identity and units visible. Allow a labelled table region to scroll independently. Include a text equivalent for graphical values. Use text with every status color. |
| Feedback | Present loading, empty, blocked, failed and complete states separately. Announce errors and changes. Offer manual entry when a document cannot be read. |
| Overlays | Use existing dialog and sheet primitives. Give each a title, focus containment, close control and reachable footer. Do not hide required information inside a tooltip. |
| Motion | Respect reduced motion. Keep sticky headers clear of focused sections. Avoid animating content into a different reading order. |

Check the narrowest layout first, then tablet and desktop. Repeat in Greek and English, light and dark themes, keyboard-only navigation and enlarged text. These are review standards, not a declaration of conformance.

## Wallet dialogs

Render batch upload and comparison in the document body. Use [useWalletDialog](hooks/useWalletDialog.ts) to keep the workspace inert, contain focus, support Escape and restore scrolling. Only the content area scrolls. Leave actions visible above device navigation and keep disclosures with the content. Wrap filenames and contract references. On narrow screens group comparison values by field and prefix each value with the policy index and insurer. Preserve selection order when adding another contract. Keep the table headings available to assistive technology.

Use one main landmark and one page heading. Keep closed navigation out of keyboard order. A styled drop target needs a real file input with a visible keyboard focus indicator.

## Permission controls and payment feedback

Stack access choices at narrow widths. Each choice includes a title and an explanation of what it permits. Expose its selected state with aria-pressed. Reset the next invitation to view access. A revoke confirmation identifies the recipient and keeps cancellation separate from confirmation.

Use a check mark only for verified access. Pair a clock with payment processing and a question mark with an unverified result. In either unresolved state, make the account and help reachable without initiating a second payment.

## Short screens and asynchronous controls

Reserve 16px around the recovery dialog, cap its height against the dynamic viewport and scroll inside it. Focus the next field when the step changes. Escape and Close clear sensitive inputs and return focus to the launcher. Keep recovery errors near the form. A stale link leads to a replacement action.

Use pressed buttons for the inbox and delivery history. Retain the selected view on reload. While a read is saving, prevent conflicting history changes. Leave the unread control available for retry on failure. In family access confirmations, distinguish Back from the action that ends access.

## Upload progress and navigation

Give the progress screen one visible heading. Move focus there after upload and on a manual status check. Use a status region for results and an alert for an interruption. Keep the first file picker and manual-entry link above the actions in normal flow. Size mobile policyholder tabs to their labels with at least 44px per target. Measure the label within its tab as well as overall page overflow.

## Terms and comparisons

Show the saved term price and its label together. Keep the three card actions together at 320px. Reserve the blue information badge for states such as a future start and show its date on the detail page. Use the shared RenewalComparison for both workspaces. In a narrow container each field spans the row above the two aligned values. Keep both dated sources reachable by keyboard and touch.

## Coverage disclosures

Use one list for each side of the coverage breakdown. Keep the descriptive label and status badge visible when a row wraps. Let the value move below its label on a narrow phone. Use neutral exclusion styling, text for declined options and a dated or original source wherever available. Shared term formatting serves the detail, portfolio and professional verification views. Review disclosure buttons expose expanded state and allow 44px of vertical space.

## Reminder controls

Keep date guidance by its field. Explain invalid dates in text, expose the error to assistive technology and disable scheduling until the date is valid. Preserve the saved reminder without preselecting a fresh health consent. Keep the undo action available. Name notification links for the destination.

Use the chip's foreground for both its label and value on tinted surfaces. Emphasize the value with weight. Calendar controls wrap at narrow widths. Associate the date and local time with visible labels and announce rejected downloads inline. Name each disclosure by purpose and deadline for screen readers.

### Wallet actions

Keep the actions menu anchored to the row trigger. On open focus its first choice. Arrow keys wrap, Home and End reach the boundaries, and Escape restores focus. Opening Documents or Items to review from a link expands that section and focuses the heading control. Keep reading actions separate from sending. The shared confirmation dialog identifies the recipient and consequence before a question leaves the wallet.

Place the review count separately from reportable totals. When all findings need review, show only the review count. Explain why the group is under review and omit the advisor action. For an eligible finding, replace the send action with Open conversation as soon as the conversation exists.

### No connection

The offline page works without scripts or downloaded fonts. Keep the language link beside the brand and show the saved time above the insurer. Put the number on its own line inside the call link. Keep a visible focus outline and allow space for device insets.

On a 320px saved card, keep the language control on its own row with the offline icon. Give the Greek heading the full available width. Offer a single wallet link even when there are no contacts. Avoid repeating the refresh hint in the empty state.
