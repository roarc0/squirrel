package store

import (
	"context"
	"testing"

	"github.com/roarc0/squirrel/backend/internal/portfolio"
)

func TestIncompleteRestoreKeepsData(t *testing.T) {
	ctx := context.Background()
	s, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	for _, user := range []string{"a", "b"} {
		if err := s.SaveAccount(ctx, &portfolio.Account{Name: "Original", Currency: "EUR", BalanceMinor: 100}, user); err != nil {
			t.Fatal(err)
		}
	}
	for _, raw := range []string{
		`{"version":2}`,
		`{"version":2,"app":"squirrel","accounts":[]}`,
		`{"version":2,"app":"squirrel","accounts":null,"snapshots":null}`,
		`{"version":2,"app":"squirrel","exported_at":"2026-03-01T00:00:00Z","accounts":[{"name":"X","currency":"EUR","account_type":"bank"}],"snapshots":[]}`,
		`{"version":1,"app":"squirrel","accounts":[{"name":"X","currency":"EUR","account_type":"bank","holdings":[{"instrument_isin":"IE00B4L5Y983","is_pac":true,"pac_bps":7100},{"instrument_isin":"IE00B579F325","is_pac":true,"pac_bps":4100}]}],"snapshots":[]}`,
	} {
		if err := s.RestoreBackup(ctx, "a", []byte(raw), true, false); err == nil {
			t.Errorf("accepted %s", raw)
		}
		for _, user := range []string{"a", "b"} {
			accounts, err := s.ListAccounts(ctx, user)
			if err != nil || len(accounts) != 1 || accounts[0].Name != "Original" {
				t.Fatalf("restore affected %s: %v", user, err)
			}
		}
	}
}

func TestSnapshotRequiresExplicitReplacement(t *testing.T) {
	ctx := context.Background()
	s, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	for _, currency := range []string{"EUR", "USD"} {
		if err := s.SaveAccount(ctx, &portfolio.Account{Name: "Original", Currency: currency, BalanceMinor: 100}, "a"); err != nil {
			t.Fatal(err)
		}
	}
	const day = "2026-03-01"
	if err := s.SaveSnapshot(ctx, day, "a", 0); err != nil {
		t.Fatal(err)
	}
	if err := s.SaveSnapshot(ctx, day, "a", 0); err == nil {
		t.Error("silent replacement")
	}
	rows, err := s.ListSnapshots(ctx, "a")
	if err != nil || len(rows) != 2 {
		t.Fatal(err)
	}
	rows[0].ObservedOn = "2026-03-02"
	if err := s.UpdateSnapshot(ctx, &rows[0], "a"); err != nil {
		t.Fatal(err)
	}
	var count int
	if err := s.db.QueryRow("SELECT count(*) FROM snapshot_entries WHERE account_name='Original'").Scan(&count); err != nil || count != 2 {
		t.Errorf("date edit lost entries: %d %v", count, err)
	}
	if err := s.DeleteSnapshot(ctx, rows[0].ID, "a", false); err == nil {
		t.Error("deleted both currencies without confirmation")
	}
}

func TestClaimConflictPreservesLocalData(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	ctx := t.Context()
	for _, id := range []string{"", "admin"} {
		if err := s.SaveProfile(ctx, id, UserProfile{Theme: "profile-" + id}); err != nil {
			t.Fatal(err)
		}
	}
	if err := s.SaveAccount(ctx, &portfolio.Account{Name: "Local", Currency: "EUR"}, ""); err != nil {
		t.Fatal(err)
	}
	if err := s.ClaimAdminData(ctx, "admin"); err == nil {
		t.Fatal("conflicting profiles were merged")
	}
	if rows, err := s.ListAccounts(ctx, ""); err != nil || len(rows) != 1 {
		t.Fatal("account transfer not rolled back")
	}
	for _, id := range []string{"", "admin"} {
		if p, err := s.GetProfile(ctx, id); err != nil || p.Theme != "profile-"+id {
			t.Fatal("profile changed")
		}
	}
}

func TestRestoreRateDependencyAndEmptyConfirmation(t *testing.T) {
	ctx := t.Context()
	source, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer source.Close()
	dest, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer dest.Close()
	empty, _, err := source.ExportBackup(ctx, "")
	if err != nil {
		t.Fatal(err)
	}
	rate := portfolio.ReferenceRate{Code: "ECB", Label: "Example", RateBPS: 150, ObservedOn: "2026-03-01"}
	if err := source.SaveReferenceRate(ctx, rate); err != nil {
		t.Fatal(err)
	}
	if err := source.SaveAccount(ctx, &portfolio.Account{Name: "Savings", Currency: "EUR", BalanceMinor: 100, Tiers: []portfolio.InterestTier{{ReferenceCode: "ECB"}}}, ""); err != nil {
		t.Fatal(err)
	}
	data, _, err := source.ExportBackup(ctx, "")
	if err != nil {
		t.Fatal(err)
	}
	if err := dest.RestoreBackup(ctx, "", data, true, false); err == nil {
		t.Fatal("missing rate accepted")
	}
	if err := dest.SaveReferenceRate(ctx, rate); err != nil {
		t.Fatal(err)
	}
	if err := dest.RestoreBackup(ctx, "", data, true, false); err != nil {
		t.Fatal(err)
	}
	if err := dest.RestoreBackup(ctx, "", empty, true, false); err == nil {
		t.Fatal("unconfirmed empty replacement")
	}
	rows, err := dest.ListAccounts(ctx, "")
	if err != nil || len(rows) != 1 || len(rows[0].Tiers) != 1 || rows[0].Tiers[0].ReferenceCode != "ECB" {
		t.Fatal("linked rate lost")
	}
	if err := dest.RestoreBackup(ctx, "", empty, true, true); err != nil {
		t.Fatal(err)
	}
}
