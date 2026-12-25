# Squirrel — Stash, track & grow your wealth

Local portfolio and cash-yield dashboard. The React/TypeScript UI is embedded in a single CGo-free Go binary.

Open **Resources** in the sidebar or search for a term such as “XIRR” with ⌘K or Ctrl+K. Targets, Portfolio Analysis and Performance also open the relevant [guide topic](docs/investing-guide.md) beside your work. The app bundles the guide, so reading and searching need no external connection or Agent. Examples use invented amounts. Source links open in a new tab when selected.

To link to a topic, use its published ID, for example `/investments/targets?resource=allocation`. Keep the group table and second-level headings in sync when editing the guide. Preserve the IDs in the table so existing links continue to work.

## Finding and updating a position

Use ⌘K, Ctrl+K or the search icon on a phone. Search an account name to open its investments or review its cash and holdings. If the same ETF appears in several accounts, type `update` followed by the account name and ISIN to review one position, including a zero balance. Search results omit balances and notes.

Type `compare` followed by a ticker or ISIN to select a fund in Finder. You can compare two to five funds. From an instrument page, **Compare in Finder** adds that fund to your current selection. **Open in Backtest** starts a temporary portfolio with 100% in that fund. Check the monthly amount before running the simulation.

## Overview

The currency selector switches current balances, wealth history, allocation and annual cash income together. Net worth shows the change since the last recorded day before today in that currency. This difference can include deposits, withdrawals and corrections. Cash income shows estimated annual interest after tax and account fees. The reserve and optional financial independence calculator use the base currency.

**Wealth history** starts with all four curves visible. Click a legend button to toggle net worth, investments, invested capital or cash. Hover over the chart, tap it or focus it and use the arrow keys to inspect a date. Drag across dates to zoom and compare the two endpoints, or open **Compare snapshots** and choose **From** and **To**. Press Escape on the chart to reset. The percentage view uses the first date in the selected range as its baseline. A zero starting amount has no percentage change.

**Asset allocation** opens by segment or row. Expand Cash for account balances or an asset class for its holdings by account. Zero balances remain in the rows even when they have no width in the bar.

**Portfolio freshness** shows the share of the selected currency checked in the last 30 days, checked earlier or still unchecked. Cash and market values count toward the portfolio exactly once. Switch to Cost basis to see how much market value has a recently confirmed invested amount. Zero entries remain selectable, even if an entire group has no value. Choose a group to review just those fields. Weekly reminders still flag entries after seven days.

**Daily history** reflects all active accounts. Save cash in Accounts and investment values in Investments in either order. The first update records the full portfolio for your local day. Later updates refine that same point. Only amounts you actually enter or confirm get a new check date. History keeps currencies separate.

If you manually corrected today’s totals, or a previously recorded currency is no longer active, the app leaves that day intact and tells you. Earlier dates stay intact unless you explicitly edit or replace them. You can still inspect or correct history below the chart.

## Investments and tools

Investments groups all positions by active account. **Account %** measures the position against all investments in that account. **Target** is the saved weight for that account. **Drift** is current weight minus target in percentage points. An unset target is different from 0%. **PAC share** controls its slice of the monthly budget. Click the pencil to edit either a budget or a share. A budget with no shares stays unallocated. Shares without a budget remain visible. New holdings start at zero PAC share.

The summary groups current holdings by currency. Select an asset class under **Current allocation** to filter the positions. Its percentage stays relative to all investments in the selected accounts and currency. Select it again to clear the filter. Select the orange check count to update overdue positions. **Missing cost basis** opens positive positions with zero invested capital. Until those amounts are available, the summary shows only known invested capital and leaves the combined gain blank.

**Investment history** covers all accounts in one currency and excludes cash. Choose **Value**, **Gain / loss** or **Weight**. Search by name or ISIN to follow a single fund across accounts. The weight chart keeps the four largest positions from the last detailed snapshot with positive value in the range and groups the rest under **Others**. Hover or use the arrow keys to inspect dates. A gap means the data needed for that point was unavailable.

**Compare snapshots** starts with the latest two dates in Investments and the full visible range in Overview. Drag the chart or choose dates to compare market value, invested capital and unrealized gain. Overview also compares cash and net worth. Portfolio comparisons show up to five of the largest changes in recorded value. An entry can appear or disappear after a correction. Changes can also include purchases and sales, so they cannot establish contributions or a time-weighted return. Dates with only aggregate corrections have no reliable instrument breakdown.

