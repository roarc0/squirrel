package store

import (
	"context"
	"database/sql"
	"errors"
	"path/filepath"
	"testing"
	"time"

	"github.com/pressly/goose/v3"

	"github.com/roarc0/squirrel/backend/internal/ecb"
	"github.com/roarc0/squirrel/backend/internal/portfolio"
)

func TestStoreRoundTrip(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	ctx := context.Background()
	if err := s.SaveReferenceRate(ctx, portfolio.ReferenceRate{Code: "ecb_dfr", Label: "ECB deposit facility", RateBPS: 200, ObservedOn: "2026-01-01"}); err != nil {
		t.Fatal(err)
	}
	limit, fixed := int64(5_000_000), int64(300)
	account := portfolio.Account{Name: "Savings", Currency: "eur", BalanceMinor: 7_000_000, Tiers: []portfolio.InterestTier{{UpToMinor: &limit, FixedRateBPS: &fixed}, {ReferenceCode: "ecb_dfr"}}}
	if err := s.SaveAccount(ctx, &account, "testuser"); err != nil {
		t.Fatal(err)
	}
	accounts, err := s.ListAccounts(ctx, "testuser")
	if err != nil {
		t.Fatal(err)
	}
	if len(accounts) != 1 || len(accounts[0].Tiers) != 2 || accounts[0].Currency != "EUR" || accounts[0].Type != portfolio.AccountTypeOther || !accounts[0].Preferred {
		t.Fatalf("unexpected accounts: %+v", accounts)
	}
	second := portfolio.Account{Name: "Broker", Type: portfolio.AccountTypeBroker, Currency: "EUR", Preferred: true}
	if err := s.SaveAccount(ctx, &second, "testuser"); err != nil {
		t.Fatal(err)
	}
	accounts, err = s.ListAccounts(ctx, "testuser")
	if err != nil || len(accounts) != 2 || !accounts[0].Preferred || accounts[1].Preferred {
		t.Fatalf("expected only Broker to be preferred: err=%v accounts=%+v", err, accounts)
	}
	second.Archived = true
	if err := s.SaveAccount(ctx, &second, "testuser"); err != nil {
		t.Fatal(err)
	}
	accounts, err = s.ListAccounts(ctx, "testuser")
	if err != nil || !accounts[0].Preferred || accounts[1].Preferred || !accounts[1].Archived {
		t.Fatalf("expected archived Broker and active preferred Savings: err=%v accounts=%+v", err, accounts)
	}

	instrument := portfolio.Instrument{ISIN: "ie00b4l5y983", Name: "World ETF", Provider: "Provider", InvestmentFocus: "Equity, World", AssetClass: "equity", Strategy: "broad", Distribution: portfolio.DistributionAccumulating, Replication: portfolio.ReplicationPhysicalFull, FundCurrency: "eur", TERBPS: 20, RefreshedAt: "2026-08-21T12:00:00Z"}
	if err := s.SaveInstrument(ctx, &instrument); err != nil {
		t.Fatal(err)
	}
	instrument.TERBPS = 12
	if err := s.SaveInstrument(ctx, &instrument); err != nil {
		t.Fatal(err)
	}
	instruments, err := s.ListInstruments(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if len(instruments) != 1 || instruments[0].TERBPS != 12 || instruments[0].InstrumentType != portfolio.InstrumentTypeETF {
		t.Fatalf("unexpected instruments: %+v", instruments)
	}
	if err := s.SetInstrumentStarred(ctx, instrument.ISIN, true); err != nil {
		t.Fatal(err)
	}
	catalog := instrument
	catalog.Provider, catalog.InvestmentFocus, catalog.AssetClass, catalog.Strategy = "", "", "", ""
	catalog.DataStatus, catalog.TERBPS = portfolio.InstrumentStatusCatalog, 10
	catalog.RefreshedAt = ""
	if err := s.SaveInstrument(ctx, &catalog); err != nil {
		t.Fatal(err)
	}
	instruments, err = s.ListInstruments(ctx)
	if err != nil || !instruments[0].Starred || instruments[0].DataStatus != portfolio.InstrumentStatusEnriched || instruments[0].Provider != "Provider" || instruments[0].InvestmentFocus != "Equity, World" || instruments[0].TERBPS != 12 || instruments[0].RefreshedAt != "2026-08-21T12:00:00Z" {
		t.Fatalf("catalog refresh downgraded enriched data: err=%v instruments=%+v", err, instruments)
	}
	holding := portfolio.Holding{AccountID: account.ID, InstrumentID: instrument.ID, InvestedMinor: 1_000_000, ValueMinor: 1_100_000, TaxBPS: 2600}
	if err := s.SaveHolding(ctx, &holding); err != nil {
		t.Fatal(err)
	}
	gold := portfolio.Instrument{ISIN: "IE00B579F325", Name: "Physical Gold ETC", InstrumentType: portfolio.InstrumentTypeETC, Distribution: portfolio.DistributionAccumulating, Replication: portfolio.ReplicationPhysicalFull, FundCurrency: "EUR"}
	if err := s.SaveInstrument(ctx, &gold); err != nil {
		t.Fatal(err)
	}
	if err := s.SaveHolding(ctx, &portfolio.Holding{AccountID: account.ID, InstrumentID: gold.ID, ValueMinor: 900_000, TaxBPS: 2600}); err != nil {
		t.Fatal(err)
	}
	holdings, err := s.ListHoldings(ctx, "testuser")
	if err != nil || len(holdings) != 2 || holdings[0].InstrumentID != instrument.ID || holdings[0].InstrumentType != portfolio.InstrumentTypeETF || holdings[0].AssetClass != "equity" || holdings[0].ActualBPS != 5500 || holdings[1].ActualBPS != 4500 {
		t.Fatalf("unexpected holdings: err=%v holdings=%+v", err, holdings)
	}
	if err := s.SaveSnapshot(ctx, "2026-08-21", "testuser", 0); err != nil {
		t.Fatal(err)
	}
	snapshots, err := s.ListSnapshots(ctx, "testuser")
	if err != nil {
		t.Fatal(err)
	}
	if len(snapshots) != 1 || snapshots[0].CashMinor != 7_000_000 || snapshots[0].InvestedMinor != 1_000_000 || snapshots[0].PortfolioMinor != 2_000_000 || snapshots[0].TotalMinor != 9_000_000 {
		t.Fatalf("unexpected snapshots: %+v", snapshots)
	}
	corrected := snapshots[0]
	corrected.ObservedOn, corrected.CashMinor, corrected.InvestedMinor, corrected.PortfolioMinor = "2026-08-22", 6_900_000, 1_100_000, 2_100_000
	if err := s.UpdateSnapshot(ctx, &corrected, "testuser"); err != nil {
		t.Fatal(err)
	}
	snapshots, err = s.ListSnapshots(ctx, "testuser")
	if err != nil || len(snapshots) != 1 || snapshots[0].ObservedOn != "2026-08-22" || snapshots[0].CashMinor != 6_900_000 || snapshots[0].InvestedMinor != 1_100_000 || snapshots[0].PortfolioMinor != 2_100_000 || snapshots[0].TotalMinor != 9_000_000 {
		t.Fatalf("unexpected corrected snapshot: err=%v snapshots=%+v", err, snapshots)
	}
	if err := s.DeleteSnapshot(ctx, corrected.ID, "testuser", false); err != nil {
		t.Fatal(err)
	}
	if snapshots, err = s.ListSnapshots(ctx, "testuser"); err != nil || len(snapshots) != 0 {
		t.Fatalf("snapshot was not deleted: err=%v snapshots=%+v", err, snapshots)
	}
}

func TestMigratesLegacyDatabase(t *testing.T) {
	path := filepath.Join(t.TempDir(), "squirrel.db")
	db, err := sql.Open("sqlite", path)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(`PRAGMA user_version=9`); err != nil {
		t.Fatal(err)
	}
	db.Close()
	s, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	var version int64
	var errVersion error
	if version, errVersion = goose.GetDBVersion(s.db); errVersion != nil || version != 17 {
		t.Fatalf("migration version=%d err=%v", version, errVersion)
	}
}

func TestPACAllocationPercentageConstraint(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	ctx := context.Background()

	acc := portfolio.Account{Name: "Trade Republic", Currency: "EUR", PACAmountMinor: 30000}
	if err := s.SaveAccount(ctx, &acc, "testuser"); err != nil {
		t.Fatal(err)
	}

	inst1 := portfolio.Instrument{ISIN: "US0378331005", Name: "MSCI World", FundCurrency: "EUR", Distribution: "accumulating", Replication: "physical_full"}
	if err := s.SaveInstrument(ctx, &inst1); err != nil {
		t.Fatal(err)
	}
	inst2 := portfolio.Instrument{ISIN: "DE0005933931", Name: "MSCI EM", FundCurrency: "EUR", Distribution: "accumulating", Replication: "physical_full"}
	if err := s.SaveInstrument(ctx, &inst2); err != nil {
		t.Fatal(err)
	}

	// Save 60% PAC share on World
	h1 := portfolio.Holding{AccountID: acc.ID, InstrumentID: inst1.ID, IsPAC: true, PACBPS: 6000}
	if err := s.SaveHolding(ctx, &h1); err != nil {
		t.Fatalf("expected 60%% PAC to succeed, got: %v", err)
	}

	// Try saving 50% PAC share on EM (Total would be 110% > 100%)
	h2 := portfolio.Holding{AccountID: acc.ID, InstrumentID: inst2.ID, IsPAC: true, PACBPS: 5000}
	if err := s.SaveHolding(ctx, &h2); err == nil {
		t.Fatal("expected error when total PAC allocation exceeds 100%, but got nil")
	}

	// Save 40% PAC share on EM (Total is exactly 100%)
	h2.PACBPS = 4000
	if err := s.SaveHolding(ctx, &h2); err != nil {
		t.Fatalf("expected 40%% PAC (total 100%%) to succeed, got: %v", err)
	}
}

func TestZeroValuePACHolding(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	ctx := context.Background()

	acc := portfolio.Account{Name: "Fineco", Currency: "EUR", PACAmountMinor: 50000}
	if err := s.SaveAccount(ctx, &acc, "testuser"); err != nil {
		t.Fatal(err)
	}

	inst := portfolio.Instrument{ISIN: "IE00B4L5Y983", Name: "World ETF", FundCurrency: "EUR", Distribution: "accumulating", Replication: "physical_full"}
	if err := s.SaveInstrument(ctx, &inst); err != nil {
		t.Fatal(err)
	}

	// Save €0 holding with 5% (500 bps) PAC
	h := portfolio.Holding{
		AccountID:     acc.ID,
		InstrumentID:  inst.ID,
		ValueMinor:    0,
		InvestedMinor: 0,
		IsPAC:         true,
		PACBPS:        500,
		PACFrequency:  "monthly",
	}
	if err := s.SaveHolding(ctx, &h); err != nil {
		t.Fatalf("SaveHolding failed for €0 PAC holding: %v", err)
	}

	holdings, err := s.ListHoldings(ctx, "testuser")
	if err != nil {
		t.Fatalf("ListHoldings failed: %v", err)
	}
	if len(holdings) != 1 {
		t.Fatalf("expected 1 holding, got %d", len(holdings))
	}
	if holdings[0].ValueMinor != 0 || !holdings[0].IsPAC || holdings[0].PACBPS != 500 {
		t.Fatalf("unexpected zero-value holding state: %+v", holdings[0])
	}
}

func TestUserDataIsolationAndPreferredAccounts(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	ctx := context.Background()

	legacy := portfolio.Account{Name: "Legacy", Currency: "EUR"}
	userA := portfolio.Account{Name: "A", Currency: "EUR"}
	userB := portfolio.Account{Name: "B", Currency: "EUR"}
	for _, item := range []struct {
		account *portfolio.Account
		userID  string
	}{{&legacy, ""}, {&userA, "userA"}, {&userB, "userB"}} {
		if err := s.SaveAccount(ctx, item.account, item.userID); err != nil {
			t.Fatal(err)
		}
	}

	for _, item := range []struct {
		userID string
		name   string
	}{{"", "Legacy"}, {"userA", "A"}, {"userB", "B"}} {
		accounts, err := s.ListAccounts(ctx, item.userID)
		if err != nil || len(accounts) != 1 || accounts[0].Name != item.name || !accounts[0].Preferred {
			t.Fatalf("user %q crossed tenant boundary: err=%v accounts=%+v", item.userID, err, accounts)
		}
	}

	legacy.Name = "Taken over"
	if err := s.SaveAccount(ctx, &legacy, "userA"); err == nil {
		t.Fatal("authenticated user updated unclaimed account")
	}
	if _, err := s.db.ExecContext(ctx, `INSERT INTO user_profiles (user_id, theme) VALUES ('', 'dark'); INSERT INTO btp_starred (user_id, isin, created_at) VALUES ('', 'IT0000000001', 'now')`); err != nil {
		t.Fatal(err)
	}
	if err := s.ClaimAdminData(ctx, "userA"); err != nil {
		t.Fatal(err)
	}
	claimed, err := s.ListAccounts(ctx, "userA")
	if err != nil || len(claimed) != 2 {
		t.Fatalf("admin claim failed: err=%v accounts=%+v", err, claimed)
	}
	profile, err := s.GetProfile(ctx, "userA")
	if err != nil || profile.Theme != "dark" {
		t.Fatalf("profile was not claimed: err=%v profile=%+v", err, profile)
	}
	var starred int
	if err := s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM btp_starred WHERE user_id='userA'`).Scan(&starred); err != nil || starred != 1 {
		t.Fatalf("BTP stars were not claimed: err=%v count=%d", err, starred)
	}
}

func TestProfileValidation(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	ctx := context.Background()
	if err := s.SaveProfile(ctx, "user", UserProfile{PreferredCurrency: "EURO", ReserveMonths: 6}); err == nil {
		t.Fatal("invalid currency accepted")
	}
	if err := s.SaveProfile(ctx, "user", UserProfile{ReserveMonths: 6, DraftPortfoliosJSON: "not json"}); err == nil {
		t.Fatal("invalid profile JSON accepted")
	}
}

func TestSnapshotUpdateDoesNotRevealOtherUsersEntries(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	ctx := context.Background()
	account := portfolio.Account{Name: "Private", Currency: "EUR", BalanceMinor: 100}
	if err := s.SaveAccount(ctx, &account, "userB"); err != nil {
		t.Fatal(err)
	}
	if err := s.SaveSnapshot(ctx, "2026-08-26", "userB", 0); err != nil {
		t.Fatal(err)
	}
	var snapshotID int64
	if err := s.db.QueryRowContext(ctx, `SELECT id FROM snapshots WHERE user_id='userB'`).Scan(&snapshotID); err != nil {
		t.Fatal(err)
	}
	foreignErr := s.UpdateSnapshot(ctx, &portfolio.Snapshot{ID: snapshotID, ObservedOn: "2026-08-27", Currency: "EUR"}, "userA")
	missingErr := s.UpdateSnapshot(ctx, &portfolio.Snapshot{ID: snapshotID + 1000, ObservedOn: "2026-08-27", Currency: "EUR"}, "userA")
	if foreignErr == nil || missingErr == nil || foreignErr.Error() != missingErr.Error() {
		t.Fatalf("snapshot ownership leaked through errors: foreign=%v missing=%v", foreignErr, missingErr)
	}
}

func TestMarketContextStore(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	ctx := context.Background()

	mc := ecb.MarketContext{
		Metrics: []ecb.Metric{
			{Code: "HICP_IT", Label: "Italy inflation", Category: "inflation", Value: 2.9, Unit: "%", ObservedOn: "2026-07", SourceURL: "https://example.com"},
		},
		Observations: []ecb.Observation{
			{Code: "HICP_IT", ObservedOn: "2026-06", Value: 2.8},
			{Code: "HICP_IT", ObservedOn: "2026-07", Value: 2.9},
		},
	}

	if err := s.SaveMarketContext(ctx, mc); err != nil {
		t.Fatalf("SaveMarketContext failed: %v", err)
	}

	metrics, err := s.ListMarketMetrics(ctx)
	if err != nil || len(metrics) != 1 || metrics[0].Code != "HICP_IT" || metrics[0].Value != 2.9 {
		t.Fatalf("unexpected metrics: err=%v metrics=%+v", err, metrics)
	}

	observations, err := s.ListMarketObservations(ctx)
	if err != nil || len(observations) != 2 || observations[0].ObservedOn != "2026-06" || observations[1].ObservedOn != "2026-07" {
		t.Fatalf("unexpected observations: err=%v obs=%+v", err, observations)
	}

	// Unreliable legacy indicators must stay on disk but out of the dashboard.
	for _, code := range []string{"INFL_EXP_EUR_5Y5Y", "REAL_RATE_EUR_10Y", "VOLATILITY_VSTOXX", "RECESSION_SCORE"} {
		mc.Metrics = append(mc.Metrics, ecb.Metric{Code: code, Value: 66})
		mc.Observations = append(mc.Observations, ecb.Observation{Code: code, Value: 66})
	}
	// Test upsert update
	mc.Metrics[0].Value = 3.0
	mc.Observations[1].Value = 3.0
	if err := s.SaveMarketContext(ctx, mc); err != nil {
		t.Fatalf("SaveMarketContext update failed: %v", err)
	}

	metrics, err = s.ListMarketMetrics(ctx)
	if err != nil || len(metrics) != 1 || metrics[0].Value != 3.0 {
		t.Fatalf("updated metrics failed: %+v", metrics)
	}
	observations, err = s.ListMarketObservations(ctx)
	if err != nil || len(observations) != 2 {
		t.Fatalf("unexpected observations %v %v", observations, err)
	}
	var stored int
	if err := s.db.QueryRow("SELECT COUNT(*) FROM market_metrics").Scan(&stored); err != nil || stored != 5 {
		t.Fatalf("expected all five cached series, got %d: %v", stored, err)
	}
}

func TestUserProfileUserDescription(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	ctx := context.Background()

	p := UserProfile{
		PreferredCurrency: "EUR",
		UserDescription:   "35yo male, growth objective, high risk tolerance",
	}

	if err := s.SaveProfile(ctx, "user1", p); err != nil {
		t.Fatalf("SaveProfile failed: %v", err)
	}

	got, err := s.GetProfile(ctx, "user1")
	if err != nil {
		t.Fatalf("GetProfile failed: %v", err)
	}
	if got.UserDescription != p.UserDescription {
		t.Fatalf("expected UserDescription=%q, got %q", p.UserDescription, got.UserDescription)
	}
}

func TestChatSessionPersistence(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	ctx := context.Background()

	sess := &ChatSessionRecord{
		ID:     "chat-123",
		UserID: "user1",
		Title:  "MSCI World ETF Strategy",
		Messages: []ChatMessageRecord{
			{ID: "m1", Role: "user", Content: "What is the best TER?", Timestamp: "12:00"},
			{ID: "m2", Role: "assistant", Content: "Look for TER under 0.15%", Timestamp: "12:01"},
		},
	}

	if err := s.SaveChatSession(ctx, sess); err != nil {
		t.Fatalf("SaveChatSession failed: %v", err)
	}

	sessions, err := s.ListChatSessions(ctx, "user1")
	if err != nil || len(sessions) != 1 {
		t.Fatalf("ListChatSessions failed: err=%v sessions=%+v", err, sessions)
	}
	if sessions[0].Title != "MSCI World ETF Strategy" || sessions[0].MessageCount != 2 {
		t.Fatalf("unexpected session list data: %+v", sessions[0])
	}

	got, err := s.GetChatSession(ctx, "chat-123", "user1")
	if err != nil || got == nil || len(got.Messages) != 2 {
		t.Fatalf("GetChatSession failed: err=%v got=%+v", err, got)
	}
	if got.Messages[0].Content != "What is the best TER?" {
		t.Fatalf("unexpected message content: %s", got.Messages[0].Content)
	}
	if err := s.SaveChatSession(ctx, &ChatSessionRecord{ID: "chat-123", UserID: "user2", Title: "stolen"}); !errors.Is(err, ErrChatSessionOwnerMismatch) {
		t.Fatalf("cross-user overwrite returned %v", err)
	}
	got, err = s.GetChatSession(ctx, "chat-123", "user1")
	if err != nil || got == nil || got.Title != "MSCI World ETF Strategy" || len(got.Messages) != 2 {
		t.Fatalf("cross-user overwrite changed the session: err=%v got=%+v", err, got)
	}

	if err := s.DeleteChatSession(ctx, "chat-123", "user1"); err != nil {
		t.Fatalf("DeleteChatSession failed: %v", err)
	}

	sessions, err = s.ListChatSessions(ctx, "user1")
	if err != nil || len(sessions) != 0 {
		t.Fatalf("expected empty sessions after delete, got %d", len(sessions))
	}
}

func TestUpdateSituationRollsBackWhenSnapshotFails(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	ctx := context.Background()
	account := portfolio.Account{Name: "Cash", Currency: "EUR", BalanceMinor: 10_000}
	if err := s.SaveAccount(ctx, &account, "user1"); err != nil {
		t.Fatal(err)
	}
	if _, err := s.DB().Exec(`CREATE TRIGGER reject_test_snapshot BEFORE INSERT ON snapshots BEGIN SELECT RAISE(ABORT, 'snapshot rejected'); END`); err != nil {
		t.Fatal(err)
	}
	if _, err := s.UpdateSituation(ctx, "user1", SituationUpdate{Cash: map[int64]CashUpdate{account.ID: {BalanceMinor: 20_000}}, SaveSnapshot: true, ObservedOn: "2026-09-04"}); err == nil {
		t.Fatal("snapshot failure should fail the update")
	}
	accounts, err := s.ListAccounts(ctx, "user1")
	if err != nil || len(accounts) != 1 || accounts[0].BalanceMinor != 10_000 {
		t.Fatalf("snapshot failure did not roll back account changes: err=%v accounts=%+v", err, accounts)
	}
}

func TestReclassifyInstruments(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	ctx := context.Background()

	inst := portfolio.Instrument{
		ISIN:            "IE000RJECXS5",
		Name:            "Avantis Global Equity UCITS ETF USD Acc",
		Provider:        "American Century",
		Strategy:        "broad",
		AssetClass:      "equity",
		Distribution:    portfolio.DistributionAccumulating,
		Replication:     portfolio.ReplicationPhysicalFull,
		FundCurrency:    "USD",
		TERBPS:          22,
		FundSizeMillion: 500,
	}
	if err := s.SaveInstrument(ctx, &inst); err != nil {
		t.Fatal(err)
	}

	// Manually force old classification values to simulate pre-existing database rows
	_, err = s.DB().ExecContext(ctx, `UPDATE instruments SET provider = 'American Century', strategy = 'broad' WHERE isin = ?`, inst.ISIN)
	if err != nil {
		t.Fatal(err)
	}

	updated, total, err := s.ReclassifyInstruments(ctx)
	if err != nil {
		t.Fatalf("ReclassifyInstruments failed: %v", err)
	}
	if total != 1 || updated != 1 {
		t.Fatalf("expected 1 updated, 1 total; got %d updated, %d total", updated, total)
	}

	got, err := s.GetInstrumentByISIN(ctx, inst.ISIN)
	if err != nil {
		t.Fatal(err)
	}
	if got.Provider != "Avantis" {
		t.Fatalf("expected provider 'Avantis', got %q", got.Provider)
	}
	if got.Strategy != "active" {
		t.Fatalf("expected strategy 'active', got %q", got.Strategy)
	}
}

func TestGetInstrumentByIDAndISIN(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	ctx := context.Background()

	inst := portfolio.Instrument{
		ISIN:            "IE00B4L5Y983",
		Name:            "iShares Core MSCI World UCITS ETF",
		Ticker:          "SWDA",
		Provider:        "iShares",
		Distribution:    portfolio.DistributionAccumulating,
		Replication:     portfolio.ReplicationPhysicalFull,
		FundCurrency:    "USD",
		TERBPS:          20,
		FundSizeMillion: 75000,
	}
	if err := s.SaveInstrument(ctx, &inst); err != nil {
		t.Fatal(err)
	}
	if inst.ID == 0 {
		t.Fatalf("expected non-zero ID after SaveInstrument, got 0")
	}

	// 1. By ID
	byID, err := s.GetInstrumentByID(ctx, inst.ID)
	if err != nil {
		t.Fatalf("GetInstrumentByID failed: %v", err)
	}
	if byID.ISIN != inst.ISIN || byID.Name != inst.Name {
		t.Fatalf("unexpected instrument returned: %+v", byID)
	}

	// 2. By ISIN (case-insensitive and trimmed)
	byISIN, err := s.GetInstrumentByISIN(ctx, "  ie00b4l5y983  ")
	if err != nil {
		t.Fatalf("GetInstrumentByISIN failed: %v", err)
	}
	if byISIN.ID != inst.ID || byISIN.Name != inst.Name {
		t.Fatalf("unexpected instrument returned: %+v", byISIN)
	}

	// 3. Not found cases
	if _, err := s.GetInstrumentByID(ctx, 999999); !errors.Is(err, ErrNotFound) {
		t.Fatalf("expected ErrNotFound for missing ID, got %v", err)
	}
	if _, err := s.GetInstrumentByISIN(ctx, "UNKNOWNISIN"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("expected ErrNotFound for missing ISIN, got %v", err)
	}
}

func TestAmountChecksAreIndependentAndAtomic(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	ctx := t.Context()
	const owner = "owner"
	const old = "2021-01-01T00:00:00Z"
	backup := []byte(`{"version":1,"app":"squirrel","accounts":[{"name":"Cash","account_type":"bank","currency":"EUR","balance_minor":5,
		"balance_confirmed_at":"2021-01-01T00:00:00Z","holdings":[{"instrument_isin":"IE00B4L5Y983","pac_frequency":"monthly",
		"value_minor":1000,"invested_minor":600,"invested_confirmed_at":"2021-01-01T00:00:00Z"}]}],"snapshots":[]}`)
	if err := s.RestoreBackup(ctx, owner, backup, true, false); err != nil {
		t.Fatal(err)
	}
	read := func() (portfolio.Account, portfolio.Holding) {
		t.Helper()
		accounts, err := s.ListAccounts(ctx, owner)
		if err != nil || len(accounts) != 1 {
			t.Fatalf("read accounts: %v", err)
		}
		holdings, err := s.ListHoldings(ctx, owner)
		if err != nil || len(holdings) != 1 {
			t.Fatalf("read holdings: %v", err)
		}
		return accounts[0], holdings[0]
	}
	a, h := read()
	a.Notes = "Note"
	if err := s.SaveAccount(ctx, &a, owner); err != nil {
		t.Fatal(err)
	}
	if err := s.UpdatePacBudget(ctx, owner, a.ID, 300); err != nil {
		t.Fatal(err)
	}
	h.PACBPS = 5000
	if err := s.SaveHolding(ctx, &h); err != nil {
		t.Fatal(err)
	}
	if err := s.SaveSnapshot(ctx, "2024-01-01", owner, 0); err != nil {
		t.Fatal(err)
	}
	a, h = read()
	if a.BalanceConfirmedAt != old || h.ValueConfirmedAt != "" || h.InvestedConfirmedAt != old {
		t.Fatal("metadata or a dated snapshot confirmed an amount")
	}
	for _, invalid := range []PositionUpdate{
		{ValueMinor: 999, ConfirmValue: true},
		{ValueMinor: 1000, ConfirmInvested: true},
		{ValueMinor: 1000, InvestedMinor: &h.ValueMinor, ConfirmInvested: true},
	} {
		if _, err := s.UpdateSituation(ctx, owner, SituationUpdate{Positions: map[int64]PositionUpdate{h.ID: invalid}}); err == nil {
			t.Fatal("accepted a missing or stale statement check")
		}
	}
	onlyValue := SituationUpdate{Positions: map[int64]PositionUpdate{h.ID: {ValueMinor: 1000, ConfirmValue: true}}}
	if _, err := s.UpdateSituation(ctx, owner, onlyValue); err != nil {
		t.Fatal(err)
	}
	if _, checked := read(); checked.ValueConfirmedAt == "" || checked.InvestedConfirmedAt != old || checked.UpdatedAt != h.UpdatedAt {
		t.Fatal("value-only statement confirmation also modified the basis or edit timestamp")
	}
	h.ValueMinor = 0
	if err := s.SaveHolding(ctx, &h); err != nil {
		t.Fatal(err)
	}
	if h.ValueConfirmedAt == "" || h.InvestedConfirmedAt != old {
		t.Fatal("zero price update must only check the value")
	}
	cash := map[int64]CashUpdate{a.ID: {BalanceMinor: 5, ConfirmUnchanged: true}}
	positions := map[int64]PositionUpdate{h.ID: {ValueMinor: 1000, InvestedMinor: &h.InvestedMinor, ConfirmUnchanged: true}}
	if _, err := s.UpdateSituation(ctx, owner, SituationUpdate{Cash: cash, Positions: positions}); err == nil {
		t.Fatal("stale confirmation overwrote a newer edit")
	}
	if _, err := s.UpdateSituation(ctx, "other", SituationUpdate{Positions: positions}); err == nil {
		t.Fatal("accepted another user's position")
	}
	a, h = read()
	if a.BalanceConfirmedAt != old || h.ValueMinor != 0 || h.InvestedConfirmedAt != old {
		t.Fatal("failed confirmation did not roll back")
	}
	positions[h.ID] = PositionUpdate{ValueMinor: 700}
	if _, err := s.UpdateSituation(ctx, owner, SituationUpdate{Positions: positions, SaveSnapshot: true, ObservedOn: "2023-01-01"}); err != nil {
		t.Fatal(err)
	}
	a, h = read()
	if h.InvestedConfirmedAt != old || h.InvestedMinor != 600 || h.ValueMinor != 700 || h.ValueConfirmedAt != h.UpdatedAt {
		t.Fatal("a dated value update must preserve the basis and use server time")
	}
	positions[h.ID] = PositionUpdate{ValueMinor: 700, InvestedMinor: &h.InvestedMinor, ConfirmUnchanged: true}
	if _, err := s.UpdateSituation(ctx, owner, SituationUpdate{Cash: cash, Positions: positions}); err != nil {
		t.Fatal(err)
	}
	afterA, afterH := read()
	if afterA.BalanceConfirmedAt == old || afterA.BalanceConfirmedAt == "" || afterH.InvestedConfirmedAt != afterA.BalanceConfirmedAt ||
		afterH.ValueConfirmedAt != afterA.BalanceConfirmedAt || afterA.UpdatedAt != a.UpdatedAt || afterH.UpdatedAt != h.UpdatedAt {
		t.Fatal("confirmation must check amounts independently of edit timestamps")
	}
}

func TestDailyHistoryFollowsSeparateReviews(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	ctx := t.Context()
	seed := []byte(`{"version":1,"app":"squirrel","accounts":[{"name":"Cash","account_type":"bank","currency":"EUR","balance_minor":5,
		"holdings":[{"instrument_isin":"IE00B4L5Y983","pac_frequency":"monthly","value_minor":1000,"invested_minor":600}]}],"snapshots":[]}`)
	for _, user := range []string{"owner", "other"} {
		if err := s.RestoreBackup(ctx, user, seed, true, false); err != nil {
			t.Fatal(err)
		}
	}
	if err := s.SaveSnapshot(ctx, "2020-01-01", "owner", 0); err != nil {
		t.Fatal(err)
	}
	a, _ := s.ListAccounts(ctx, "owner")
	h, _ := s.ListHoldings(ctx, "owner")
	offset := int32(330)
	cash := SituationUpdate{DailyUTCOffsetMinutes: &offset, Cash: map[int64]CashUpdate{a[0].ID: {BalanceMinor: 700}}}
	if _, err := s.UpdateSituation(ctx, "other", cash); err == nil {
		t.Fatal("cross-user update")
	}
	invalid := cash
	invalid.ObservedOn = "2020-01-01"
	if _, err := s.UpdateSituation(ctx, "owner", invalid); err == nil {
		t.Fatal("daily update accepted a historical date")
	}
	history := func() portfolio.Snapshot {
		t.Helper()
		rows, err := s.ListSnapshots(ctx, "owner")
		if err != nil || len(rows) != 2 || rows[0].TotalMinor != 1005 || rows[1].ObservedOn != time.Now().UTC().Add(330*time.Minute).Format(time.DateOnly) {
			t.Fatalf("unexpected daily history %+v %v", rows, err)
		}
		return rows[1]
	}
	if saved, err := s.UpdateSituation(ctx, "owner", cash); err != nil || !saved {
		t.Fatal(saved, err)
	}
	first := history()
	if first.TotalMinor != 1700 {
		t.Fatal(first)
	}
	positions := SituationUpdate{DailyUTCOffsetMinutes: &offset, Positions: map[int64]PositionUpdate{h[0].ID: {ValueMinor: 1100}}}
	if saved, err := s.UpdateSituation(ctx, "owner", positions); err != nil || !saved {
		t.Fatal(saved, err)
	}
	second := history()
	if second.ID != first.ID || second.TotalMinor != 1800 || second.InvestedMinor != 600 {
		t.Fatal(second)
	}
	if _, err := s.db.Exec("CREATE TEMP TRIGGER fail_day BEFORE INSERT ON snapshot_entries BEGIN SELECT RAISE(ABORT,'write failure'); END"); err != nil {
		t.Fatal(err)
	}
	cash.Cash[a[0].ID] = CashUpdate{BalanceMinor: 0}
	if _, err := s.UpdateSituation(ctx, "owner", cash); err == nil {
		t.Fatal("failed history insert accepted")
	}
	check, _ := s.ListAccounts(ctx, "owner")
	if check[0].BalanceMinor != 700 || history().TotalMinor != 1800 {
		t.Fatal("failed history did not roll back")
	}
	if _, err := s.db.Exec("DROP TRIGGER fail_day"); err != nil {
		t.Fatal(err)
	}
	second.CashMinor = 501
	if err := s.UpdateSnapshot(ctx, &second, "owner"); err != nil {
		t.Fatal(err)
	}
	if saved, err := s.UpdateSituation(ctx, "owner", cash); err != nil || saved {
		t.Fatal(saved, err)
	}
	after, _ := s.ListAccounts(ctx, "owner")
	if history().CashMinor != 501 || after[0].BalanceMinor != 0 {
		t.Fatal("manual history or current cash lost")
	}
}
