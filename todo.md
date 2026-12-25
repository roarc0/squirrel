# Squirrel work list

Use the [cleanup review](docs/cleanup-plan.md) for scope and [AGENTS.md](AGENTS.md) for the development loop. The September [finance review](docs/finance-review-plan.md) is historical. The [product plan](docs/financial-product-plan.md) contains longer-term ideas.

See the [product brainstorm](docs/brainstorms/squirrel-next.md) for priorities and worked examples. The [investing guide](docs/investing-guide.md) is available in Markdown.

## BTP Rank

- [x] Default to years until repayment and [hide bonds above target](README.md#btp-rank) in suggestions, the table and CSV. Keep later bonds visible in gray on the yield chart. Keep calendar year and modified duration separate.

- [x] [Check payments and settlement](README.md#btp-rank) across MOT issues. Price verified retail schedules, exclude uncertain nominal flows and show settlement, accrual and tax assumptions.

- [x] [Compare bonds by duration or maturity year](README.md#btp-rank). Verify the MOT listing against dated prices, protect the last good cache, explain market score v2 and exercise suggestions, favorites and CSV export on a phone.

## Resources

- [x] Bundle the [investing guide](docs/investing-guide.md) for offline topic search and contextual help. All 15 topics open directly. Drift, overlap, net gain and XIRR work by touch and keyboard without discarding changes.
- [x] Add [Explain this topic](README.md#agent-privacy) to Resources. A [browser test](ui/browser.test.mjs) asks about a PAC share with a private account selected. The fake provider receives only a fixed instruction, the reviewed excerpt and the question. Reading and source links remain available when the model is offline.

## Next investment workflow

- [x] [Unify portfolio structure and geography](README.md#reading-portfolio-analysis). Show color-coded asset weights and account totals beside regional and FX estimates. Scope all three to the selected accounts, currency and PAC scenario. Keep estimates separate from published weights and test account focus, resetting, masked amounts, zero-value positions, rounding and the Ocean accent.

- [x] Connect Overview and Investments chart selections to snapshot comparisons and open current balances from allocation segments. Cover closely spaced date labels, keyboard, touch and masked balances in the [browser suite](ui/browser.test.mjs).

- [x] [Resume reviews and undo recent saves](README.md#review-drafts-and-undo) with separate users, stale-state checks, snapshot recovery and atomic rollback. Migration 19 adds a journal and was rehearsed on both database layouts.

- [x] Add currency-specific portfolio freshness and field-specific reviews for cash, market values and cost basis.

- [x] Show every position in active accounts, including zero market value, zero invested amount and no PAC. Keep separate rows when the same ISIN is held in two accounts. Only the owner decides which positions to remove. A price, PAC change, snapshot or provider refresh must never remove a holding.
- [x] Move bulk [cash entry](ui/src/views/investments/review/QuickCash.tsx) to Accounts. Keep zero rows, last checks and separate currency totals. Confirm unchanged cash only on request.
- [x] Refine one [daily history point](backend/internal/store/snapshot_store.go) across cash and investment reviews. Test separate saves, protected corrections, prior dates, rollback and the previous-day comparison. Retire the separate Overview and sidebar capture actions.
- [x] Recover a [stale review](ui/src/views/investments/review/recovery.ts) in memory. In brainstorm #7, a cash balance changes twice in another tab. The owner keeps the latest amount and the unrelated savings edit. Recheck a combined daily purchase against the updated ledger.
- [x] Track confirmed cash, position value and invested capital separately. Add a **Confirm unchanged** action and an optional review queue. Show the older input date for gain/loss, and flag missing inputs. Test a note edit, a PAC change, a price-only edit, a justETF refresh and a backdated snapshot. None should advance an unrelated confirmation. Start existing confirmations as unknown and preserve them in backup round trips.
- [x] Combine holdings and PACs in one account view. Keep geography and FX in Portfolio Analysis. Group Market Context, optional BTP Rank, Backtest and Sandbox under Tools.
- [x] Put market value, monthly budget, assigned share and Quick entry together in each account header. Keep class colors consistent across holdings and analysis, including zero-value classes in the filters. Flag an account over 100% even if another account has unused budget.
- [x] Compare dated investment values with invested capital per currency. Distinguish the all-account snapshot series from the filtered live balances. Do not infer net contributions or investment performance from changes in value alone.
- [x] Group cash and investment values by account, keep the controls on screen on phones and preview changes and totals per currency.
- [x] Extend the [review](ui/src/views/investments/review/) to direct cost basis edits, additions and removals. Distinguish stopping a PAC, closing a position and deleting an erroneous entry. Show a before/after review by account and currency. Cancel must leave the database unchanged.
- [x] Extend the [atomic amount and snapshot update](backend/internal/service/snapshot_service_test.go) to changes in the set of positions. Keep historical entries and shared instrument metadata unchanged when a position is removed. Test rollback, [concurrent edits](ui/browser.test.mjs), a zero-value position with no PAC and the same ISIN in multiple accounts.
- [x] Show which positions the account, search, asset class and review filters exclude.
- [x] Open a filtered set of investments or just overdue cash and positions in the [review](ui/src/views/investments/review/review.test.ts). Preserve pending edits and full snapshot totals across filters.
- [x] Flag incomplete cost basis across Investments, Overview and historical gains. Link the warning to the affected rows.
- [x] Add [ETF Explorer](ui/src/views/explorer/) under Instruments → Discover. Show up to three distinct exposures per category using Finder scores. Cover duplicate benchmarks, missing fees, excluded regions, comparison, starring and returning from details.
- [x] Add [Portfolio Analysis](ui/src/views/investments/analysis/) with dated justETF weights, direct stocks, overlap by security ISIN, per-currency PAC previews and an optional combined EUR valuation. Keep shared-index diagnostics separate from measured overlap.
- [x] Trace asset classes, regions, countries, currencies and sectors to amounts by position and account. Keep converted cash separate, combine a hedged position’s contributions to the same currency and reconcile rounded amounts in the [detail view](ui/src/views/investments/analysis/Contributions.tsx).
- [x] Split exposure by fund in Portfolio Analysis. The direct holding and two funds in brainstorm #3 identify €360 today and €383 after the PAC. With the second fund’s incomplete list, only €300 is identified today.
- [x] Explain missing exposure in [Portfolio Analysis](README.md#reading-portfolio-analysis) and expanded ETF positions. In brainstorm #11, a 40% gap on €10,000 leaves €4,000 unknown. The [browser test](ui/browser.test.mjs) covers missing profiles, partial reports, retry, hidden amounts and a zero-value fund receiving its first PAC.
- [x] Compare [research changes](ui/src/views/investments/analysis/changes.test.ts) after a single or batch ETF refresh. Brainstorm #10 identifies €800 more on an unchanged €10,000 position. Check both dates, missed lookups, hidden amounts, unchanged coverage with different weights and concurrent edits.
- [x] Inspect a [backtest month](ui/src/views/backtest/ReturnHeatmap.tsx) and highlight the interval on both charts. The April example from brainstorm #25 reconciles €10,000 + €500 deposited − €100 lost = €10,400. The first observation already includes the opening deposit.
- [x] Compare two or three [equally funded strategies](README.md#backtesting-a-pac) from PACs, Sandbox or individual ETFs. Keep combined account runs separate. The [browser test](ui/browser.test.mjs) checks the source handoff, instrument replacement, private amounts, stale inputs and unchanged holdings for brainstorms #14 and #26–28.
- [x] Replay [each eligible starting month](backend/pkg/backtest/starts.go) for brainstorm #37. Sixteen shared years yield 157 three-year windows and 13 fifteen-year windows. Compare balances and annualized returns to daily simulations across all five horizons and three rebalancing schedules.
- [x] Add cancellable [owned ETF refresh](ui/src/views/investments/analysis/refresh.ts), partial-failure retry, shared filters, optional columns and expandable snapshot history.
- [x] Keep allocation targets and PACs independent. Show drift and simulate a monthly contribution from the target gaps.
- [x] Add dated activity, cash-flow-aware period returns, contributor ranking and matched EUR benchmark comparison. Never populate historical flows from balance changes.
- [x] Expand individual [contributors](ui/src/views/investments/performance/PerformanceReport.tsx) without leaving the account report. In brainstorm #34, 20% on €100 adds €20 and −1% on €9,900 loses €99. The combined loss is €79. Hide balances also masks a previously calculated benchmark gain.
- [x] Bring targets, drift and ETF exposure into Holdings. Trace securities across funds and accounts. Compare twelve monthly contributions with the saved PAC.
- [x] Record reviewed statement activity and closing values in the same transaction as amount edits and an optional snapshot. Explain period results and guide missing entries in Performance.
- [x] Add four local Agent checks with source dates and no model access to activity or targets.
- [x] Rehearse migration 17 and rollback on a private copy. Verify old records and test backup v3 round trips.
- [x] Check [iShares](https://www.ishares.com/uk/individual/en/compliance/terms-and-conditions) and [Vanguard](https://www.vanguard.co.uk/professional/terms-and-conditions) for broader holdings coverage. Treat the availability of a download separately from permission for automated ingestion.
- [ ] Source licensed dated issuer holdings with validated security identifiers before automating further coverage. Preserve unknown weights and handle omissions.
- [x] Add [Quick entry](README.md#quick-entry) for manual values, signed gains, bank totals and local statement imports. Reconcile daily movements with the account ledger before saving.
- [x] Resolve statement conflicts in [Quick entry](ui/src/views/investments/review/MovementConflict.tsx). In brainstorm #8, a second €6 purchase brings a saved €5 to €11. The same review replaces a fee and keeps the original sale. A concurrent change blocks the save.
- [ ] Link transfers between accounts. Require explicit reconciliation before combining them.
- [ ] Make archived positions inspectable separately from active totals.

## UI and engineering pass

- [x] **Shared state and performance.** Keep ETF favorites in the active profile. Test overlapping clicks, rollback and navigation without reloading the catalog. Parse each search once, reuse sort keys and fetch chat history only when opened.
- [x] **Feature boundaries.** Isolate [ETF performance](ui/src/views/finder/PerformanceChart.tsx), [alternatives](ui/src/views/finder/InstrumentAlternatives.tsx), [chat history](ui/src/views/agent/ChatHistory.tsx) and [backtest results](ui/src/views/backtest/PortfolioResults.tsx). Test custom dates, keyboard navigation and reselecting a portfolio mid-analysis.
- [x] **Interactions and financial labels.** [Keep failed deletes recoverable](docs/ui-refresh.md#failed-requests), confirm chat deletions and show table action labels on focus. Share signed amounts and percentages. Check missing values, rounded zero and hidden balances.

- [x] **Development checks.** Test desktop and phone layouts, accessibility, unused modules, cycles and initial JS size. Capture a screenshot and trace on browser failures. Document the verification loop. Checks cover geometry and named controls. Static import cycles, unreachable runtime files and initial JS over 240 KB gzip fail the build.
- [x] **Charts.** Share pointer, touch, keyboard, tooltip and crosshair behavior across Overview, Investments, Backtest, Instrument Detail and Market Context. Align axes, full dates, legends and colors. Support drag zoom, double-click reset and keyboard inspection of both endpoints.
- [x] **Error recovery.** [Share panel reads and retry controls](docs/ui-refresh.md#failed-requests). Distinguish stale balances and failed ETF comparisons from confirmed results. Preserve market source warnings and pre-refresh ETF weights across failed reads. Test that retry never repeats a save or a provider refresh.
- [x] **Editor consistency.** Keep Save and Cancel together in account, investment, instrument and snapshot editors. Check zero amounts, failed saves, retries and cancelled drafts in the browser. Remove duplicate sidebar labels, source badges and save confirmations while retaining links and status details.
- [x] **Instrument Finder.** Compact toolbar, advanced filters, dense table with a pinned identity column. Isolate catalog matching, import and sync. Generate repeated filters from one definition.
- [x] **Navigation.** Restore list scroll, sort, selection and draft backtests on return. Respect Back and Forward. Keep temporary state in memory and isolate users.
- [x] **Startup.** Overview skips catalog and rates. Navigation warms page code on hover and focus. Five local Chromium loads with disposable data gave a median of 376 ms before and 77 ms after until Overview appeared in the DOM. With an 800 ms catalog delay the medians were 1,150 ms and 82 ms. The [browser checks](ui/browser.test.mjs) cover request counts, retry, an empty catalog and a delayed PAC handoff.

## UI refresh

See [the full plan and worked examples](docs/ui-refresh.md) for behavior and acceptance checks.

- [x] 1. Align visual hierarchy, surfaces, typography, focus and motion across themes.
- [x] 2. Refresh Investments with a compact summary, history, allocation and visible zero positions.
- [x] 3. Make Accounts responsive, with expandable details and inline cash edits.
- [x] 4. Add account and holding actions to search and improve cross-navigation.
- [x] 5. Explain a reviewed period with an interactive waterfall and linked entries.
- [x] 6. Unify table controls, sorting, selection and responsive behavior.
- [x] 7. Compare screenshots in both themes and check keyboard access on desktop and phone.
- [x] 8. Separate App, Sidebar and global style responsibilities and profile initial JS.

## Next decisions

- Migrations 16 and 17 and their rollback were rehearsed on private copies. Preserve the legacy PAC amount column and existing identifiers. Stop on any nonzero legacy amounts.
- Check external use before retiring REST reclassification. Verify provider parsing against a small opt-in live sample.

## P0 — Security and data integrity

- [x] **Make holding updates genuinely partial.** Presence-aware patch fields preserve every omitted value while still allowing explicit zero/false updates; regression-covered.
- [x] **Enforce chat ownership end to end.** Active jobs are keyed by user plus session, status/stop/stream attachment are scoped, and saved-session collisions cannot replace another user's messages; two-user paths are covered.
- [x] **Carry authenticated identity into AI tool calls.** Detached background jobs retain the authenticated identity in context without exposing bearer tokens to the model.
- [x] **Make AI tools read-only by default.** An explicit method allowlist exposes only read operations, and the system prompt no longer advertises mutations.

## P1 — Bug fixes and reliability

- [x] Share [local agent startup](backend/internal/localai/) across just, YAML and in-app reloads. Report model readiness in the Agent menu and check chat on a disposable database.
- [x] Render Agent formulas and supply annual and daily cash projections from saved account tiers without sharing notes.
- [x] Verify local model and context switches, restore the previous model on failure, resume interrupted downloads, and collapse chat options and quick checks.

- [x] **Fix profile persistence in the default no-auth setup.** The built-in local profile now saves under the same stable empty-user identity as other local data, and UI save failures are reported.
- [x] **Use one complete, presence-aware profile contract.** Partial updates preserve untouched fields; active tab, theme/accent, sanitized AI settings, and draft portfolios sync through the profile while API keys remain session-local.
- [x] **Derive cash diagnostics from the stored profile.** Summary uses a positive goal, falling back to expenses times months in the base currency.
- [x] **Make backup round trips exhaustive and versioned.** `user_description`, chat history, and starred BTPs now round-trip in v2; configuration and API keys stay excluded. README documents the transactional JSON format.
- [x] **Make “Update situation + snapshot” one transaction.** Snapshot failure now rolls back account and holding changes; trigger-backed regression-covered.
- [x] **Use local calendar dates in snapshot forms.** Both snapshot screens share a tested local `YYYY-MM-DD` helper instead of UTC conversion.
- [x] **Reuse cached market data in Geo Radar.** Stored EUR/USD data is reused, a live request occurs only on cache miss, and the UI shows observation date/source without a hard-coded rate.
- [x] **Return actionable AI errors and bound chat input.** Typed stream errors reach the UI; IDs, provider settings, titles, roles, counts, messages, histories, tool payloads, and portfolio context are bounded and validated.

## P1 — UI and accessibility

- [x] **Build a real narrow-screen navigation.** Phone layouts now use a labelled Mantine burger/drawer around the existing sidebar; navigation closes the drawer and desktop collapse remains independently persisted.
- [x] **Make invisible controls keyboard-visible.** Table actions reveal on `:focus-within`, icon-only controls have accessible names, decorative SVGs are hidden from assistive technology, and reduced-motion preferences are honored.
- [x] **Show persistence and recovery states.** Replace best-effort silent saves with saving/saved/error feedback; add Retry to initial-load errors and keep the last usable data on refresh failures.
- [x] **Apply display preferences consistently.** Restore theme/accent from the profile, use the selected currency symbol instead of hard-coded `€` in Settings, and explain when figures remain in their original currency.

## P1 — Tests and delivery

- [x] **Make the default test suite hermetic.** ECB and MCP defaults use local fixtures/`httptest`, live probes require `SQUIRREL_INTEGRATION=1`, and `just test` builds the required embedded assets first.
- [x] **Add financial golden cases.** Locked down tiered interest/tax rounding, boundary transitions, BTP zero-coupon closed form, matured/invalid bond boundaries, and multi-currency separation.
- [x] Keep the Overview wealth chart in the initial viewport, with all curves enabled. [Browser tests](ui/browser.test.mjs) cover three screen sizes, pointer and keyboard inspection, hidden balances and separate tax and account fees.
- [x] [Phone journey](ui/browser.test.mjs) covers profile save failure and retry, backup preview/cancel/restore, snapshot confirmation and legacy navigation.
- [x] Extend the browser journey with partial catalog imports. Only failed ISINs remain selected for retry. Interrupted replies, failed session loads and title-only renames are covered. The service tests cover provider failures separately.

## P2 — Doable features

- [x] **Compare snapshots** by currency and ISIN. Show the largest value changes, distinguish missing data from zero and keep aggregate corrections separate. See [history tests](ui/src/views/investments/history.test.ts).
- [ ] Consider an optional short note on snapshots. Preserve existing dates and include notes in backup round trips.
- [x] [Import a bank statement](README.md#quick-entry) for one account with reusable column mapping, ISIN matching, explicitly approved new holdings, missing and unusual value checks, and total reconciliation. Browser tests cover the worked example in brainstorm #4.
- [ ] **Import new accounts in bulk.** Preview multiple accounts and their holdings, check duplicates, back up before importing and commit validated rows together.
- [ ] **Offer an optional consolidated base-currency view.** Enable it only for multi-currency portfolios, display the FX rate/timestamp, and always retain original-currency totals.
- [ ] **Surface reference rates only in context.** Hide the standalone noise by default and show the rate, spread, effective yield, source, and freshness beside accounts that actually use a linked tier.
- [ ] **Version ranking rules.** Display the instrument scoring version and factor weights so old recommendations remain explainable after tuning.

## P2 — Refactoring and performance

- [x] Share [metric cards](ui/src/components/MetricCard.tsx) and [risk definitions](ui/src/utils/riskMetrics.ts) across instrument research and Backtest. Use the same cards for market signals and Sandbox. Keep chart month ends consistent, including February in leap years.
- [x] Reuse [loading states](ui/src/components/LoadingStatus.tsx) across panels and move [Sandbox drafts](README.md#sandbox-drafts) onto the shared editor and table. Cover cancellation, missing costs, zero weights and euro-to-cent conversion.

- [x] **Retire the legacy `api(path, init)` facade.** Use the generated Connect clients. Market, agent and exposure mappings now use generated field names and types.
- [x] **Modernize Mantine theming & CSS cleanup.** Replaced manual DOM mutations with native `CSSVariablesResolver` and consolidated CSS accent rules.
- [x] **Extract UI modals & route-based code splitting.** Load routes and the update and search dialogs on demand. The current entry chunk still triggers the Vite warning.
- [x] **Backend structured logging and globals cleanup.** Converted BTP package to `log/slog` and eliminated package-level globals (`globalChatJobs`, `activeDownloads`) on `Server`.
- [x] **Delete verified dead UI code and break the `App.tsx` import cycle.** Remove unused `SettingsModal`, `DraftPortfoliosModal`, alias views, dead types/wrappers, and obsolete panels; move only actually shared table/chart helpers out of `App.tsx` (roughly 700+ removable lines before CSS cleanup).
- [x] **Remove `samber/lo`.** Replaced with standard idiomatic Go loops in diagnostics; dropped third-party dependency from `go.mod`.
- [x] **Query instruments directly by ID/ISIN.** Replaced full-table catalog scans in `GetInstrumentByID` and `GetInstrumentByISIN` with direct indexed SQL queries and shared `scanInstrument` row scanner.
- [x] **Consolidate Investments.** Keep the position editor, PAC calculations and allocation tests with [Investments](ui/src/views/investments/).
- [x] **Stop full-app reloads after every mutation.** Cached shared instrument catalog in memory; holding/account/snapshot mutations reload only user portfolio slices without re-downloading thousands of instrument records.
- [x] **Share one feature map.** [AGENTS.md](AGENTS.md) and [CLAUDE.md](CLAUDE.md) cover ownership, regression tests and safe local development.
- [ ] Verify sources for euro-area forward inflation, real yields and European equity volatility before reintroducing those indicators. Keep unverified legacy research rows separate from sourced history.

## Later / evidence required

- Saved filters only after repeated use shows the current filters are painful.
- Full transaction/order/dividend/PAC history, broker sync, automatic trading, tax returns, personalized financial advice, and unattended scraping remain out of scope.
- Do not add a state framework, repository layer, plugin system, or background queue unless measured complexity or scale requires one.