Use **Show details** for the weight across all active accounts in the same currency, fund size, costs and taxes. Search and asset filters narrow the rows while the totals still cover the selected accounts. Open **Portfolio Analysis** beside **Holdings & PAC** to compare allocations, underlying exposures and the next PAC. Use **Geography & FX** on the same page for regional weights and currency estimates. **Tools** contains Market Context, BTP Rank (when enabled in Settings), Backtest and Sandbox. Existing links into Investments still open the corresponding pages.

### BTP Rank

Enable **BTP Rank** in Settings and open **Tools → BTP Rank**. Drag the chart or slider, or focus the slider and use the arrow keys. **Years left** starts at five years and measures time from estimated settlement to repayment. **Maturity year** uses the calendar year of repayment. **Duration** uses modified duration to measure sensitivity to changes in yield.

**Hide bonds above target** starts on and applies to suggestions, the catalog and CSV. The chart keeps bonds above the target in gray so the full yield trend stays visible as you drag. For a two-year repayment deadline, use **Years left** at 2.0. The catalog includes earlier bonds and the suggestions cover 1.5 to 2.0 years. Turn the switch off to list later bonds and compare 1.5 to 2.5 years. In calendar mode suggestions always use the selected year. In duration mode the cutoff applies to duration and excludes issues without a duration estimate.

The three suggestions use the highest estimated annual net yield to maturity within the selection. Search, type and favorites apply before selection. Equal displayed yields favor the closest match and then ISIN. All matches appear first in the catalog. The separate **market score v2** uses net yield, spread over a fitted curve, duration, maturity/type and price relative to par, weighted 40, 25, 10, 10 and 5 out of 90. A missing curve earns neutral points. The score is scaled to 100 and ignores the timeline. Neither ranking accounts for the bid–ask spread or trade size.

