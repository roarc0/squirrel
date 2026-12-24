package service

import (
	"reflect"
	"testing"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/proto"

	"github.com/roarc0/squirrel/backend/internal/auth"
	"github.com/roarc0/squirrel/backend/internal/portfolio"
	"github.com/roarc0/squirrel/backend/internal/store"
	portv1 "github.com/roarc0/squirrel/proto/gen/go/v1"
)

func TestReconcileHoldingsWithSnapshot(t *testing.T) {
	db, err := store.Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	srv := &Server{store: db}
	const owner = "owner"
	ctx := auth.WithUser(t.Context(), auth.User{GoogleID: owner})
	account := func(name, user string, archived bool) int64 {
		t.Helper()
		a := portfolio.Account{Name: name, Currency: "EUR", Archived: archived, BalanceMinor: 123}
		if err := db.SaveAccount(ctx, &a, user); err != nil {
			t.Fatal(err)
		}
		return a.ID
	}
	a, b := account("A", owner, false), account("B", owner, false)
	other, archived := account("Other", "second", false), account("Archived", owner, true)
	inst := portfolio.Instrument{ISIN: "IE00B4L5Y983", Name: "Demo", FundCurrency: "USD", Distribution: "accumulating", Replication: "physical_full"}
	if err := db.SaveInstrument(ctx, &inst); err != nil {
		t.Fatal(err)
	}
	original, err := db.GetInstrumentByID(ctx, inst.ID)
	if err != nil {
		t.Fatal(err)
	}
	seed := func(id int64) *portv1.HoldingAction {
		t.Helper()
		h := portfolio.Holding{AccountID: id, InstrumentID: inst.ID, ValueMinor: 900, InvestedMinor: 800, PACBPS: 5000, TaxBPS: 2600, Notes: "keep"}
		if err := db.SaveHolding(ctx, &h); err != nil {
			t.Fatal(err)
		}
		return &portv1.HoldingAction{Kind: "remove", HoldingId: h.ID, AccountId: id, InstrumentId: inst.ID, ValueMinor: h.ValueMinor, InvestedMinor: h.InvestedMinor, PacBps: h.PACBPS, UpdatedAt: h.UpdatedAt, Currency: "EUR"}
	}
	remove := seed(a)
	foreign, inactive := seed(other), seed(archived)
	if _, err := db.DB().Exec("UPDATE holdings SET value_confirmed_at='', invested_confirmed_at=''"); err != nil {
		t.Fatal(err)
	}
	const date = "2024-01-01"
	if err := db.SaveSnapshot(ctx, date, owner, 0); err != nil {
		t.Fatal(err)
	}
	read := func() []portfolio.Holding {
		t.Helper()
		rows, err := db.ListHoldings(ctx, owner)
		if err != nil {
			t.Fatal(err)
		}
		return rows
	}
	before := read()
	add := &portv1.HoldingAddition{AccountId: b, InstrumentId: inst.ID, Currency: "EUR", ValueMinor: 500, InvestedMinor: 600, TaxBps: 0}
	entries := func(id int64) []store.InvestmentActivity {
		t.Helper()
		_, rows, err := db.InvestmentRecords(ctx, owner, id, "EUR")
		if err != nil {
			t.Fatal(err)
		}
		return rows
	}
	fail := func(req *portv1.UpdateSituationRequest) {
		t.Helper()
		if len(req.AccountUpdates) == 0 {
			req.AccountUpdates = []*portv1.AccountCashUpdate{{AccountId: a, BalanceMinor: 999}}
		}
		if _, err := srv.UpdateSituation(ctx, connect.NewRequest(req)); connect.CodeOf(err) != connect.CodeInvalidArgument {
			t.Fatalf("expected rejection for %v, got %v", req, err)
		}
		if len(entries(a)) != 0 || len(entries(b)) != 0 {
			t.Fatal("failed review kept activity")
		}
		accounts, err := db.ListAccounts(ctx, owner)
		if err != nil || !reflect.DeepEqual(before, read()) {
			t.Fatalf("failed request changed positions: %v", err)
		}
		for _, acc := range accounts {
			if acc.BalanceMinor != 123 {
				t.Fatal("cash update was not rolled back")
			}
		}
	}
	fail(&portv1.UpdateSituationRequest{AccountUpdates: []*portv1.AccountCashUpdate{{AccountId: a, BalanceMinor: 999, ExpectedBalanceMinor: proto.Int64(0)}}})
	fail(&portv1.UpdateSituationRequest{AccountUpdates: []*portv1.AccountCashUpdate{{AccountId: a, BalanceMinor: 999, ExpectedCurrency: proto.String("USD")}}})
	for _, edit := range []*portv1.HoldingValueUpdate{
		{ExpectedValueMinor: proto.Int64(0)}, {ExpectedInvestedMinor: proto.Int64(0)},
		{ExpectedAccountId: proto.Int64(b)}, {ExpectedInstrumentId: proto.Int64(inst.ID + 1)},
		{ExpectedCurrency: proto.String("USD")},
	} {
		edit.HoldingId = remove.HoldingId
		edit.ValueMinor = 1500
		fail(&portv1.UpdateSituationRequest{HoldingUpdates: []*portv1.HoldingValueUpdate{edit}})
	}
	for _, action := range []*portv1.HoldingAction{foreign, inactive, nil} {
		fail(&portv1.UpdateSituationRequest{Actions: []*portv1.HoldingAction{action}})
	}
	for _, edit := range []func(*portv1.HoldingAction){
		func(h *portv1.HoldingAction) { h.Kind = "unknown" },
		func(h *portv1.HoldingAction) { h.Kind, h.AccountId = "add", b },
		func(h *portv1.HoldingAction) { h.AccountId = b },
		func(h *portv1.HoldingAction) { h.InstrumentId++ },
		func(h *portv1.HoldingAction) { h.ValueMinor++ },
		func(h *portv1.HoldingAction) { h.InvestedMinor++ },
		func(h *portv1.HoldingAction) { h.PacBps++ },
		func(h *portv1.HoldingAction) { h.UpdatedAt = "stale" },
		func(h *portv1.HoldingAction) { h.Currency = "USD" },
	} {
		h := proto.CloneOf(remove)
		edit(h)
		fail(&portv1.UpdateSituationRequest{Actions: []*portv1.HoldingAction{h}})
	}
	fail(&portv1.UpdateSituationRequest{Actions: []*portv1.HoldingAction{remove, remove}})
	fail(&portv1.UpdateSituationRequest{Actions: []*portv1.HoldingAction{remove}, HoldingUpdates: []*portv1.HoldingValueUpdate{{HoldingId: remove.HoldingId}}})
	fail(&portv1.UpdateSituationRequest{Additions: []*portv1.HoldingAddition{add, add}})
	for _, id := range []int64{a, account("Other empty", "second", false), account("Archived empty", owner, true)} {
		fail(&portv1.UpdateSituationRequest{Actions: []*portv1.HoldingAction{remove}, Additions: []*portv1.HoldingAddition{{AccountId: id, InstrumentId: inst.ID, Currency: "EUR"}}})
	}
	for _, edit := range []func(*portv1.HoldingAddition){
		func(h *portv1.HoldingAddition) { h.Currency = "USD" },
		func(h *portv1.HoldingAddition) { h.InstrumentId++ },
		func(h *portv1.HoldingAddition) { h.TaxBps = 10001 },
		func(h *portv1.HoldingAddition) { h.ValueMinor = -1 },
		func(h *portv1.HoldingAddition) { h.InvestedMinor = -1 },
	} {
		h := proto.CloneOf(add)
		edit(h)
		fail(&portv1.UpdateSituationRequest{Additions: []*portv1.HoldingAddition{h}})
	}
	fail(&portv1.UpdateSituationRequest{Actions: []*portv1.HoldingAction{remove}, Additions: []*portv1.HoldingAddition{add}, SaveSnapshot: true, ObservedOn: proto.String(date)})
	activity := func(h *portv1.HoldingAction, kind string, amount int64) *portv1.ReviewedActivity {
		return &portv1.ReviewedActivity{AccountId: h.AccountId, InstrumentId: inst.ID, Currency: "EUR", HoldingId: proto.Int64(h.HoldingId),
			Entry: &portv1.InvestmentActivity{Isin: inst.ISIN, Kind: kind, ObservedOn: "2024-01-02", AmountMinor: proto.Int64(amount)}}
	}
	purchase := activity(remove, "contribution", 100)
	total := &portv1.StatementTotal{AccountId: b, Currency: "EUR", InvestmentsMinor: 500}
	for _, totals := range [][]*portv1.StatementTotal{
		{nil}, {total, total}, {{AccountId: other, Currency: "EUR", InvestmentsMinor: 900}},
		{{AccountId: archived, Currency: "EUR", InvestmentsMinor: 900}}, {{AccountId: b, Currency: "USD", InvestmentsMinor: 500}},
		{{AccountId: b, Currency: "EUR", InvestmentsMinor: 501}},
	} {
		fail(&portv1.UpdateSituationRequest{Additions: []*portv1.HoldingAddition{add}, Activity: []*portv1.ReviewedActivity{purchase}, StatementTotals: totals})
	}
	for _, edit := range []func(*portv1.ReviewedActivity){
		func(r *portv1.ReviewedActivity) { r.Entry = nil },
		func(r *portv1.ReviewedActivity) { r.Entry.Id = 1 },
		func(r *portv1.ReviewedActivity) { r.Entry.Isin = "IE00B579F325" },
		func(r *portv1.ReviewedActivity) { r.Entry.AmountMinor = nil },
		func(r *portv1.ReviewedActivity) { r.HoldingId = nil },
		func(r *portv1.ReviewedActivity) { r.HoldingId = &foreign.HoldingId },
		func(r *portv1.ReviewedActivity) { r.InstrumentId++ },
		func(r *portv1.ReviewedActivity) { r.Currency = "USD" },
	} {
		item := proto.CloneOf(purchase)
		edit(item)
		fail(&portv1.UpdateSituationRequest{Activity: []*portv1.ReviewedActivity{item}})
	}
	for _, item := range []*portv1.ReviewedActivity{nil, activity(foreign, "fee", 1), activity(inactive, "fee", 1), activity(remove, "valuation", 901)} {
		fail(&portv1.UpdateSituationRequest{Activity: []*portv1.ReviewedActivity{item}})
	}
	fail(&portv1.UpdateSituationRequest{Actions: []*portv1.HoldingAction{remove}, Activity: []*portv1.ReviewedActivity{purchase}})
	fail(&portv1.UpdateSituationRequest{HoldingUpdates: []*portv1.HoldingValueUpdate{{HoldingId: remove.HoldingId, ValueMinor: 1000}},
		Activity: []*portv1.ReviewedActivity{purchase, purchase}})
	fail(&portv1.UpdateSituationRequest{Activity: []*portv1.ReviewedActivity{purchase}, SaveSnapshot: true, ObservedOn: proto.String(date)})
	save := func(req *portv1.UpdateSituationRequest) {
		t.Helper()
		res, err := srv.UpdateSituation(ctx, connect.NewRequest(req))
		if err != nil || res.Msg.SnapshotSaved != req.SaveSnapshot {
			t.Fatalf("reconcile: %v, %v", res, err)
		}
	}
	remove.Kind = "stop_pac"
	mark := activity(remove, "valuation", 500)
	mark.AccountId, mark.HoldingId = b, nil
	save(&portv1.UpdateSituationRequest{Actions: []*portv1.HoldingAction{remove}, Additions: []*portv1.HoldingAddition{add},
		Activity: []*portv1.ReviewedActivity{mark}, StatementTotals: []*portv1.StatementTotal{total}})
	if len(entries(a)) != 0 || len(entries(b)) != 1 {
		t.Fatal("activity attributed to wrong account")
	}
	stopped, err := db.GetHolding(ctx, remove.HoldingId, owner)
	if err != nil || stopped.IsPAC || stopped.PACBPS != 0 || stopped.ValueMinor != 900 || stopped.InvestedMinor != 800 || stopped.ValueConfirmedAt != "" || stopped.InvestedConfirmedAt != "" || stopped.Notes != "keep" {
		t.Fatalf("stop PAC: %+v %v", stopped, err)
	}
	rows := read()
	if len(rows) != 2 || rows[1].AccountID != b || rows[1].InstrumentID != inst.ID || rows[1].IsPAC || rows[1].PACBPS != 0 || rows[1].PACFrequency != "monthly" || rows[1].ValueMinor != 500 || rows[1].InvestedMinor != 600 || rows[1].TaxBPS != 0 || rows[1].ValueConfirmedAt == "" || rows[1].InvestedConfirmedAt == "" {
		t.Fatalf("added holding: %+v", rows)
	}
	stopped.PACBPS = 5000
	if err := db.SaveHolding(ctx, stopped); err != nil {
		t.Fatal(err)
	}
	remove.Kind = "close"
	remove.UpdatedAt = stopped.UpdatedAt
	save(&portv1.UpdateSituationRequest{Actions: []*portv1.HoldingAction{remove}, SaveSnapshot: true, ObservedOn: proto.String("2024-01-02"),
		Activity: []*portv1.ReviewedActivity{activity(remove, "valuation", 0), activity(remove, "withdrawal", 910)}})
	if rows := entries(a); len(rows) != 2 || *rows[0].Amount != 0 || *rows[1].Amount != 910 {
		t.Fatalf("close records: %v", rows)
	}
	closed, err := db.GetHolding(ctx, remove.HoldingId, owner)
	if err != nil || closed.IsPAC || closed.PACBPS != 0 || closed.ValueMinor != 0 || closed.InvestedMinor != 0 || closed.ValueConfirmedAt == "" || closed.InvestedConfirmedAt == "" || closed.Notes != "keep" {
		t.Fatalf("close: %+v %v", closed, err)
	}
	remove.Kind = "remove"
	remove.ValueMinor, remove.InvestedMinor, remove.PacBps, remove.UpdatedAt = 0, 0, 0, closed.UpdatedAt
	save(&portv1.UpdateSituationRequest{Actions: []*portv1.HoldingAction{remove}})
	if rows := read(); len(rows) != 1 || rows[0].AccountID != b || rows[0].ValueMinor != 500 {
		t.Fatalf("remove affected another account: %+v", rows)
	}
	save(&portv1.UpdateSituationRequest{Additions: []*portv1.HoldingAddition{{AccountId: a, InstrumentId: inst.ID, Currency: "EUR", TaxBps: 1250}}})
	if rows := read(); len(rows) != 2 || rows[1].AccountID != a || rows[1].ValueMinor != 0 || rows[1].InvestedMinor != 0 || rows[1].IsPAC || rows[1].TaxBPS != 1250 {
		t.Fatalf("zero position was not preserved: %+v", rows)
	}
	snaps, err := db.ListSnapshots(ctx, owner)
	if err != nil || len(snaps) != 2 || snaps[0].PortfolioMinor != 900 || snaps[0].InvestedMinor != 800 || snaps[1].PortfolioMinor != 500 || snaps[1].InvestedMinor != 600 || snaps[0].CashMinor != 246 || snaps[1].CashMinor != 246 {
		t.Fatalf("history changed: %+v %v", snaps, err)
	}
	if len(entries(a)) != 2 {
		t.Fatal("remove changed past activity")
	}
	if current, err := db.GetInstrumentByID(ctx, inst.ID); err != nil || !reflect.DeepEqual(original, current) {
		t.Fatalf("shared instrument changed: %+v %v", current, err)
	}
}

