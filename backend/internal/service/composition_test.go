package service

import (
	"testing"

	"connectrpc.com/connect"

	"github.com/roarc0/squirrel/backend/internal/auth"
	"github.com/roarc0/squirrel/backend/internal/portfolio"
	portv1 "github.com/roarc0/squirrel/proto/gen/go/v1"
)

func TestListFundCompositionsActiveAccounts(t *testing.T) {
	db := mustOpenStore(t)
	defer db.Close()
	ctx := auth.WithUser(t.Context(), auth.User{GoogleID: "owner"})
	var ids []int64
	for _, isin := range []string{"IE00B4L5Y983", "IE00BK5BQT80", "IE00B3XXRP09"} {
		inst := portfolio.Instrument{ISIN: isin, Name: isin, FundCurrency: "USD", Distribution: "accumulating", Replication: "physical_full",
			Composition: &portfolio.InstrumentComposition{AsOf: "2026-01-31", HoldingsAsOf: "2026-02-28",
				Countries: []portfolio.ExposureWeight{{Name: "Italy", WeightBPS: 1500}},
				Sectors:   []portfolio.ExposureWeight{{Name: "Energy", WeightBPS: 600}},
				Holdings:  []portfolio.HoldingWeight{{Name: "Apple", ISIN: "US0378331005", WeightBPS: 500}}}}
		if err := db.SaveInstrument(ctx, &inst); err != nil {
			t.Fatal(err)
		}
		ids = append(ids, inst.ID)
	}
	for _, row := range []struct {
		name, owner string
		archived    bool
		id          int64
	}{
		{"One", "owner", false, ids[0]}, {"Two", "owner", false, ids[0]}, {"Old", "owner", true, ids[1]}, {"Private", "other", false, ids[2]},
	} {
		a := portfolio.Account{Name: row.name, Currency: "EUR", Archived: row.archived}
		if err := db.SaveAccount(ctx, &a, row.owner); err != nil {
			t.Fatal(err)
		}
		if err := db.SaveHolding(ctx, &portfolio.Holding{AccountID: a.ID, InstrumentID: row.id}); err != nil {
			t.Fatal(err)
		}
	}
	res, err := (&Server{store: db}).ListFundCompositions(ctx, connect.NewRequest(&portv1.ListFundCompositionsRequest{}))
	if err != nil {
		t.Fatal(err)
	}
	if len(res.Msg.Funds) != 1 {
		t.Fatalf("unexpected funds %v", res.Msg)
	}
	f := res.Msg.Funds[0]
	if f.InstrumentId != ids[0] || f.AsOf != "2026-01-31" || f.HoldingsAsOf != "2026-02-28" ||
		len(f.Holdings) != 1 || f.Holdings[0].Isin != "US0378331005" || f.Holdings[0].WeightBps != 500 ||
		len(f.Countries) != 1 || f.Countries[0].WeightBps != 1500 || len(f.Sectors) != 1 || f.Sectors[0].WeightBps != 600 {
		t.Fatalf("bad composition %v", f)
	}
}