**Refresh BTPs** reads all [Borsa Italiana MOT BTP pages](https://www.borsaitaliana.it/borsa/obbligazioni/mot/btp/lista.html?lang=it) and joins the [Rendimenti.it snapshot](https://www.rendimenti.it/btp) by ISIN and maturity. Empty and pre-upgrade caches load on first open when refresh is permitted. With authentication enabled only the administrator can refresh. The [snapshot time](https://www.rendimenti.it/metodo-e-fonti) identifies the provider reading. Individual trades can be older. Prices without a snapshot are display-only. Suggestions pause after 96 hours. A failed refresh keeps the previous catalog. Check the linked exchange sheet for trading details and terms before relying on an estimate.

**Reading the estimates.** Assume a secondary-market purchase at the snapshot price per €100 face value and hold to maturity. Settlement uses the Rome snapshot date plus two [TARGET business days](https://www.ecb.europa.eu/paym/target/consolidation/profuse/shared/pdf/R2024.NOV_p1_fundamentals.en.pdf#page=26), [one from 11 October 2027](https://www.euronext.com/en/regulation/t1-programme). This assumes the snapshot day was tradable. Actual execution, holiday shifts of coupon payments and fees can change results.

Annual effective yield discounts each payment on its scheduled date (ACT/365.25). Total return adds the payments without reinvestment. Modified duration measures sensitivity to the gross yield. Following the [Rendimenti.it tax assumptions](https://www.rendimenti.it/metodo-e-fonti), net cost includes accrued interest after tax. The model deducts 12.5% from coupons and positive gains to par. It omits tax credits, individual cost basis and issue discount adjustments. Exchange and broker net yields can differ.

**Payment terms.** Open a bond to see its schedule and estimated accrued interest. Ranking requires positive net yield and duration and more than 0.1 years left at settlement.

- Ordinary TF, FX, Green and legacy fixed issues pay semiannually. The model uses actual days in the coupon period, including the [short first payment on IT0005733636](https://www.borsaitaliana.it/borsa/obbligazioni/mot/btp/scheda/IT0005733636-MOTX.html?lang=it). Strips pay once at par.
- [Futura](https://www.rendimenti.it/btp/IT0005442097) and the [first Valore](https://www.borsaitaliana.it/borsa/obbligazioni/mot/btp/scheda/IT0005547408-MOTX.html?lang=it) pay semiannually. Later [Valore step-ups](https://www.dt.mef.gov.it/it/debito_pubblico/emissioni_retail/btp_valore/risulutati_aste_btp_valore/) and [Più](https://www.borsaitaliana.it/borsa/obbligazioni/mot/btp/scheda/IT0005634800-MOTX.html?lang=it) pay quarterly. Secondary buyers receive no original subscriber loyalty bonus or early exit right. [Valore Insieme](https://www.borsaitaliana.it/borsa/obbligazioni/mot/btp/scheda/IT0005735227-MOTX.html?lang=it) pays 22.70% once at maturity and accrues on 30E/360.
- [Italia](https://www.borsaitaliana.it/borsa/obbligazioni/mot/btp/scheda/IT0005713547-MOTX.html?lang=it) uses Italian FOI and [BTP€i](https://www.borsaitaliana.it/borsa/obbligazioni/mot/btp/scheda/IT0005725160-MOTX.html?lang=it) uses euro area HICP, both excluding tobacco. Their nominal cash flows depend on future inflation. They remain visible without nominal yields, as do floating rates and unverified schedules.

For each new retail ISIN, check the final Treasury placement results, MOT frequency and maturity against [the schedule table](backend/internal/btp/schedules.go). A conflicting period coupon blocks estimation until the terms agree.

### Working across investment tabs

Account and currency filters follow you between tabs. This browser remembers **Columns** and **Show details**. Expand a position for saved fund weights, reporting dates and its history across all accounts in the same currency. The Performance and Targets links open that account. Select a security in Portfolio Analysis to trace direct holdings, fund contributions and the effect of the next PAC. Unreported weights stay unknown. Snapshot history has no stable account identifier, so filtering accounts never splits a recorded position between them.

**Portfolio Analysis → Refresh ETF profiles** updates each distinct ETF in active accounts once, including zero-value positions outside the current filters. Missing security breakdowns go first, then the oldest fetches. You can stop and retry remaining profiles. A profile fetch can succeed without a newer reporting date. This action is separate from historical return downloads and continuous catalog refresh.

**Targets** stores an optional allocation for one account. Enter a percentage for every position and save a total of 100%. The monthly preview distributes money across positive gaps between current values and target amounts at the projected total. It assumes unchanged prices, no sales and no fees. Saving the targets leaves the PAC budget and contribution shares alone. Moving or removing a position clears its target. Review the remaining targets before using the preview again.

**Compare the next 12 months** uses the saved PAC’s assigned amount for both paths, regardless of the one-month preview input. One path repeats the saved split. The other recalculates the shortfalls each month using the targets currently in the editor. Tap a point to see the contribution for that position. The tolerance applies to every position at once. Skipping the first month affects only the comparison.

### Measuring performance

Use **Performance** to record one daily total per account, ISIN and activity kind. Start with closing values, then enter purchases, withdrawals, dividends paid out and fees paid separately. Enter a movement once. Reinvested dividends and costs already reflected in your amounts need no extra entry. The ledger records investment cash flows separately from bank cash and never updates current holdings or snapshots.

Choose a custom range, calendar month or calendar year. Both closing values are required for every included instrument, including explicit zeros for unopened or closed positions. Select a missing close to prefill the position and date. Enter the amount from your statement. Review the flows before showing results. Select a result to inspect its dated entries or **Show calculation** for a running total. Net gain equals closing value less opening value and contributions, plus withdrawals and distributed dividends, less external fees. The [Modified Dietz estimate](https://www.gipsstandards.org/standards/gips-standards-for-firms/gips-standards-handbook-for-firms/) uses end-of-day flows and calendar-day weights. It is a period estimate. It can be less accurate with large flows and volatile prices. A nonpositive weighted capital amount leaves the rate unavailable.

The waterfall shows how each item changes the result. For example, a €420 increase after €500 of deposits, €20 of dividends paid out and €5 of external fees means a €65 loss. Select a step to inspect its entries. Hiding balances also hides the chart.

With **All positions** selected, confirm the cash flows to see **Contributors** for accounts with multiple positions. Gains and losses add up to the account result. The bars compare amounts on the same scale, with losses to the left of zero. Expand any row to see how cash flows, paid dividends and separate fees affected the result. **View position** opens its individual report.

Compare a EUR period to a justETF total-return series using the same opening amount and dated cash flows. A missing price on a required date or an uncovered withdrawal prevents comparison. Historical activity stays attached to the account when positions are removed. Archive an account with activity to preserve its currency and history.

## Review drafts and undo

Reopen **Update values** after a refresh and choose **Resume review**. Squirrel checks your draft against current balances, positions and activity. Review any conflicts before saving. Typed quick entries and staged edits live in this browser tab for the current user. Saving, cancelling or signing out clears the draft. For privacy, pasted tables and uploaded files only enter the draft as structured changes after **Review**. Browser storage must be available.

Choose **Update values → Review history** with no edits pending. Preview the latest review, check the amounts and any snapshot changes, then choose **Undo this review**. You can work back through the last 20 saved reviews, most recent first. Each undo rechecks active accounts, holdings, activity and the affected snapshot. A mismatch blocks the whole operation. Direct edits outside the review service have no undo entry.

The local database retains the changes needed for reversal, including removed positions and previous snapshot details. A full SQLite backup includes the journal. User JSON exports omit it and restoring one clears that user's undo history.

## Quick entry

In **Accounts**, expand a row to see interest tiers, linked rate dates, taxes and fees. The effective net rate divides projected annual net interest by current cash. It stays blank when cash is zero. For a single balance, select the pencil beside cash, enter the new amount and press Enter to save or Escape to cancel.

In **Accounts → Update cash**, enter balances for any active accounts, including brokerage cash. Enter zero to clear a balance. Tap a saved amount to confirm it unchanged. Leave a row empty to skip it. Enter and Shift+Enter move between rows. Check the totals by currency, then choose **Save cash**. **Full review** carries your edits into the portfolio editor.

Select **Quick entry** beside an account in Investments, or inside **Update values**. It shows every position in that account, even when the holding list is filtered. Enter only the amounts you checked. Enter advances to the next field. Tap a saved amount to confirm it unchanged. An empty field leaves the previous check date alone. An explicit zero keeps the holding visible.

Turn on **Include gain / loss** if your bank shows the unrealized result in the account currency. For example, a value of 200 and a loss of −12.45 give invested capital of 212.45. Leave gain blank to keep the current basis. Enter the bank’s total investment value, excluding cash, to check your figures. A mismatch blocks the review until you correct the figures or clear the optional total.

**Paste values** and **Activity** also accept small UTF-8 CSV or tab-separated files. Paste a whole table with headers in any order, up to 500 data rows, 100 columns and 100 KB per file. Keep each record on one line. Use tabs or semicolons with decimal commas. Write 1234 or 1.234,00 instead of an ambiguous 1.234.

For example, paste these invented bank rows into **Paste values**.

```csv
Name;Closing price total;ISIN;Valuta
"River; Class A";1.200,50;IE00BK5BQT80;EUR
Pine;80;IE00B3RBWM25;EUR
```

Select **Closing price total** for **Market value**. Check **ISIN** and **Currency**. Leave **Gain / loss** on **Skip** unless the column holds signed amounts in the account currency. The preview ignores unselected columns. **Remember layout** saves column numbers in this browser for the same user, account, currency, entry method and exact headers. **Forget layout** restores the suggested columns. Remembering requires browser storage and a secure context such as localhost. The browser keeps statement rows out of these preferences.

Check the old and new amounts. A change of 50% or more from a nonzero investment value gets a warning. A missing position keeps its current value in the total, including zero, and this paste leaves its confirmation date alone. A duplicate value row, currency mismatch or unknown ISIN blocks review. A new holding must already exist in Instruments. Select **Add** for that row and supply invested capital or a signed gain. The final review requires confirmation before adding it. In this example, with no other nonzero holdings, the investment total is €1,280.50.

For a simple paste, these formats still work. Include the header for signed gains.

| Format | Columns | Example row |
| --- | --- | --- |
| Values | `ISIN;Value` | `IE00BK5BQT80;1234,56` |
| Values with gain, header required | `ISIN;Value;Gain` | `IE00BK5BQT80;200;-12,45` |
| Cash in a values file | `ISIN;Value` | `CASH;450,00` |
| Activity | `ISIN;Date;Type;Amount` | `IE00BK5BQT80;2025-01-31;buy;200` |

Use positive daily totals for `buy`, `sell`, `dividend` and `fee`. Combine repeated rows for the same ISIN, date and type in your file before importing. Activity requires existing positions in the chosen account. Squirrel parses the file in the browser and sends only the reviewed edits when you save.

Quick entry skips a daily total that matches a saved movement. If the amounts differ, compare **Saved** and **Statement** side by side. Keep the saved total, replace it with the statement total, or combine them only for separate movements. For example, if you already recorded €5 and bought another €6, choose **Combine to €11.00**. If the statement already includes both purchases, use its full daily total. A changed saved movement blocks the entire save and leaves the review open.

**Review** brings the pending rows into the shared editor. You can reopen Quick entry to add another account or movements before saving. Daily history also follows inline value and invested amount edits. Activity alone, a PAC change or a profile refresh leaves it unchanged. Performance closes are separate.

## Reviewing balances

Open **Update values** on Overview or Investments to edit cash, market values and invested capital across active accounts. A price change keeps the invested amount. Entering a different return recalculates it. Review totals by account and currency. A missing cost basis makes the gain or loss incomplete.

Use **Activity or closing value** on a position to add statement movements and record the updated value as a close. Check each date. New entries start on the selected snapshot date or today. Changing the snapshot date keeps existing activity dates. With a previous close, the review shows the period result after you check the entries. Saving writes amounts, position changes, activity and any history update in one transaction. Duplicate daily totals or a snapshot conflict roll back the entire review.

The PAC estimate counts calendar month boundaries since the last invested-capital check, using the current monthly allocation. It cannot tell whether the bank executed a purchase. It never sets an amount or creates activity.

Filter Investments and choose **Update selection** to open those rows and their accounts’ cash balances. In the editor, **Needs review** includes overdue cash balances and positions across all active accounts. **Show all** restores the full list. Pending edits stay visible when you change focus. Totals and dated snapshots always cover every active account.

Use **Add position** to search the catalog by ISIN, ticker or name. Enter both amounts, including explicit zeros, and check the suggested tax rate. New positions have no PAC allocation. The **…** menu on an existing position offers three actions.

- **Stop PAC** clears the contribution share and keeps both amounts.
- **Close position** stops the PAC and keeps a visible row with zero value, zero invested and the existing notes.
- **Remove entry** deletes this account’s current row, notes and target. Other accounts, the shared instrument, activity and earlier snapshots stay intact.

Cash changes only when you edit it. Undo individual actions or cancel the review before saving. Confirm the list of position changes. For an explicit date instead of today’s automatic entry, select **Choose a different history date**. Replacing an existing date requires confirmation and replaces all its currencies.

If another tab changes an amount during review, select **Compare latest**. Compare the original amount, the newly saved amount and your draft. Resolve each conflict, choose **Refresh preview** and review the totals again before saving. Unrelated edits remain in memory. An old confirmation cannot overwrite a newer amount. A removed position or changed account currency requires a fresh review.

**Checked** shows when you last changed or confirmed the amount. The position date uses the older check of market value and invested capital. Tap or focus it for both dates and the last record edit. **Needs review** filters to positions with any missing check or one at least seven days old. Older installations start with all checks unknown because a note or PAC edit could have set the previous date.

Use **Confirm unchanged** beside cash or a position only after comparing the displayed amounts with your bank. The check is saved when you submit the review. Unchanged values must still match the database. A mismatch cancels the entire update. Saving a dated snapshot alone, editing notes or refreshing justETF never confirms an amount.

## Development

Start with the [feature map](AGENTS.md#keep-features-self-contained), [cleanup review](docs/cleanup-plan.md) and [work list](todo.md). Claude imports the same instructions through [CLAUDE.md](CLAUDE.md).

Use Go 1.26.6 or newer, Node 24 with npm, just, Buf 1.76, Python 3 with SQLite 3.35+ and a C compiler for race tests. Run these commands from the repository root.

```sh
just bootstrap
just verify
just dev
```

Bootstrap installs the locked UI tree and pinned local Go generators, then regenerates clients and the MCP descriptor. After changing a proto, run `just generate`. Verification builds the embedded assets before tests and runs Buf lint, Go vet, race tests, a production compile and the recovery rehearsal. CI also checks generated files for drift.

Development uses a temporary database at <http://127.0.0.1:7341>. Changes disappear when the process exits. For UI hot reload run `npm --prefix ui run dev` in another terminal. Its RPC proxy targets port 7341. For a configured instance, run `just air` (alias `just run`) in the folder you edit. It uses `squirrel.yaml` by default. Pass a different config as the first argument to watch a disposable instance. Air rebuilds the embedded UI and restarts the server. Reload the browser tab after the build succeeds. Wait for Air to finish before launching a second build in the same folder. Run `just check-ui` to compare the running page and every JavaScript and CSS bundle against this folder.

Run the phone journey against an isolated binary and database with the following commands.

```sh
PLAYWRIGHT_SKIP_BROWSER_GC=1 ui/node_modules/.bin/playwright install chromium --only-shell
just smoke
```

Use `just test` for the offline UI and Go suites. Optional live ECB, BTP and web search probes require `SQUIRREL_INTEGRATION=1 CGO_ENABLED=0 go test ./backend/internal/ecb ./backend/internal/btp ./backend/internal/mcp`.

## Personal use

Review the database path in your own config first. The example uses `data/squirrel.db` relative to the working directory. Keep secrets in a mode 0600 file. Run `just run squirrel.yaml` or `just build` followed by `bin/squirrel -config squirrel.yaml`. A busy port fails before opening SQLite. The standalone binary still uses its default path if launched without a config.

Google login and startup leave the local profile alone. To transfer local records to an admin, stop the server, verify a full backup, check `admin_google_id` and run `bin/squirrel -config squirrel.yaml -claim-local-data` once. It exits after the transaction. Conflicting profiles or snapshot dates roll back the transfer. Reconcile them on a copy before retrying.

## Recovery

Stop writers before rollout. Use a new destination in a private directory outside the repository. The command below uses SQLite online backup, including committed WAL data, and reopens the copy to compare all application records. Omit `--copy` for read-only inspection. It accepts both known layouts at v15, v16, v17, v18 and v19 and rejects unrecognized schema drift, broken references and invalid PACs.

```sh
python3 scripts/recovery.py /absolute/path/to/source.db --copy /private/path/to/new-copy.db
```

Only use a copy after a successful check. Rehearse changes and rollback on further copies. Keep the original with its own sidecars. See the [rollback checklist](docs/cleanup-plan.md#a-recovery-and-database-decisions). `just db /absolute/path/to/copy.db` opens a read-only SQLite shell.

Settings exports unencrypted, user-scoped JSON with accounts, holdings, targets, investment activity, snapshots, profile preferences, chat history and favorites. Configuration, credentials, shared instruments, reference rates and market history require separate protection. Restore replaces that user's records in a transaction. Review the counts and configure any required reference rates first. An empty portfolio requires explicit confirmation.

## Local agent

Set `ai_enabled: true` in `squirrel.yaml` and use `just run` to start the local model alongside Squirrel. Automatic startup defaults to off and applies only to `ai_provider: local`. Run `just ai-setup` once if llama.cpp is missing. On macOS this uses Homebrew. On a fresh installation the first setup or enabled launch downloads the [Gemma 4 12B Instruct QAT GGUF](https://huggingface.co/unsloth/gemma-4-12B-it-qat-GGUF) into `data/models` (6.7 GB). Interrupted downloads resume and the checksum is verified before installation.

- `just ai-start` waits for the selected model at `http://127.0.0.1:7342/v1` with 32,768 tokens by default. Both setup and start accept a config path, defaulting to `squirrel.yaml` when present. Existing installations keep a complete Qwen3 8B until Gemma is installed. Set `ai_model: gemma-4-12b-it` to request the upgrade or `ai_model: qwen3-8b` to keep Qwen.
- `just ai-status` checks the managed process and the loaded model. The Agent menu dot turns green when the selected local model is ready, red when offline, amber during startup or a settings mismatch, and gray when the status is unknown or another provider is selected.
- Air watches the project YAML. Reloads reuse a healthy model when it matches YAML. In **Agent → Settings**, choose an installed model and select **Switch model**. An active local chat blocks a switch. If loading fails, Squirrel tries to restore the previous model. Chat and the menu follow the verified model and context on the selected local endpoint. To keep the model on startup, reopen settings and use **Connection and server defaults → Save to Config File**.
- `just ai-stop` releases the model. The server survives app restarts. If the port is occupied by another process, choose a free loopback port in `ai_endpoint` and use the same endpoint in Agent settings.

## Agent privacy

**Local portfolio checks** calculate snapshot changes, ETF overlap, a hypothetical PAC budget and stale data from saved records. These checks do not start a chat. The new private targets and activity records are excluded from model tools.

**Resources → Explain this topic** shows the guide excerpt, editable question, model and host. Only **Send question** contacts that model for an explanation. Squirrel sends a fixed instruction, the one excerpt and what you type. Keep personal details out of the question. This request has no portfolio data, prior messages, custom system prompt, tools or web search. Squirrel does not save it in chat history. A remote provider may retain the request under its own policy. If the provider needs a key, use its server configuration. Temporary chat keys stay in chat.

**Portfolio chat** sends the selected model chat text, a portfolio summary, positions and permitted tool results. The cash interest tool returns active account names, institutions, balances, resolved rates and projections. It divides annual interest by 365 for estimated daily averages and rounds totals by currency. Net projections deduct interest tax and account fees. Account and holding notes stay private. Investor description and external searches are opt-in. Enabling search permits model-generated queries to leave the app. Existing conversation text can contain sensitive information. The MCP endpoint requires a session when Google authentication is enabled. Its read tools have a broader scope than the agent. Keep unauthenticated instances on loopback.

## Architecture

- `backend/cmd/squirrel`: application entrypoint and process lifecycle.
- `backend/internal/auth`: session authentication, cookie management, and Google OAuth provider.
- `backend/internal/btp`: Italian BTP bond yield calculation, duration modeling, and web scraping.
- `backend/internal/config`: YAML configuration parsing and validation.
- `backend/internal/ecb`: European Central Bank reference rate synchronization and caching.
- `backend/internal/justetf`: user-triggered screener catalog sync, ticker/ISIN lookup, and profile parsing.
- `backend/internal/mcp`: read-only AI tool schema and internal Connect bridge.
- `backend/internal/portfolio`: financial calculations, instrument validation, diagnostics, and ETF ranking.
- `backend/internal/service`: Connect RPC boundary, auth-scoped orchestration, and embedded UI handler.
- `backend/internal/store`: SQLite schema, migrations and portfolio queries. The BTP adapter owns bond cache queries.
- `backend/pkg/riskmetrics`: standalone instrument/portfolio risk metrics, with separate calculation files.
- `backend/pkg/backtest`: [historical portfolio simulation and analysis](backend/pkg/backtest/README.md), independent of storage and APIs.
- `ui`: React 19, TypeScript, Vite, and Mantine v9. Production assets in `ui/dist` are embedded by Go.

The bank projection applies each account's marginal interest tiers, then subtracts its configured flat tax estimate and annual fee. Different currencies remain separate until FX conversion is implemented.

### Sandbox drafts

Open **Tools → Sandbox → New draft** to try target weights and PAC shares without changing holdings. **Annual fees** estimates the annual cost of holding twelve monthly deposits at the target weights for a full year. It uses the unrounded weighted TER. For example, €300 per month at 0.194% gives €3,600 × 0.00194, displayed as −€6.98. Actual first-year costs depend on when the money is invested. A missing TER on any positive target leaves both estimates unavailable.

### Backtesting a PAC

Open **Tools → Backtest**. **My portfolio** replays one or more EUR monthly PACs together or runs a custom allocation. Initial capital is split across accounts according to their monthly budgets, or equally if all budgets are zero.

**Compare strategies** gives two or three alternatives the same opening amount, monthly deposit, dates and rebalancing schedule. Start with a PAC, search for a single ETF, or choose **Compare in Backtest** in Sandbox. Pick target weights or recurring PAC shares and match any unresolved investments to the catalog. Backtest keeps edits when you switch sections in the same tab. Reloading or switching users clears the temporary run. Opening a new Sandbox comparison or a single fund from its detail page asks before replacing an existing Backtest. **Advanced assumptions → Reset draft from saved PACs** starts fresh. Saved PACs and drafts stay unchanged.

The chart shows balances with deposits, time-weighted returns, drawdowns or **Lead vs A**. Lead is relative growth. If B grew to 1.20 and A to 1.10, B leads by 1.20 / 1.10 − 1, or 9.09%. Open the individual analyses for investor XIRR, risk metrics, calendar heatmaps, rolling returns, drawdowns, holding-period outcomes and instrument correlations.

**Did the starting month matter?** restarts each plan on every shared first of the month with a complete 1, 3, 5, 10 or 15 years ahead. A three-year window includes 36 deposits and ends before the next one. Select a month to inspect balances and annualized returns. The highest ending balance leads, with ties rounded to cents. Overlapping windows describe the observed history only.

The engine uses shared history and reports the fund limiting the start date. Unallocated cash earns zero. See [simulation conventions and limitations](backend/pkg/backtest/README.md).

In **Return heatmap**, select a month to compare simulated deposits, investment result and balance change. The first value already includes the opening deposit. Use the arrow keys to step through months and Escape to close. Follow the links to see the same dates on the performance and drawdown charts.

### Instrument selection

ETF selection first applies hard filters such as index, distribution policy, replication, domicile, TER, size, and age. It then calculates an explainable weighted score from TER (35%), tracking difference (30%), tracking error (15%), fund size (15%), and age (5%). Missing tracking data scores zero for that component instead of being silently guessed.

**Instruments → Discover** opens ETF Explorer. It scans the full local catalog independently of your saved filters. Open a category to see up to three different exposures, star a fund or select funds to compare across categories. Return to **All instruments** to use your filters.

Explorer groups refreshed UCITS ETFs by asset class, strategy and words in the investment focus and index name. It keeps the highest Finder score for each normalized index name, falling back to the investment focus when the index is missing. Ties use ISIN order. Different benchmarks can still hold many of the same securities. Profiles without a recognized asset class, exposure or positive TER stay out of Discover because the catalog cannot distinguish a zero fee from a missing fee.

Search justETF by ISIN or exact ticker. Ambiguous results require an ISIN. Bulk imports validate and deduplicate requests before fetching. Successful rows remain available and failed ISINs can be retried.

Catalog sync requests up to 4,000 rows in pages of at most 500 and reports partial results. It protects enriched profiles and never infers delisting. Relative performance history must overlap and agree with saved dates. Conflicting or disjoint observations leave the prior series intact.

**ETF Refresh** in the sidebar controls the shared background worker. It defaults to off. With Google login enabled, only the admin can change it. The worker prioritizes missing profiles, then older ones, and waits five minutes before retrying failed attempts.

When you run with `-config`, the server saves the switch as `continuous_etf_refresh` in that file. If enabled, refresh resumes on restart even with no tabs open. Without a config file, the switch lasts until the server stops.

Profile refresh collects published top holdings, countries and sectors from justETF. It uses expanded country and sector tables when available. For profiles saved before security coverage was added, use **Refresh** beside an ETF in **Portfolio Analysis**. Refreshing a profile updates shared research and leaves account values, confirmations and PACs alone. A missing or older top holdings table leaves the last usable list and its own reporting date intact.

### Reading Portfolio Analysis

- Use the shared account filter to select one or several accounts. Click an account total in **Asset allocation** to focus it, or **Full portfolio** to reset both filters. With multiple currencies, the buttons show separate current totals. The page details one currency at a time, groups matching ISINs and keeps zero positions visible. **After next PAC** previews assigned monthly amounts at unchanged prices. Unassigned money stays out. The preview does not save transactions.
- Exposure uses the full investment value. A fund worth €1,000 with a published security weight of 5% contributes €50 to that security. Unpublished amounts, unnamed categories and holdings without a matching identifier remain unknown. Countries and sectors use reported weights only.
- Choose **Securities**, **Countries** or **Sectors** in **Published exposure** to see how much of the selected portfolio is identified. **Positions** shows each position’s unknown amount and percentage. A €10,000 ETF with 60% identified leaves €4,000 unknown. Expand the ETF under **Holdings & PAC** to see the same calculation for one account.
- **ETF profile missing** means the catalog entry has no saved profile or weights. Refresh can help. **Partial report** means some weights are known. Refreshing a list of top holdings may still leave the rest unknown. A missing category, unusable weights or absent security identifiers also leave gaps. If the breakdowns fail to load, retry before assessing coverage.
- Choose **Published exposure → By fund** to see the largest source of each security, country or sector. Hover over a segment for its amount, weight and report date. Select a segment or choose a position to highlight it across rows. Row percentages still use the full portfolio in that currency. **Unknown** shows how much each position leaves unidentified.
- After refreshing one ETF or a batch in Portfolio Analysis, open **After refresh** below the coverage bar. It compares the two report dates, weights and amounts for successfully refreshed positions in view. Switch between securities, countries and sectors or preview the next PAC. Both reports use the same position values. For example, an increase from 50% to 58% coverage on €10,000 identifies €800 more without a purchase. A dash means the report gives no identified weight. The comparison lives only in this view and clears on reload. Squirrel discards it if portfolio inputs change during the refresh.
- **Security overlap** compares two published lists by ISIN. A security with weights of 5% and 3% adds three percentage points. Partial lists can miss matches, especially across reporting dates. Different share classes count separately. A dash means no comparison is available. “Only here” means absent from the other reported lists, including those for zero-value entries.
- Select a slice or its label in **Asset allocation**, a row in **Geography & FX**, or a published country or sector to see the amounts by investment and account. Percentages in the dialog are shares of that selection. The same ETF at two brokers appears twice. Select an instrument name to open its details.
- **Geography & FX** follows the selected accounts, currency and PAC scenario. The panel combines reported countries with index estimates and respects explicit hedges. Equity currencies approximate country weights. **Published exposure** uses reported weights only, so its unknown share can differ. Open **Method & sources** for dates, hedge assumptions and gaps.
- **Include cash** adds positive balances to Geography & FX only. Cash geography stays unknown. **Combine currencies in EUR** estimates FX and regional exposure across filtered accounts using the ECB EUR/USD rate. Unsupported currencies are flagged and excluded from the estimate. The USD slider models a change against EUR on unhedged USD amounts only.

The alternatives view uses two conservative peer groups: the same normalized index, or the same asset class, justETF investment focus, strategy, and currency-hedging status. It never compares equity with bonds. “Strictly better” additionally requires no TER or fund-size regression and no change in distribution or replication; other matches are shown as trade-offs rather than recommendations.

An instrument is shared by ISIN. A holding is one position in one account. Holdings lists include zero-value positions with or without a PAC. Removing a PAC leaves the holding in place. Actual weights use active holdings in the same currency. An account's monthly PAC budget is split by holding shares in basis points. The UI allocates residual cents by rounding the running total in holding ID order. A dated snapshot contains all its currencies. Corrections can replace one currency's breakdown, while deletion removes the whole date.

For the base currency, a positive saved emergency goal takes precedence over monthly expenses times reserve months. Clear it to use the calculated target. A zero target leaves progress unavailable. The database cannot distinguish a manually entered goal from a previously saved default.

Italian tax presets live in `squirrel.example.yaml`: 26% for ordinary financial income and 12.5% for Italian/white-list government bonds. They are editable estimates, not tax advice; actual ETF taxation can depend on the fund's underlying assets and the investor's regime.
