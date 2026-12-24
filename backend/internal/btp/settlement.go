package btp

import "time"

var rome, _ = time.LoadLocation("Europe/Rome")

func marketDate(stamp time.Time) time.Time {
	if rome != nil {
		stamp = stamp.In(rome)
	}
	return time.Date(stamp.Year(), stamp.Month(), stamp.Day(), 0, 0, 0, 0, time.UTC)
}

// Assume a trade on the snapshot date. Euronext switches to T+1 on 11 Oct 2027.
func settlementDate(trade time.Time) time.Time {
	days := 2
	if !trade.Before(time.Date(2027, 10, 11, 0, 0, 0, 0, time.UTC)) {
		days = 1
	}
	for days > 0 {
		trade = trade.AddDate(0, 0, 1)
		if trade.Weekday() == time.Saturday || trade.Weekday() == time.Sunday {
			continue
		}
		switch trade.Format("01-02") {
		case "01-01", "05-01", "12-25", "12-26":
			continue
		}
		// TARGET also closes on Good Friday and Easter Monday.
		if trade.Month() == time.March || trade.Month() == time.April {
			easter := easterSunday(trade.Year())
			if trade.Equal(easter.AddDate(0, 0, -2)) || trade.Equal(easter.AddDate(0, 0, 1)) {
				continue
			}
		}
		days--
	}
	return trade
}

// Gregorian Easter (Meeus/Jones/Butcher).
func easterSunday(year int) time.Time {
	a, b, c := year%19, year/100, year%100
	d, e := b/4, b%4
	f := (b + 8) / 25
	g := (b - f + 1) / 3
	h := (19*a + b - d - g + 15) % 30
	i, k := c/4, c%4
	l := (32 + 2*e + 2*i - h - k) % 7
	m := (a + 11*h + 22*l) / 451
	n := h + l - 7*m + 114
	return time.Date(year, time.Month(n/31), n%31+1, 0, 0, 0, 0, time.UTC)
}
