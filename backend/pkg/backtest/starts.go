package backtest

import (
	"math"
	"time"
)

type Start struct {
	From, To          time.Time
	Years             int
	Value, Annualized float64
}

// No trades occur between monthly closes. Replaying only the first of each
// month gives the same ending values and unitized returns as the daily engine.
func monthlyStarts(h History, plan Plan, rebalance string) ([]Start, error) {
	var months History
	months.Levels = make(map[string][]float64)
	for i, date := range h.Dates {
		if date.Day() != 1 {
			continue
		}
		months.Dates = append(months.Dates, date)
		for _, a := range plan.Allocations {
			months.Levels[a.AssetID] = append(months.Levels[a.AssetID], h.Levels[a.AssetID][i])
		}
	}
	var starts []Start
	for i, from := range months.Dates {
		end := min(i+15*12+1, len(months.Dates))
		if end-i <= 12 {
			break
		}
		window := History{Dates: months.Dates[i:end], Levels: make(map[string][]float64)}
		for id, levels := range months.Levels {
			window.Levels[id] = levels[i:end]
		}
		replay, err := simulate(window, plan, rebalance)
		if err != nil {
			return nil, err
		}
		for _, years := range []int{1, 3, 5, 10, 15} {
			if years*12 >= len(replay.Days) {
				break
			}
			last := replay.Days[years*12]
			elapsed := last.Time.Sub(from).Hours() / (24 * 365.25)
			// The anniversary close includes the first deposit of the following year.
			starts = append(starts, Start{From: from, To: last.Time, Years: years, Value: last.Value - plan.Monthly,
				Annualized: math.Expm1(math.Log(last.Index) / elapsed)})
		}
	}
	return starts, nil
}