func TestSnapshotPositionHistory(t *testing.T) {
	db, err := store.Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	_, err = db.DB().Exec(`
		INSERT INTO snapshots(id,user_id,observed_on,created_at) VALUES
			(1,'owner','2025-01-01',''), (2,'owner','2025-02-01',''), (3,'other','2025-01-01','');
		INSERT INTO snapshot_entries(snapshot_id,account_name,currency,kind,asset_key,asset_name,invested_minor,value_minor,tax_bps) VALUES
			(1,'A','EUR','cash','','Cash',0,50,0),
			(1,'A','EUR','holding','IE00B4L5Y983','Original',200,300,0),
			(1,'B','EUR','holding','ie00b4l5y983','Original',0,100,0),
			(1,'A','EUR','holding','IE00B579F325','Zero',0,0,0),
			(1,'C','USD','holding','IE00B4L5Y983','Original',900,800,0),
			(2,'A','EUR','cash','','Cash',0,10,0),
			(2,'Manual correction','USD','holding','manual','Investments',70,60,0),
			(2,'B','CHF','holding','IE00B579F325','Known',0,50,0),
			(2,'B','CHF','holding','','Missing',10,20,0),
			(3,'Other','EUR','holding','IE00B4L5Y983','Other',2000,3000,0);`)
	if err != nil {
		t.Fatal(err)
	}

	srv := &Server{store: db}
	ctx := auth.WithUser(t.Context(), auth.User{GoogleID: "owner"})
	list := func(include *bool) []*portv1.Snapshot {
		t.Helper()
		res, err := srv.ListSnapshots(ctx, connect.NewRequest(&portv1.ListSnapshotsRequest{Sort: proto.String("date:asc"), IncludePositions: include}))
		if err != nil || len(res.Msg.Snapshots) != 5 {
			t.Fatalf("snapshot scope: %v %v", res, err)
		}
		return res.Msg.Snapshots
	}
	summary := list(nil)
	detail := list(proto.Bool(true))
	for i, row := range detail {
		original := proto.CloneOf(row)
		original.Positions, original.AggregateOnly, original.MissingBasis = nil, false, false
		if !proto.Equal(summary[i], original) {
			t.Fatalf("summary contract changed: %v %v", summary[i], original)
		}
	}
	eur, usd := detail[0], detail[1]
	if eur.Currency != "EUR" || !eur.MissingBasis || eur.AggregateOnly || len(eur.Positions) != 2 || eur.TotalMinor != 450 || eur.InvestedMinor != 200 {
		t.Fatalf("wrong EUR snapshot: %v", eur)
	}
	if !proto.Equal(eur.Positions[0], &portv1.SnapshotPosition{Isin: "IE00B4L5Y983", Name: "Original", InvestedMinor: 200, ValueMinor: 400, MissingBasis: true}) ||
		!proto.Equal(eur.Positions[1], &portv1.SnapshotPosition{Isin: "IE00B579F325", Name: "Zero"}) {
		t.Fatalf("invalid positions: %v", eur.Positions)
	}
	if usd.MissingBasis || usd.AggregateOnly || len(usd.Positions) != 1 || usd.Positions[0].ValueMinor != 800 || usd.Positions[0].MissingBasis {
		t.Fatalf("currency contamination: %v", usd)
	}
	unknown, cash, manual := detail[2], detail[3], detail[4]
	if !unknown.AggregateOnly || !unknown.MissingBasis || len(unknown.Positions) != 0 || unknown.TotalMinor != 70 ||
		!manual.AggregateOnly || manual.MissingBasis || len(manual.Positions) != 0 || manual.TotalMinor != 60 ||
		cash.AggregateOnly || cash.MissingBasis || len(cash.Positions) != 0 || cash.TotalMinor != 10 {
		t.Fatalf("unreliable history handling: %v", detail[2:])
	}
}

