# What would make Squirrel worth opening every month?

24 December 2026 · Product brainstorm · All worked examples are invented

**Make it possible to sit down with a statement, explain the month, and decide whether to change anything in five minutes.** The best ending might be “Everything checks out. Keep the plan.” Then close the app.

Squirrel already has a good reason to earn that trust. It knows the difference between what the owner confirmed, what a fund published, and what a simulation assumes. Make those distinctions useful at the moment someone has a question.

**Find the right section.** [Implemented examples and refinements #1–2](#1-explain-my-month) · [Workflow ideas #4–21](#earlier-experiments-and-follow-ups) · [Bigger bets #22–24](#three-bigger-bets) · [Backtes.to #26–32](#what-to-borrow-from-backtesto) · [Research #35–38](#ideas-from-other-tools) · [How to choose](#how-to-choose-the-next-experiment).

Use the [work list](../../todo.md) to check current status before starting. The [product plan](../financial-product-plan.md) has the longer financial rationale. Keep the numbers below stable so later sessions can refer to an idea by ID.

## 1. Explain my month

[Performance](../../ui/src/views/investments/performance/PerformanceReport.tsx) now guides missing closes. The [statement](../../ui/src/views/investments/performance/Statement.tsx) links amounts to entries and explains the result after the owner reviews the flows. This is the case worth keeping easy to understand.

> **November · Investments only**
>
> Your investments rose from €10,000 to €10,420. You added €500.
> That leaves a loss of €80 inside the account. You also received €20 in dividends outside it and paid €5 in separate fees.
>
> **Net investment loss €65.** Show the calculation →

**Next refinement.** Add a compact waterfall chart beside “Show calculation”. Start with +€420, subtract €500, add €20 and subtract €5. Let each step open the same entries as the running total. Draw it from the [existing breakdown](../../ui/src/views/investments/performance/performance.ts). When the statement is incomplete, give the missing rows that space instead.

| Position | 31 Oct | 30 Nov | Next step |
| --- | ---: | ---: | --- |
| North | €8,000 | €8,420 | Ready |
| Lake | €2,000 | Missing | Enter 30 Nov close |
| Pine | €0 | €0 | Review activity during the month |

Tap the gap to open the existing entry form with the account, position, date and kind filled in. Leave the amount empty. After saving, return to the same period and move focus to the next gap. Keep explicit zeros, including a position bought and sold within the month. Ask for a fresh flow check after edits.

**Where to stop.** A user who only tracks snapshots should still get a useful value comparison. Explain that account statements unlock the gain breakdown. Old snapshots combine accounts, so never split them by today’s holdings or invent a purchase to balance the books.

**Test the idea.** Hand someone the example with Lake missing and a statement showing its €2,000 closing value. Can they finish it on a phone, explain why the gain is negative, and point to the fee without leaving Performance? A full statement importer can wait until this works.

## 2. Compare the next 12 contributions

[Targets](../../ui/src/views/investments/targets/ContributionComparison.tsx) now plots the saved PAC and a monthly split based on target gaps. It includes a tolerance, a skipped month and a table. The next question is **“Once I get there, will I stay there?”**

Imagine €7,000 in A and €3,000 in B, a 60/40 target and €500 of new money per month. The saved PAC sends €400 to A and €100 to B. Plot A’s weight against the 60% line. Offer the same data as a compact table.

| Share in A | Today | Month 1 | Month 2 | Month 3 | Month 4 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Keep the saved PAC | 70.0% | 70.5% | 70.9% | 71.3% | 71.7% |
| Recalculate the gaps each month | 70.0% | 66.7% | 63.6% | 60.9% | 60.0% |

The interesting bit is month four. Tap it to see why the second path changes from €0/€500 to €200/€300. A person copying the first suggested split forever would miss the turn.

**Next refinement.** Borrow the shaded band from the [illustrated rebalancing guide](https://www.backtes.to/docs/backtester/rebalancing). Shade 59–61% when A’s target is 60% with a one percentage point tolerance. Mark the first month all positions qualify and any later exit. Select an exit to see which position broke the band. In this example the gap path enters in month three and reaches the exact target in month four. Those are different milestones.

Keep the existing assumptions visible. Both paths use the assigned amount, prices stay fixed, and neither path sells assets or charges fees. Crossing a band is information. It should never place an order or rewrite the PAC.

**Test the idea.** Ask which path moves A closer, which month the split changes and what the bank will actually do next month. The third answer should be “Check the bank.” Squirrel only knows the saved plan.

## Earlier experiments and follow-ups

### Make manual tracking feel fast

4. **Paste a bank table.** [Quick entry](../../README.md#quick-entry) now accepts reordered columns. In the worked example, River moves from €100 to €1,200.50 and gets flagged. Lake is missing and stays at zero. Pine is new to this account and requires approval. Check €1,280.50 against the statement, then repeat with the remembered layout. A changed header requires a fresh check.

5. **Catch the extra zero.** The current statement preview already checks an independent investment total and flags possible extra zeros. Try two plausible suspects and one missing holding. Show why each row was flagged, keep the difference visible and leave every correction to the owner.

6. **Start from today.** Offer a first-run path with one account, cash and one investment. Show what works immediately and exactly what a second statement will unlock. Give people permission to leave years of missing history alone.

### Turn research into experiments

9. **Try the fund before adding it.** From Finder, spend a hypothetical €500 on the candidate or on the existing PAC split. Compare the changes in identified securities, sectors, costs and unknown weight. Show where the candidate duplicates something already owned. Keep the experiment in memory.

12. **Replay a bad stretch in euros.** Click a drawdown in [Backtest](../../backend/pkg/backtest/README.md) to walk from peak to trough to recovery. Pair the strategy decline with simulated balance and deposits. Highlight the first date the balance recovered and the first date the strategy recovered. Either may still be underwater.

13. **Show the price of a shorter backtest.** When a newer ETF cuts seven years off the shared window, offer two runs of the original plan, one over its full history and one over the shorter window. Compare the proposed change only over common dates. This isolates what changed just because the start date moved.

### Plan around real life

15. **Show what the next €1,000 earns.** In Accounts, preview adding cash or moving it between two accounts in the same currency. Run the existing [tier calculation](../../backend/internal/portfolio/account.go) before and after. Show the slice crossing a rate boundary, the tax estimate and the change in annual net income. Keep fixed fees unchanged when both accounts stay open.

16. **Find the tightest day.** Start with one upcoming bill, available cash, a payday and a planned contribution. Draw the lowest projected available cash before payday against the reserve goal. Let the owner move the bill by a week. Require explicit dates and funding accounts, and count the same commitment once.

17. **Try a three-month break.** In the same cash preview, pause contributions for three months and show both cash retained and contributions skipped. Carry that choice into the target comparison. Avoid estimating forgone market returns.

18. **Put maturities next to commitments.** In BTP Rank, mark a spending date and show which bonds mature before it and by how many days. Keep starred candidates separate from manually confirmed holdings. Leave unsupported cash flows blank and avoid treating maturity as guaranteed available cash.

### Make privacy and trust tangible

19. **Explain any total.** Start with the difference between a filtered Investments total and an all-account snapshot. Expand both into account scope, currency, dates, cash treatment and excluded rows where known. Mark historical account detail unavailable where it was never recorded. Reuse the pattern for reserve and fees.

20. **Preview what leaves the device.** Agent already names the destination and offers **Review shared data**. Resources now previews the excerpt and question separately. Extend the portfolio chat preview to distinguish prior messages from later tool results. Check both against a fake provider.

21. **Rehearse a restore in Settings.** Check a selected export in isolation and show what could be recovered, missing reference rates and the last snapshot per currency. Clearly distinguish a user export from a full database backup. A rehearsal should never replace live rows or call a provider.

## Three bigger bets

22. **Could I have lived through it?** Give Backtest a blind replay. Pick a complete historical window before the exercise starts, hide the dates, and reveal one month at a time. Show the euro balance, deposits and drawdown so far. Let the owner keep, pause or resume the next contribution. Reveal the dates at the end and compare with the unchanged schedule, counting skipped deposits as cash in both total wealth and the explanation. Ask which moment felt hardest. Skip the leaderboard. The useful discovery is when a plan became uncomfortable.

23. **Keep the plan I almost chose.** When deciding between two Sandbox drafts, freeze both allocations, a common hypothetical budget, a start date and a private note about what would change the decision. Revisit them six months later with only the history that arrived since. Show costs, worst decline and ending balance under identical funding, alongside the original reason. If a fund lacks history, leave the comparison pending. Start with one pair and keep both simulations separate from actual performance.

24. **A year in my own words.** Turn twelve reviews into a private, printable annual letter. Ask one optional question at each review, such as “What changed in your life this month?” Pair selected notes with dated evidence at year-end. Show contributions, withdrawals, and gain only for reconciled periods, with gaps visible on a calendar. Let the owner include a chart, hide amounts or remove a note before printing. Try a hand-built example with three invented months before adding storage. The test is whether someone would want to open it again in five years.

## What to borrow from Backtes.to

I explored the portfolio builder, analysis settings, classic portfolio previews, ETF catalogue and factsheet, Tracker, Terminal and FIRE planner in Chrome. The linked guides informed the result-screen ideas. I didn’t run or save a backtest there. The examples below use Squirrel’s data conventions.

One reason to be selective came from the site itself. Both [Tracker](https://www.backtes.to/live-tracker) and [Terminal](https://www.backtes.to/terminal) displayed retirement notices citing low usage. That says little about Squirrel’s audience, but it’s a good reason to test these ideas inside existing workflows before building more destinations.

### 26. Inspect rolling return gaps

[Compare strategies](../../README.md#backtesting-a-pac) shows relative growth against A and ranks fresh monthly starts by ending wealth. Add a pair selector and a separate comparison of [rolling annualized returns](../../backend/pkg/backtest/rolling.go). Match 1, 3 or 5 years by horizon and end date. Show the difference in percentage points, ties and sample count.

Borrow the drill-down from the [Backtes.to comparison guide](https://www.backtes.to/docs/backtester/charts/comparison). Make “10 behind” open those dates, worst gap first. Selecting a window highlights it on both lines. Identical strategies should tie in every window.

### 27. Preview an ETF swap

Start in [Instrument Detail](../../ui/src/views/InstrumentDetailView.tsx) with **Compare with my PAC**. Ask which allocation the ETF would replace. Use the existing equal-budget comparison. Show changed weights, years of history lost and an Undo action before running. Keep edits detached from the saved plan.

### 29. Show what a rule cost

Backtes.to groups assumptions in its [builder](https://www.backtes.to/) and documents event-level consequences in [Composition](https://www.backtes.to/docs/backtester/charts/composition). Squirrel could answer a smaller question first. **How much activity did annual rebalancing create compared with leaving the weights alone?**

Add a read-only event list to a backtest. For each scheduled review, show drift before, actual simulated buys and sells after the deposit, and drift after. Distinguish deposits from rebalancing trades. Count only nonzero trades. Link each event to its [month breakdown](../../ui/src/views/backtest/ReturnHeatmap.tsx).

Start with turnover and trade counts. A later flat-fee scenario needs the engine to deduct fees when trades occur and carry the lower balance forward. A number typed into a fee field cannot establish anyone’s tax liability. Keep these events out of the personal ledger.

### 30. Put bills, contributions and income on one timeline

The most useful part of the [FIRE planner](https://www.backtes.to/fire) was visible before running a simulation. Rows for income and spending sat directly above a chart with a shared time axis and a retirement marker. Its help explained how today’s purchasing power differs from a future nominal amount.

Start with the next 90 days in #16. Show dated inflows above zero and outflows below it. Align a second line for **available cash after each event** with a reserve marker. Select a dip to highlight the responsible rows. Move one date and show the difference in the lowest balance.

> €2,000 available · €1,300 bill on the 8th · €500 PAC on the 10th · €1,600 pay on the 15th
>
> Low point €200 on the 10th. Moving the PAC to the 16th raises the low point to €700. Both scenarios finish at €1,800.

Use the same account, currency and confirmed starting amount. Require the owner to supply planned dates. The example changes only a temporary scenario. A later retirement view can reuse the interaction for the gap between leaving work and a pension starting. Label every amount as today’s money or future money.

### 31. Show the middle of the historical range

[Holding periods](../../ui/src/views/backtest/HoldingPeriods.tsx) already shows worst total return, sample count and the fraction of nonnegative windows. The [simulation guide](https://www.backtes.to/docs/backtester/charts/simulations) shows how a distribution adds the missing context. Is the worst result isolated, or do many windows look similar?

Try a dot for the median, a thick line for the middle half and thin lines to the observed extremes. Keep the current **total return** unit at every horizon. Name the worst window’s actual start and end. Offer a table with all values, and show individual observations for very small samples. Reuse the Go holding-period calculation and extend its result if needed. Annualized rolling returns would change the meaning of this view.

### 32. Explain how two funds can look different and move together

Connect [Security overlap](../../ui/src/views/investments/analysis/Overlap.tsx) with the [correlation matrix](../../ui/src/views/backtest/CorrelationMatrix.tsx). Selecting a pair opens two independent answers, inspired by Backtes.to’s separate [composition](https://www.backtes.to/docs/backtester/charts/composition) and [comparison](https://www.backtes.to/docs/backtester/charts/comparison) views.

- **What do they own in common?** Show matched security weights, report dates and undisclosed portions. A short list gives a lower bound.
- **How did they move?** Show correlation for the same two funds over a chosen common period, including currency, frequency and observation count. If history is missing, keep the first answer available.

Keep both results visible when the lookback changes. A shared holding can explain part of the exposure, but the pair’s correlation alone cannot identify its cause. Reuse Squirrel’s daily convention and leave undefined correlations blank.

## Ideas from other tools

### 35. How big is this position in context?

[Portfolio Performance](https://help.portfolio-performance.info/en/reference/view/taxonomies/using-taxonomies/) shows weight within a group and weight in the full portfolio. Squirrel already has account and currency weights. Add one intermediate comparison inside Position Details using the existing asset class.

**Try it.** A €500 holding is 50% of €1,000 in bonds and 5% of €10,000 invested across selected EUR accounts. Put the two denominators beside the percentages. Retain unclassified investments in the full total. Searching for the fund must leave both figures unchanged. No custom classification editor is needed. [Guide topic](../investing-guide.md#allocation).

### 36. How often did a rough month happen?

[Curvo’s ETF walkthrough](https://curvo.eu/article/understand-your-portfolio-of-etfs-with-backtest) uses monthly return distributions to make volatility concrete. Give Backtest a question above the heatmap, such as “Which months lost at least 5%?” Highlight matching cells and show the count over complete months. Open the month breakdown for any match.

**Try it.** At −5%, include exactly −5.00% and exclude −4.99%. Compare before display rounding. Keep a partial −8% month visible with its partial label and out of both counts. Show “No complete months” when the sample is empty. A count of losing months answers a different question from [peak-to-trough loss](../investing-guide.md#drawdown).

### 38. What did investing cost me last year?

The [Bank of Italy’s guide to investment costs](https://economiapertutti.bancaditalia.it/notizie-e-rubriche/notizie/quanto-costa-la-gestione-degli-investimenti/) distinguishes pre-purchase estimates from actual annual charges. Let an owner review a broker’s annual cost statement alongside Squirrel’s recorded external fees for the same account, currency and dates. Start with a temporary comparison and manual entry. No upload required.

**Try it.** A statement lists €70 of product costs and €30 of service charges, of which €10 is already in Performance. Show €100 reported and €10 matched if the owner confirms the match. Avoid showing €110 or automatically deducting the remaining €90. Some charges may already be reflected in the fund value. Keep the comparison read-only. [Guide topic](../investing-guide.md#costs).

## How to choose the next experiment

For the next portfolio change, use the first difficulty observed below. Keep the [work list](../../todo.md) current and record which example passed when a feature lands.

| If the owner… | Try next | Evidence it helped |
| --- | --- | --- |
| Mistakes a deposit for a gain | The #1 refinement | They explain how the balance rose during a loss. |
| Rearranges statement columns by hand | #4 | They can check the mapping and reuse the existing preview. |
| Wants to understand a close race | #26 | They can find the largest rolling return gap. |
| Moves between a factsheet and Backtest | #27 | They can preview and undo a replacement. |
| Has enough cash at month-end but worries about payday | #30 | They identify the lowest day and explain why it moves. |

Keep statement imports and linked transfers on the [work list](../../todo.md). The comparison experiments can proceed independently. Defer a general-purpose trading terminal, synthetic history and a single portfolio score. Squirrel’s advantage is that the owner can trace each answer back to specific inputs.
