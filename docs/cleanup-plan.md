# Squirrel cleanup and recovery plan

Reviewed 24 December 2026 at `b26dacf` · Original findings · No migration applied

## Implementation status

The numbered findings below describe the original baseline. The [work list](../todo.md) tracks remaining decisions. Local rollout verified the pre-restart copy and preserved portfolio records. The initial rollout required no schema change. The subsequent amount checks upgrade and v15 rollback were rehearsed on separate copies, comparing every original application column.

| Area | Changes and checks |
| --- | --- |
| Recovery | [SQLite rehearsal](../scripts/recovery_test.py) covers two layouts, WAL, refusal to overwrite and drift. [Store tests](../backend/internal/store/recovery_test.go) cover incomplete archives, linked rates, empty replacements, snapshot scope and admin profile collisions. |
| Workflow | [Agent instructions](../AGENTS.md) and [CI](../.github/workflows/ci.yml) share bootstrap and verification. Development and [browser checks](../ui/browser.test.mjs) use temporary databases. Startup and Google login no longer claim data. |
| Portfolio | [Account positions](../ui/src/views/investments/AccountHoldings.tsx) show every holding with its actual weight and PAC share. [PAC examples](../ui/src/views/investments/pac.test.ts) cover contribution weighting and residual cents. Summary owns the reserve target. Positive stored goals are preserved, including possible older defaults. |
| Investment records | [Migration 17](../backend/internal/store/migrations/00017_investment_records.sql) adds two empty tables. [Store tests](../backend/internal/store/investment_records_test.go) cover isolation, stale targets, account currency, position removal and backup v3. Restore a verified pre-upgrade backup to a separate path for rollback. Dropping populated tables would discard new records. |
| Statement review | [Transaction tests](../backend/internal/service/snapshot_service_test.go) cover duplicate entries, snapshot conflicts, stale holdings, foreign accounts and zero closing values. [Browser tests](../ui/browser.test.mjs) cover cancellation, reviewed results, target drift and tracing security exposure. These workflows use the existing v17 tables. |
| Exposure | [Portfolio Analysis](../ui/src/views/investments/analysis/) combines positions per currency and preserves unknown weights. The [profile parser](../backend/internal/justetf/holdings.go) keeps security dates separate inside the existing composition JSON. [Scope tests](../backend/internal/service/composition_test.go) cover active accounts and zero positions. |
| Status | [Value editor](../ui/src/views/investments/review/UpdateSituationModal.tsx) groups cash and holdings by account with per-currency totals. [Amount checks](../ui/src/components/LastCheck.tsx) flag unknown dates and checks at least seven days old. [Migration 16](../backend/internal/store/migrations/00016_amount_confirmations.sql) adds three columns without inferring any dates. |
| Market context | [FRED T5YIFR](https://fred.stlouisfed.org/series/T5YIFR) uses US Treasury yields. [Cboe](https://cdn.cboe.com/resources/indices/governance/Volatility_Index_Methodology_Selected_Broad_Based_Index_Equity_and_ETF_Volatility_Indices.pdf#page=14) discontinued EVZ. Exclude the mislabeled euro expectation, its derived yield, substituted European volatility and unverified recession scores when reading the old research cache. Retain all original rows. |
| Structure | [Feature map](../AGENTS.md#keep-features-self-contained) is shared with [Claude](../CLAUDE.md). Each of the agent, market context and investments views owns its private components and mappings. |
| Research | [Provider fixtures](../backend/internal/justetf/justetf_test.go) cover pagination, ambiguous matches and partial profiles. [Persistence tests](../backend/internal/service/refresh_persistence_test.go) cover imports, conflicting histories, failed writes and restart. Missing facts for newly discovered funds can still use legacy inference where the schema requires a value. |
| Agent and UI | [Fake model](../backend/internal/service/chat_stream_test.go) covers denied search, interruption, replay and expired jobs. [Route tests](../ui/src/utils/routes.test.ts) keep old paths working. TypeScript rejects unused declarations. |

The initial changes keep migrations 1–15, RPC paths, historical data, the legacy REST entry point and old links. Holdings and PAC shares now share one list. Snapshot history compares market value to invested capital.

Squirrel records manually maintained cash, investments and dated snapshots. justETF supplies shared product research and historical returns. It cannot tell us what the bank bought, how much was invested or how a bank handles recurring contributions (PACs). Keep those sources separate.

[Delivery order](#delivery-order) · [Database and rollback](#a-recovery-and-database-decisions) · [Agent workflow](#c-make-each-development-session-leave-a-better-starting-point) · [Dependency rehearsal](#d-dependency-rehearsal) · [Investment workspace](#investment-workspace-after-cleanup)

## What was verified

| Check | Result |
| --- | --- |
| Existing database vs fresh SQL migrations | A private temporary copy including the write-ahead log passed SQLite integrity and foreign-key checks. Both schemas reached Goose 15. One extra column and two missing checks matter. Details below. |
| Destructive actions | Reproduced both findings 1 and 2 with invented accounts in memory. No real restore, write or application startup. |
| Baseline in a clean source archive | Go tests initially failed on missing embedded files. After building the Buf image and UI, Go tests, short race tests, 37 UI tests and the production UI build passed. |
| Additional checks | Local Buf 1.73.0 reported 10 package-name and two streaming response-name violations. Go vet flagged a protobuf lock copy. CI pins Buf 1.72.0. |
| Dependency rehearsal | Tested in isolation with Go 1.27.1 and Node 26.12.1. Updated builds, Go tests, short race tests and 37 UI tests passed. npm audit went from one critical and one high package finding to zero. The same vet issue remains. |

## Must fix

1. **An incomplete restore can erase a profile.** In `backend/internal/store/system_store.go:343–400`, a file containing only `{"version":2}` passed validation and committed the deletion of a seeded account. The confirmation in `SettingsView.tsx:128–145` cannot tell whether the file is complete. Validate the version-specific envelope and sections before deletion. Distinguish missing fields from legitimate empty exports, including older null slices. Preview counts, require deliberate confirmation of an empty replacement, and validate account, tier, holding, PAC total, date, ISIN and reference-rate dependencies. Test v1/v2 imports, malformed and partial files, late failures and unaffected second users. Refuse any ambiguous replacement.

2. **Deleting one currency row removes the entire date.** `snapshot_store.go:67–153` lists one row per currency under one ID. `OverviewView.tsx:474–475` confirms one amount and deletes by ID. With EUR and USD both rows disappeared. Present a single dated snapshot with all affected currencies in the confirmation. Make changing its date equally explicit. A same-date save also replaces all entries (`snapshot_store.go:42–51`). Require explicit overwrite from both save flows. Preserve detailed entries on date-only edits and retain the existing warning for aggregate corrections. Test cancellation, duplicate dates, two currencies and two users.

3. **A version number alone cannot certify this database.** Earlier changes rewrote migration 1 (`b8402f4`, `cf4d449`). Older files therefore differ from clean installs. JSON export serializes the account budget and holding shares, omits the leftover holding amount and excludes shared catalog/history. It also reads sections separately (`system_store.go:123–334`). Wrap all export reads, including chat lookups, in one read transaction using the same transaction handle. With one connection, calling the parent DB mid-transaction can stall. Test concurrent updates and restore into a fresh database with linked rates. Use the full-file recovery procedure below before changing storage.

4. **A tab change can overwrite unrelated preferences and favorites.** `useProfile.ts:57–190` marks a failed load as saved and later writes the entire profile. `App.tsx:142–155,292–297` reloads the profile with portfolio data and saves navigation. `profile_store.go:33–122` ignores some read and insert errors and deletes stars before reinsertion without a transaction. Keep failed loads unsaved, scope fallback keys by user, send only changed fields, serialize saves and ignore old responses after account switches. Let dedicated star commands own favorites. Make any remaining multi-table save atomic and return failures. Test offline load → navigation → recovery, concurrent starring, failed inserts and switching users mid-save.

5. **The AI tool list permits a shared catalog write.** `mcp/schema.go:52–67` includes `LookupInstrument`. In local or admin mode that method records attempts and saves profiles (`service/instrument_service.go:260–286,405–450`). Remove it from AI exposure or offer an existing-catalog-only read. Classify tools by actual effects, including market cache fills and outbound search. The custom web search in `mcp/mcp.go:32–83` bypasses Connect authentication. Apply the same user checks at the MCP boundary in authenticated mode. Test the allowed tools with a fake provider and assert no portfolio, profile or catalog mutation and no cross-user results.

6. **A clean checkout cannot reliably verify a change.** `ui/embed.go:10` and `backend/internal/mcp/schema.go:18` require ignored artifacts. The root `just test` assumes both exist and `.github/workflows/ci.yml` builds the UI after Go tests. Make local and CI checks use the same order. Keep existing RPC paths and generated clients compatible while resolving lint. Replace the shallow tick copy in `continuous_refresh.go:52` with an immutable event per phase or protobuf clone. The producer currently mutates the tick after broadcasting.

7. **Development tooling needs a safe default.** The root `just run` force-kills whatever owns port 7340 and starts against personal configuration. Opening the store auto-migrates it and startup can claim local data for an admin (`store/store.go:26–89`, `service/server.go:88–124`). Fail clearly on port conflict. Give development and browser tests disposable paths and synthetic seeds. Keep intentional personal startup explicit. Prioritize the Vite upgrade before exposing any dev server. The npm audit finding describes development exposure, with no evidence of compromise here.

## Should fix

8. **Separate contribution shares from investment weights.** `views/investments/PACSubtab.tsx:200–235` averages fund fees by account percentages. Two accounts each allocating 100% get equal weight even with monthly budgets of 100 and 900. With fees of 10 and 30 basis points, the contribution-weighted result is 28 basis points. The UI shows 20. Use allocated minor units per currency, define residual-cent rounding, and show unallocated amounts. Preserve zero-value planned positions. The UI assumes monthly payments while `backtest_service.go:218–230` rejects other frequencies. Flag unsupported schedules and leave their meaning intact.

9. **One reserve currently has three definitions.** `OverviewView.tsx:68–105` uses the emergency goal for progress and FIRE expenses for coverage. `summary_service.go:129–141` uses monthly expenses × months. Return one backend calculation with its currency, source and unavailable state. Prefer an explicit goal when deliberately set. Distinguish old defaults from user intent before changing results. Test zero, missing, override and multiple currencies. Keep actual returns, estimates and backtests visibly separate.

10. **Catalog progress can claim work that never happened.** `justetf/catalog.go:13–39` caps the request at 4,000 and advances by 500 even on a short page. `instrument_store.go:173–217` increments saved when SQL skips an enriched product. `ImportInstruments` can commit early ISINs then return a single error. Validate and deduplicate first, use actual affected rows, report received, saved, skipped, failed and truncated counts, and return per-ISIN outcomes for partial imports. Never infer delisting from an incomplete crawl.

11. **Every continuous refresh selects the whole catalog.** `instrument_store.go:344–396` loads full records and composition, builds a map, then lists eligible ISINs to take one. Use the same ordered SQL predicate for batches and a limited one-row query. Deduplicate overlapping manual and background requests per ISIN. Keep missing-first priority, persisted attempt times and rate-limit pauses. Require admin in authenticated mode for the global toggle, prevent stale browser preferences from restarting it and cancel the worker at shutdown (`service/continuous_refresh.go:61–136`, `hooks/useContinuousRefresh.ts`). Test two tabs, cooldown, restart, cancellation and authorization.

12. **Partial provider data can overwrite better information.** `justetf/profile.go:49–108` guesses missing distribution and replication. `instrument_service.go:405–450` preserves only some old fields. `performance_store.go:39–83` inserts missing dates only, so corrections are ignored and a rebased relative series can be spliced into another one. Preserve known fields when observations are absent, distinguish unknown from zero and check overlapping history before appending. Reject conflicting duplicates or incompatible baselines and retain the previous series. Expose observation date separately from retrieval time. Use the same history policy for charts, risk and backtests.

13. **AI requests differ on send and reconnect.** `AIConsultantView.tsx:211–222,449–493,556–575` sends different contexts, including notes on normal sends. `chat_service.go:38–73,179–242` can drop chunks and even completion when a subscriber fills its buffer. Use one bounded, structured context and one stream consumer. Reattach by user and session without starting a second generation. Guarantee completion or explicit failure, bound replay and preserve saved history. Explain which provider receives data, default to the minimum necessary fields and make private notes and outbound searches explicit choices.

## Smaller cleanups

14. **Normalize routes once and remove verified duplication.** `App.tsx:108,240–310,508–606` handles legacy paths, query strings, saved tabs and direct navigation differently. Test each entry point before collapsing duplicate panels. Keep old links working, including drafts, diagnostics, holdings, geo and advisor. The two unused re-export files `HoldingsView.tsx` and `AIAdvisorView.tsx` have no repository consumers. An opt-in TypeScript check found 110 unused declarations or parameters, 68 in App. Remove verified leftovers, then enable both unused checks.

15. **Put each feature's code beside its callers.** Move the model-download progress writer out of `backup_service.go` to its sole caller in `ollama_service.go`. Use existing `slog` for HTTP logs while preserving status, latency and streaming. This can remove two direct dependencies, Zap and go-isatty, and about 60 lines of formatting. The UI already calls Connect reclassification. Check external clients before retiring the duplicate REST handler. Update README claims about Mantine 7, target allocations, SQL ownership and required tools.

## Delivery order

Keep each change reviewable and reversible. Each row describes a separate change or a small series of related changes. Start with A and B. Proceed to the investment redesign only after the cleanup checks pass.

| Order | Work | Evidence required to finish |
| --- | --- | --- |
| A · Recovery | Build synthetic current and historical databases. Add the read-only schema comparison, recovery rehearsal and failing restore/snapshot cases from 1–3. | Both variants can be restored to new paths. Intentional failures preserve all original records. No default command opens personal data. |
| B · Safe edits | Fix restore and snapshot behavior. Then isolate profile saves and remove the AI catalog write (1–5). | Repeat the two reproductions, test two users and failed writes, and verify denied tools cause no side effects. |
| C · Development | Unify bootstrap and CI, stop killing unrelated processes, fix vet and lint, add the agent instructions below (6–7). | A new checkout with no ignored assets passes the same command locally and in CI. Starting a second instance leaves the first running. |
| D · Dependencies | Apply the rehearsed dependency changes separately from business logic and schema migrations. | Clean install, regeneration, audit, tests, race, vet, production binary, migration fixtures and browser smoke checks pass on the agreed toolchains. |
| E · Portfolio | Align terminology, weights, reserve and per-user stars (8–9). Add a forward migration only for a demonstrated invariant. | Both schema variants support the same valid operations. Totals reconcile by user, account and currency. No unexplained history changes. |
| F · Providers | Fix justETF identity and progress first, then queue selection and history freshness (10–12). | Recorded fixtures pass offline. Repeating a sync preserves verified data. A failed provider cannot change holdings or erase history. |
| G · Agent and UI | Finish AI privacy and streaming, simplify routes, remove checked leftovers and split features as touched (13–15). | Fake-model tests and browser flows pass with isolated users, old URLs, a narrow viewport and keyboard navigation. |
| H · Product | Consolidate investments, contributions and history. | Test the core tasks below with multiple accounts and currencies, including partial historical data. |

### A. Recovery and database decisions

1. Resolve the intended database path explicitly. Never use application startup as an inspection tool. Quiesce writes before the rollout. Create a timestamped, access-restricted, off-repository backup using [SQLite's online backup API](https://www.sqlite.org/backup.html) or the CLI equivalent. A live [write-ahead log](https://www.sqlite.org/wal.html) can contain committed changes. Copying the main file alone is unsafe.
2. Open the backup independently, run integrity and foreign-key checks, and compare schema constraints, indexes, keys and applied migrations. Compare per-user and per-currency balances, invested amounts, values, PAC shares, snapshot entries, profiles, drafts, stars, chats and catalog/history coverage. Keep the comparison local. Emit pass/fail and sanitized differences only.
3. Rehearse on a disposable restore with external jobs disabled. Use independent synthetic fixtures in CI. Cover both v15 layouts, upgrades from older supported versions, existing IDs and references, a forced failure, reopening and a second run. Keep migrations 1–15 unchanged. Reject unrecognized shapes before writes.
4. Stop on any unexplained difference. Before reopening writes, prove the previous binary can run against a separate restored copy. Roll back by stopping the service and pointing it at that verified copy. Keep the failed file and its sidecars together for diagnosis. Never pair a restored file with stale sidecars or rely on lossy down migrations.

| Concept | Canonical meaning and action |
| --- | --- |
| Account | Container for cash and positions in one currency. Keep `accounts.pac_amount_minor` as the monthly budget for now. Older schema lacks its nonnegative check. |
| Instrument and holding | A shared instrument is identified by ISIN. A holding is a user's position through an account, unique by account and instrument. Keep IDs stable. Make duplicate creation explicit, since `SaveHolding` currently upserts and can replace amounts or notes. |
| PAC allocation | `holdings.pac_bps` is the share of one account's contribution. Older schema lacks the 0–10,000 check. Validate the account sum transactionally on every write path. Continue deriving active status from positive shares while checking old `is_pac` values. |
| Legacy holding amount | The extra `holdings.pac_amount_minor` had no nonzero values in the inspected copy. Keep it through the first release. If any other file has values, preserve them and reconcile the historical rule before conversion. Never derive new contributions silently. |
| Actual weight | `actual_bps` divides by active holding value within a currency. Correct the misleading “total currency wealth” comment in `proto/v1/holding.proto`. Migration 13 removed `planned_bps`. Keep its field number reserved. A future target is a separate decision. |
| Favorites | Use `instrument_starred(user_id, isin)` and `btp_starred`. Migration 14 retained `instruments.starred` and the upsert still returns it. Stop consuming global flags, verify per-user results on lookup, rank and alternatives, and never resurrect an unstar from the legacy flag. |
| Dates and units | Keep integer `*_minor` and `*_bps`. Use `*_on` for calendar dates and `*_at` for instants in new names. Preserve old wire numbers, backup keys and saved URLs. Skip table rebuilds for quoting, column order or cosmetic names. |

### C. Make each development session leave a better starting point

- Add a short, tracked root `AGENTS.md` with the safe startup path, data boundaries, feature map, generated-file ownership and commands. Keep personal data, local config, tokens, AI conversations and unredacted provider responses out of fixtures and agent notes.
- Provide one bootstrap command and one verification command. Check Go, Node, npm, just and Buf. Install locked UI dependencies, lint and generate protobuf including the MCP descriptor, build embedded assets, then run Go tests, vet, race and UI tests. Check generated additions, deletions and edits. Keep fast offline tests separate from opt-in provider probes. Pin or document generator versions. Resolve legacy Buf names with narrow documented compatibility exceptions where renaming would break clients.
- Use this loop for each bug. Reproduce it with the smallest safe fixture, make the test fail, fix the shared cause, run focused and full checks, and add a reusable rule only when a test cannot capture it. Link the regression test in the change summary. Prune obsolete instructions as part of the same change.
- Add a few browser journeys around real boundaries. Cover failed profile save and retry, backup preview/cancel, snapshot replacement, PAC edits with two accounts, partial sync and interrupted chat. Use a disposable database, stub external services and assert the stored result after reload.
- Treat this file as the cleanup sequence. Reconcile [todo.md](../todo.md), the [finance review](finance-review-plan.md) and [product ideas](financial-product-plan.md) against tests. Archived holdings are already filtered, empty history is rejected, AI config writes are guarded and unsupported bond schedules are flagged. Retire obsolete tasks after linking evidence. Keep unstarted product ideas separate.

### D. Dependency rehearsal

The dependency refresh is now represented by the checked-in manifests, lockfiles and generated clients. The table records the original rehearsal. Playwright was added for the isolated UI journey. The Go generators are pinned in the root justfile.

| Group | Rehearsed versions |
| --- | --- |
| UI runtime | React and DOM 19.3.1, Mantine packages 9.9.1, Tabler 3.61.0, Connect packages 2.4.2, Protobuf 2.17.0 |
| UI tooling | Vite 8.4.6, React plugin 6.4.0, TypeScript 7.1.2, ES generator 2.17.0, Node types 26.6.12, React types 19.3.4 |
| Go | Connect 1.21.1 in both modules, goquery 1.14.0, Goose 3.30.2, YAML 3.0.6, x/net 0.65.0, x/oauth2 0.38.0, SQLite 1.64.0 and compatible indirect updates |

The upgraded build warned about a 777 kB entry chunk, up from 425 kB. Chunk boundaries changed. Compare total initial-route bytes and startup time under the same conditions before inferring a slowdown. Check CI's Node 24 and Go 1.26.6, run full pinned Buf generation, inspect the generated diff and run Go vulnerability checks. Keep dependency updates in small recurring batches gated by these checks.

### F–G. Feature ownership

| Area | Keep together | Boundary to enforce |
| --- | --- | --- |
| Portfolio | Domain calculations in `internal/portfolio`, transactions in `internal/store`, Connect conversion in `internal/service`, UI in `views/investments` | One calculation for each metric. Keep backtest and risk packages independent of UI and networking. |
| Research | justETF transport and parsing in `internal/justetf`, refresh policy in the service, catalog/history SQL in the store | Separate discovery, profile enrichment and performance history. Require exact ISIN or unambiguous ticker selection. The service currently takes the first search result despite a stricter client resolver. |
| Market and bonds | ECB and BTP adapters, source-specific parsing tests and explicit freshness | Coalesce overlapping market refreshes. A cached read currently launches a new background fetch each time. Preserve warnings and last good observations. Keep existing BTP SQL ownership documented. |
| Agent | Allowlist and schemas in `internal/mcp`, stream lifecycle in the chat service, local model management separately | Exercise one fake model with tool calls, bad arguments, timeouts, missing data and interrupted streams. Assert tool choice, scope, source dates and numeric agreement with backend results. Avoid exact prose assertions and learning from private chats. |
| UI | Keep `App.tsx` responsible for session and routing. Move API mapping, state and feature-only components beside the feature when touched. | Start with the finder and agent. Reuse shared tables, confirmation and formatters. Keep one public API while moving callers incrementally. |

For justETF, add small sanitized fixtures for short and repeated pages, ambiguous tickers, missing selectors, composition dates, 429s, retry after restart, duplicate dates and changed return baselines. Preserve the existing catalog protection for enriched rows. The non-UCITS exclusion table is written but its list reader has no callers. Stop recording exclusions after confirming no external consumer, keep non-UCITS support and defer dropping stored rows. Use an opt-in small provider smoke test to detect site drift without running a full crawl.

## Investment workspace after cleanup

See [the next investment workflow](../todo.md#next-investment-workflow). Investments, Accounts and snapshots share a review for cash, cost basis, additions, PAC stops, closures and removals. [Transaction tests](../backend/internal/service/snapshot_service_test.go) cover conflicts and rollback. Keep zero positions visible even without recurring contributions. Never infer ownership from a nonzero balance or from justETF. Only the owner decides which records to remove.

Cash interest rates belong to account settings. Changing a rate leaves recurring contribution schedules unchanged.

The [dashboard](../ui/src/views/investments/InvestmentSummary.tsx) reflects selected accounts. [Snapshot comparison](../ui/src/views/investments/InvestmentHistory.tsx) uses all recorded accounts in one currency. The UI requests historical ISIN detail explicitly. Agent tools retain their summary-only snapshot access. Never infer buys, sales or returns from valuation changes.

Test whether someone can identify what they own, see the next purchase, explain a change, adjust a contribution and save a snapshot without losing context. Check phone layout, keyboard access, hidden balances, stale data and empty history. No combined currency total without an explicit dated conversion.

**Review limits.** This was a targeted audit of high-impact paths. No personal data was restored, no live provider or model was contacted for application tests, and no browser journey, bank reconciliation, full formula audit, remote Go code generation or hosted CI run was performed. No recovery backup was retained. The private inspection copy was removed.
