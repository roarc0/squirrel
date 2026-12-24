package service

import (
	"github.com/roarc0/squirrel/backend/internal/portfolio"
	portv1 "github.com/roarc0/squirrel/proto/gen/go/v1"
)

func snapshotToProto(s portfolio.Snapshot) *portv1.Snapshot {
	out := &portv1.Snapshot{
		Id:             s.ID,
		ObservedOn:     s.ObservedOn,
		Currency:       s.Currency,
		CashMinor:      s.CashMinor,
		InvestedMinor:  s.InvestedMinor,
		PortfolioMinor: s.PortfolioMinor,
		TotalMinor:     s.TotalMinor,
		MissingBasis:   s.MissingBasis,
		AggregateOnly:  s.AggregateOnly,
	}
	for _, p := range s.Positions {
		out.Positions = append(out.Positions, &portv1.SnapshotPosition{
			Isin: p.ISIN, Name: p.Name, ValueMinor: p.ValueMinor, InvestedMinor: p.InvestedMinor, MissingBasis: p.MissingBasis,
		})
	}
	return out
}