func TestReviewMovementCorrection(t *testing.T) {
	db := mustOpenStore(t)
	defer db.Close()
	srv := &Server{store: db}
	ctx := auth.WithUser(t.Context(), auth.User{GoogleID: "owner"})
	account := portfolio.Account{Name: "Broker", Currency: "EUR", BalanceMinor: 123}
	inst := portfolio.Instrument{ISIN: "IE00B4L5Y983", Name: "Demo", FundCurrency: "USD", Distribution: "accumulating", Replication: "physical_full"}
	if err := db.SaveAccount(ctx, &account, "owner"); err != nil {
		t.Fatal(err)
	}
	if err := db.SaveInstrument(ctx, &inst); err != nil {
		t.Fatal(err)
	}
	h := portfolio.Holding{AccountID: account.ID, InstrumentID: inst.ID, ValueMinor: 1100, InvestedMinor: 700}
	if err := db.SaveHolding(ctx, &h); err != nil {
		t.Fatal(err)
	}
	entry := store.InvestmentActivity{ISIN: inst.ISIN, Kind: "contribution", ObservedOn: "2024-01-02", Amount: proto.Int64(500)}
	if err := db.AddInvestmentActivity(ctx, "owner", account.ID, "EUR", entry); err != nil {
		t.Fatal(err)
	}
	read := func() store.InvestmentActivity {
		t.Helper()
		_, rows, err := db.InvestmentRecords(ctx, "owner", account.ID, "EUR")
		if err != nil || len(rows) != 1 {
			t.Fatalf("expected one daily total: %v %v", rows, err)
		}
		return rows[0]
	}
	original := read()
	update := &portv1.ReviewedActivity{AccountId: account.ID, HoldingId: &h.ID, InstrumentId: inst.ID, Currency: "EUR",
		ExpectedAmountMinor: proto.Int64(500), Entry: &portv1.InvestmentActivity{Id: original.ID, Isin: inst.ISIN, Kind: entry.Kind, ObservedOn: entry.ObservedOn, AmountMinor: proto.Int64(1100)}}
	for _, edit := range []func(*portv1.ReviewedActivity){
		func(r *portv1.ReviewedActivity) { r.ExpectedAmountMinor = nil },
		func(r *portv1.ReviewedActivity) { r.ExpectedAmountMinor = proto.Int64(501) },
		func(r *portv1.ReviewedActivity) { r.Entry.Id = 0; r.Entry.ObservedOn = "2024-02-01" },
		func(r *portv1.ReviewedActivity) { r.Entry.Id++ },
		func(r *portv1.ReviewedActivity) { r.Entry.Kind = "valuation" },
		func(r *portv1.ReviewedActivity) { r.Entry.Kind = "fee" },
		func(r *portv1.ReviewedActivity) { r.Entry.ObservedOn = "2024-01-03" },
		func(r *portv1.ReviewedActivity) { r.Entry.AmountMinor = proto.Int64(0) },
	} {
		item := proto.CloneOf(update)
		edit(item)
		req := &portv1.UpdateSituationRequest{
			AccountUpdates: []*portv1.AccountCashUpdate{{AccountId: account.ID, BalanceMinor: 999}},
			Activity:       []*portv1.ReviewedActivity{item},
		}
		_, err := srv.UpdateSituation(ctx, connect.NewRequest(req))
		if connect.CodeOf(err) != connect.CodeInvalidArgument {
			t.Fatalf("accepted invalid correction %v", item)
		}
	}
	req := &portv1.UpdateSituationRequest{Activity: []*portv1.ReviewedActivity{update}}
	other := auth.WithUser(t.Context(), auth.User{GoogleID: "other"})
	if _, err := srv.UpdateSituation(other, connect.NewRequest(req)); connect.CodeOf(err) != connect.CodeInvalidArgument {
		t.Fatal("foreign correction accepted")
	}
	// A later failure must also roll back a successful daily total change.
	req.StatementTotals = []*portv1.StatementTotal{{AccountId: account.ID, Currency: "EUR", InvestmentsMinor: 100}}
	if _, err := srv.UpdateSituation(ctx, connect.NewRequest(req)); connect.CodeOf(err) != connect.CodeInvalidArgument {
		t.Fatal("mismatched statement accepted")
	}
	accounts, err := db.ListAccounts(ctx, "owner")
	if err != nil || accounts[0].BalanceMinor != 123 || !reflect.DeepEqual(read(), original) {
		t.Fatal("failed review changed cash or activity")
	}
	req.StatementTotals = nil
	if _, err := srv.UpdateSituation(ctx, connect.NewRequest(req)); err != nil {
		t.Fatal(err)
	}
	if _, err := srv.UpdateSituation(ctx, connect.NewRequest(req)); connect.CodeOf(err) != connect.CodeInvalidArgument {
		t.Fatal("stale correction accepted")
	}
	if got := read(); got.ID != original.ID || *got.Amount != 1100 {
		t.Fatal("daily total was not corrected in place")
	}
}
