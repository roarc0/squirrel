# Squirrel UI refresh

Make a monthly review easy on a laptop or phone. Start with the shared visual language, then Investments, Accounts and tables. Refine navigation and Performance around those screens. Check both themes throughout. Keep the work list in [todo.md](../todo.md).

Examples use invented data. Preserve existing storage, account ownership, amount confirmations, snapshots and calculations. Always show saved zeros. Keep currency totals separate, label filtered views, and protect hidden amounts in every interaction.

## 1. Visual design

Use consistent type, spacing, borders, surface depth, headers, toolbars and action hierarchy. Line up financial figures with tabular digits and right-aligned amounts. Reserve strong color for the primary action and meaningful status. Keep all accent options, readable light and dark themes, keyboard focus, gentle transitions and reduced motion. Match loading geometry to the finished workspace.

Use `--canvas` for the page, `--surface` for cards and dialogs, `--quiet` for inset panels and `--line` for borders. These colors live in [styles.css](../ui/src/styles.css). [userTheme.ts](../ui/src/utils/userTheme.ts) applies them to Mantine controls and provides `seriesColor` so switching accents keeps chart lines distinct. The [browser suite](../ui/browser.test.mjs) checks Market Context and search against the sidebar in both themes.

[LineChart](../ui/src/components/LineChart.tsx) starts with every series enabled. Use its legend to toggle individual lines. The axis and tooltip show the same dates, including the day when available. Arrow keys move one point. Home and End inspect the first and last points in the visible range. Drag to zoom and press Escape to reset.

[EditorModal](../ui/src/components/EditorModal.tsx) keeps Cancel and Save in view while fields scroll. Account, investment, instrument and snapshot editors use it. Enter in a field leaves saving to the Save button. A failed request keeps the draft open with the error beside the actions. Check that blank required amounts stop submission and explicit zeros still save.

Use [signedMoney and signedPercent](../ui/src/utils/format.ts) for changes. Money takes minor units and a currency. A gain of 125 EUR cents displays as `+€1.25` in the English test locale. A return of 1.25 percentage points displays as `+1.25%`. Use `percent` for inputs in basis points. A missing amount displays as a dash, zero is neutral and a masked amount has no sign.

### Failed requests

Use [useRead](../ui/src/hooks/useRead.ts) for a panel that loads one resource. Pass a stable function that accepts an abort signal. Changing the selection cancels the previous request. [LoadError](../ui/src/components/LoadError.tsx) keeps the reason and Retry button beside the affected data. Retry repeats a read only. Keep explicit saves, undo and provider refreshes separate.

For example, if the account save succeeds and the portfolio reload fails, keep the previous balances visible with a warning until a read succeeds. If the ETF comparison service fails, show any local matches as incomplete. Only report an empty result after a successful lookup.

For destructive changes, pass the write to [useConfirmDelete](../ui/src/components/ConfirmDeleteModal.tsx) and let failures reach the dialog. Keep the affected record and consequences visible on failure. Only an explicit confirmation may repeat the write. A chat history read failure offers a separate Retry action that only lists conversations.

## 2. Investments

Keep holdings and PAC together. Compare current weights, target weights and future contributions using distinct labels. Keep the chart and primary totals high on the page. Put account and currency scope where it applies to all four tabs. The sketch shows selected rows.

```
Investments                                 Update values   + Add
All accounts ▾    EUR ▾                             3 need review

€124,530               +€14,530             €1,200/mo
Market value           Unrealized gain      Monthly PAC

╭─────────────────────────────┬──────────────────╮
│ Portfolio history           │ Allocation       │
│                             │ Equity     72%   │
│                             │ Bonds      23%   │
│                             │ Other       5%   │
╰─────────────────────────────┴──────────────────╯

Holdings & PAC    Analysis    Performance    Targets
Search investments…                         Filters   Columns

Trade Republic                                         €84,530
Investment       Value      Gain     PAC      Checked
VWCE           €42,000      +12%     €600     Today
EIMI           €12,300       +8%     €200     12d ago
AGGH                €0         —       €0     Unknown
```

Search must leave the underlying allocation unchanged. Clearly distinguish all-account snapshot history from current filtered totals. A zero value, no PAC and a missing confirmation are three different states.

## 3. Accounts

Replace the wide default table on phones with compact expandable account rows. Keep cash, investments, total assets, net monthly interest, effective rate and last confirmation easy to find. Show tier thresholds, references, spreads, source dates, taxes and available fees on demand. Reuse reviewed amount writes for inline cash editing. Keep bulk Update cash, restore and archive available. Test an explicit zero and cancellation.

## 4. Contextual navigation

Search accounts, holdings and catalog instruments in the command palette. Offer relevant actions such as **Update this account**, **Compare this ETF** and **Open in Backtest**. Preserve scope and return navigation. Keep phone and desktop shortcuts consistent. Avoid leaking data across user switches or silently replacing a simulation draft.

## 5. Explain the result

Use the monthly review example from brainstorm #1. A balance moving from €10,000 to €10,420 can still mean a loss. With reviewed flows, show these steps as a waterfall.

```
Balance increase          +€420     €420
Contributions             −€500     −€80
External dividends         +€20     −€60
External fees               −€5     −€65
Net investment result               −€65
```

Each step opens its supporting entries. Reuse the existing calculation. If the closing value is missing, offer the dated entry form instead. A snapshot difference alone cannot establish performance.

## 6. Tables

Use shared sorting, column selection, active filters, spacing and responsive behavior. Keep the identity column in view while scrolling wide tables. Check keyboard operation, narrow screens and clearing filters. Keep feature-specific rules beside their owners.

## 7. Visual regression and accessibility

Compare deterministic screenshots in Chromium on desktop and phone, in light and dark modes. Use disposable fixtures, disable animation during capture, check accessible names, focus and keyboard navigation. Leave failures in ignored local artifacts. Review any baseline change before accepting it.

## 8. Frontend organization and startup

Split routing and startup data responsibilities out of App where practical. Simplify Sidebar and move private styles out of global CSS. Inspect the roughly 726 KB minified entry and measure the cold path before retaining another split. Keep the 240,000 byte gzip budget and prevent additional requests for unused data. Run focused tests, then just verify, just smoke and just check-ui.

### Startup measurements

A local production source map attributed about 206 KB of the 727 KB minified entry to React DOM, 176 KB to Mantine Core and 99 KB to Protobuf. These libraries participate in startup. The refactor kept the existing lazy page boundaries. In two consecutive sets of five cold Chromium loads on an invented portfolio the Overview medians were 84 ms before and 111 ms after reorganizing the modules. With an 800 ms simulated catalog delay the medians were 123 ms and 81 ms. Neither version requested the catalog on Overview. The observed timings varied in both directions. Recheck with the same build and machine before considering another split.
