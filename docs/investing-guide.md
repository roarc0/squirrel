# Squirrel investing guide

**Before changing anything, ask what the money is for, when you need it, and which number would change your decision.** A balance, an investment return and a projection answer different questions.

| What are you trying to do? | Start here |
| --- | --- |
| Make a plan | [Goals and risk](#goals-and-risk) · [Cash reserve](#cash-reserve) · [Inflation](#inflation) |
| Review the mix | [Allocation](#allocation) · [Monthly PAC](#monthly-pac) · [Overlap](#overlap) |
| Compare products | [ETFs](#etfs) · [Costs](#costs) · [Currencies](#currencies) · [Bonds and BTPs](#bonds-and-btps) |
| Explain a result | [Gain and cash flows](#gain-and-cash-flows) · [Return measures](#return-measures) · [Benchmarks](#benchmarks) |
| Test an idea | [Drawdown](#drawdown) · [Backtests](#backtests) |

General education · Invented examples · Reviewed 24 December 2026. Each topic includes a check you can do in Squirrel.

## Goals and risk

**When would a loss force you to change plans?** Write down the amount, currency, due date and whether that date can move. Willingness to tolerate a loss and ability to absorb it can differ. A €5,000 bill next spring has a different deadline from retirement spending.

**Check in Overview.** Compare upcoming needs with accessible cash. [Bank of Italy on investment horizons](https://economiapertutti.bancaditalia.it/aree-tematiche/risparmio-e-investimenti/introduzione-agli-investimenti/).

## Cash reserve

**How much cash is actually available?** Separate emergencies from bills already promised. With €6,000 accessible and €2,000 due next week, €4,000 remains. At €1,000 of essential monthly expenses that covers four months.

**Check in Overview.** A positive reserve goal overrides expenses × months. Review commitments separately before treating the displayed balance as available. [Reserve calculation](../README.md#overview) · [Bank of Italy on planning](https://economiapertutti.bancaditalia.it/aree-tematiche/risparmio-e-investimenti/la-pianificazione/index.html).

## Inflation

**Will the money buy more?** Compare prices and returns over the same dates. With a 5% nominal return and 3% inflation, purchasing power grows by about 1.94% because 1.05 ÷ 1.03 − 1 ≈ 0.0194. Your spending mix may differ from the index.

**Check in Market Context.** Read the region and observation period. An annual inflation figure cannot adjust a single month’s return directly. [ECB on inflation](https://www.ecb.europa.eu/ecb-and-you/explainers/tell-me-more/html/what_is_inflation.en.html).

## Allocation

**What do I own compared with my plan?** Actual weight measures a position’s share of the account’s investments. Target weight records the intended share. A 65% holding against a 60% target has drifted **+5 percentage points**. A blank target leaves the question open. A 0% target is explicit.

**Check in Investments → Targets.** Compare weights within one account before filtering the list. [How Squirrel measures weights](../README.md#investments-and-tools).

## Monthly PAC

**Where will the next contribution go?** A PAC is a recurring investment plan. A 20% share of a €500 budget assigns €100, even if the fund already represents 60% of the account. Directing new money toward an underweight position can reduce drift without a sale.

**Check in Targets.** Compare both paths at fixed prices. Only a statement confirms a purchase. [Squirrel’s preview assumptions](../README.md#working-across-investment-tabs) · [Investor.gov on rebalancing](https://www.investor.gov/additional-resources/general-resources/publications-research/info-sheets/beginners-guide-asset).

## Overlap

**Do two funds own the same things?** If the same security accounts for 5% of one fund and 3% of another, it contributes 3 percentage points to their measured overlap. With €1,000 in each fund, identified exposure to that security totals €80. Partial lists can hide more.

**Check in Portfolio Analysis.** Match security ISINs, compare report dates and inspect unknown weights. [How Squirrel traces exposure](../README.md#reading-portfolio-analysis).

## ETFs

**What exposure am I buying?** An exchange-traded fund holds or tracks a basket of assets. Start with its objective and index. Check how it tracks that index and whether it pays out income or reinvests it. Two funds with similar names may follow different rules.

**Check in Finder.** Use the ISIN to identify the share class. Verify risks, holding period and costs in the issuer’s current [Key Information Document](https://europa.eu/youreurope/citizens/consumers/financial-products-and-services/investment-products/index_en.htm). [justETF on ETF selection](https://www.justetf.com/en/academy/make-the-right-etf-selection.html).

## Costs

**What does a percentage cost in euros?** A total expense ratio (TER) of 0.20% corresponds to about €20 per year on a constant €10,000. Trading spreads, commissions and account fees can add costs. Historical fund returns already reflect expenses deducted inside the fund.

**Check in Finder.** Compare like exposures. Avoid subtracting the TER again from a published fund return. [Fund costs explained by justETF](https://www.justetf.com/en-be/news/etf/cost-of-etfs-total-expense-ratio-ter-vs-total-cost-of-ownership-tco.html).

## Currencies

**Does buying in EUR remove currency risk?** A fund traded in euros can still own foreign assets. Separate the trading currency, the fund’s reporting currency and the exposures underneath. Check which currency a hedge actually targets.

**Check Geography & FX in Portfolio Analysis.** Look for estimates, missing weights and the exchange-rate date. A country-based estimate cannot establish the exact currency exposure. [justETF on currency risk](https://www.justetf.com/en-be/news/etf/the-effect-of-currencies-on-etfs.html).

## Bonds and BTPs

**What if I need the money before maturity?** A bond’s coupon describes interest on face value. Yield also depends on the price paid and remaining payments. A €1,000 fixed-rate bond with a 3% annual coupon pays €30 per year before tax. Its sale price can fall, and the issuer can default.

**Check in BTP Rank, if enabled.** Compare maturity with your spending date and read the calculation limits. [Bank of Italy on bonds](https://economiapertutti.bancaditalia.it/aree-tematiche/risparmio-e-investimenti/le-obbligazioni/).

## Gain and cash flows

**How did my balance rise while I lost money?** Going from €10,000 to €10,420 after adding €500 leaves a loss of €80. Add €20 of dividends paid out and subtract €5 of fees paid separately. Net investment loss comes to **€65**.

**Check in Performance.** Verify both closing values and dated flows. Count reinvested income and embedded fees only once. Snapshots alone cannot show what you bought. [Statement rules](../README.md#measuring-performance).

## Return measures

**Which percentage answers my question?** Modified Dietz estimates a period return by weighting flows by time invested. Time-weighted return (TWR) removes the effect of deposits and withdrawals. XIRR measures an annualized investor return using dated flows. A large deposit just before a fall can make the investor’s experience very different from the strategy’s.

**Check the screen.** [Performance](../README.md#measuring-performance) uses Modified Dietz. [Backtest](../backend/pkg/backtest/README.md#simulation-conventions) separates simulated strategy and investor results. Compare matching methods and periods.

## Benchmarks

**Is this a fair comparison?** A useful benchmark represents the exposure being evaluated. Match currency, dates, dividend treatment and cash flows. A €500 deposit near the end of a year has less time to grow than the same deposit in January.

**Check in Performance.** Squirrel replays dated flows against a EUR total-return series. A missing required price can prevent comparison. [How the benchmark works](../README.md#measuring-performance).

## Drawdown

**How far did the strategy fall from a previous peak?** A fall from 100 to 80 is a 20% drawdown. It takes a 25% gain from 80 to recover. A deposit can restore an account balance while the investments remain below their prior peak.

**Check in Backtest.** Compare the depth and the time underwater. A recovery may still be missing at the end of the sample. [Squirrel’s risk definitions](../backend/pkg/riskmetrics/README.md).

## Backtests

**Would the conclusion survive a different starting date?** A newer fund can shorten the common history and remove a difficult period. Rerun the original mix over the shorter dates before comparing it with the new mix. Historical results cannot establish future odds.

**Check in Backtest.** Read the actual dates, limiting fund, contribution timing and rebalancing rule. Keep simulated outcomes separate from recorded performance. [Simulation conventions](../backend/pkg/backtest/README.md#simulation-conventions).
