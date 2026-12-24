package btp

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"connectrpc.com/connect"
	"github.com/roarc0/squirrel/backend/internal/auth"
	"github.com/roarc0/squirrel/backend/internal/store"
	portv1 "github.com/roarc0/squirrel/proto/gen/go/v1"
)

func listing(id int, name, price, coupon string) string {
	return fmt.Sprintf(`<tr><td><a class="u-hidden">IT%010d</a></td><td>%s</td><td>%s</td><td>%s</td><td>01/01/2050</td></tr>`, id, name, price, coupon)
}

func catalog(t *testing.T, second, quotes string) *Scraper {
	t.Helper()
	var first strings.Builder
	for i := 1; i <= 20; i++ {
		first.WriteString(listing(i, "Btp Strip", "", ""))
	}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Query().Get("page") {
		case "1":
			fmt.Fprintf(w, `<table class="m-table">%s</table><ul class="m-pagination"><li><a class="active">1</a></li><li><a title="Successiva">2</a></li></ul>`, first.String())
		case "2":
			fmt.Fprintf(w, `<table class="m-table">%s</table><ul class="m-pagination"><li><a class="active">2</a></li></ul>`, second)
		default:
			fmt.Fprint(w, quotes)
		}
	}))
	t.Cleanup(server.Close)
	return NewScraper(server.URL)
}

const prices = `<p class="riga-dato"><time datetime="2026-01-02T18:00:00+01:00"></time></p>
<table class="lst"><caption>I 2 BTP</caption>
<tr data-v="2050-01-01|93.125|3|2"><td class="isin">IT0000000021</td><td>2%</td><td>93,13</td></tr>
<tr data-v="2050-01-01|100|3|2"><td class="isin">IT0000000022</td><td>2%</td><td>100,00</td></tr></table>`

func TestIncompleteCatalogMustFail(t *testing.T) {
	good := listing(21, "Btp Fx 2.5%", "93", "1,25") + listing(22, "Btp Italia", "100", "")
	for _, rows := range []string{"", good + listing(1, "Btp Strip", "91", ""), strings.Replace(good, "2.5%", "", 1), strings.Replace(good, "93", "NaN", 1)} {
		if _, err := catalog(t, rows, prices).ScrapeAll(t.Context(), ScoringConfig{}); err == nil {
			t.Error("accepted incomplete or conflicting listing")
		}
	}
	for _, bad := range []string{"", strings.Replace(prices, "I 2", "I 3", 1), strings.Replace(prices, "2050", "2051", 1), strings.Replace(prices, "93.125", "-", 1), strings.Replace(prices, "93,13", "95,13", 1), strings.Replace(prices, "0022", "0021", 1)} {
		if _, err := catalog(t, good, bad).ScrapeAll(t.Context(), ScoringConfig{}); err == nil {
			t.Error("accepted incomplete or conflicting snapshot")
		}
	}
}

func TestRefreshCatalog(t *testing.T) {
	db, err := store.Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	s := NewService(db.DB(), true, "owner")
	rows := listing(21, "Btp Fx 2.5%", "93", "1,25") + listing(22, "Btp Piu'", "100", "0,65") + listing(23, "Btp Strip", "72", "")
	s.scraper = catalog(t, rows, prices)
	owner := auth.WithUser(t.Context(), auth.User{GoogleID: "owner"})
	other := auth.WithUser(t.Context(), auth.User{GoogleID: "other"})
	refresh := func(ctx context.Context) error {
		_, err := s.RefreshBtps(ctx, connect.NewRequest(&portv1.RefreshBtpsRequest{}))
		return err
	}
	if err := refresh(other); connect.CodeOf(err) != connect.CodePermissionDenied {
		t.Fatal("non-admin refresh", err)
	}
	if err := refresh(owner); err != nil {
		t.Fatal(err)
	}
	if _, err := s.store.ToggleStar(owner, "owner", "IT0000000021", true); err != nil {
		t.Fatal(err)
	}
	list := func(ctx context.Context) map[string]*portv1.BtpBond {
		res, err := s.ListBtps(ctx, connect.NewRequest(&portv1.ListBtpsRequest{}))
		if err != nil {
			t.Fatal(err)
		}
		bonds := map[string]*portv1.BtpBond{}
		for _, b := range res.Msg.Btps {
			bonds[b.Isin] = b
		}
		if len(bonds) != 23 {
			t.Fatal("partial list")
		}
		return bonds
	}
	bonds := list(owner)
	fixed := bonds["IT0000000021"]
	if !fixed.IsStarred || fixed.Coupon != 2.5 || fixed.GetPeriodCoupon() != 1.25 || fixed.Price != 93.125 || fixed.SnapshotAt != "2026-01-02T17:00:00Z" || fixed.SnapshotAt == fixed.ScrapedAt || !fixed.AnalyticsAvailable {
		t.Fatal("wrong fixed coupon or snapshot")
	}
	if b := bonds["IT0000000022"]; b.BondType != "Più" || b.AnalyticsAvailable {
		t.Fatal("ranked step-up")
	}
	if b := bonds["IT0000000023"]; b.AnalyticsAvailable || b.YtmNet != 0 || b.SnapshotAt != "" || b.Price != 72 {
		t.Fatal("ranked undated price")
	}
	if list(other)[fixed.Isin].IsStarred {
		t.Fatal("favorites leaked")
	}
	s.scraper = catalog(t, rows, strings.NewReplacer("93.125", "98", "93,13", "98,00").Replace(prices))
	if err := refresh(owner); err != nil {
		t.Fatal(err)
	}
	updated := list(owner)[fixed.Isin]
	if !updated.IsStarred || updated.Price != 98 || updated.YtmNet >= fixed.YtmNet {
		t.Fatal("price change did not revalue bond")
	}
	s.scraper = catalog(t, rows, strings.Replace(prices, "2026", "2025", 1))
	if err := refresh(owner); err == nil {
		t.Fatal("accepted older snapshot")
	}
	bad := BTP{ISIN: "IT0000000001", SnapshotAt: fixed.SnapshotAt}
	if err := s.store.SaveBtpsCache(owner, []BTP{bad, bad}); err == nil {
		t.Fatal("expected second insert failure")
	}
	if list(owner)[fixed.Isin].Price != 98 {
		t.Fatal("lost good cache")
	}
}

func TestNoCurveNeutral(t *testing.T) {
	a := BTP{ISIN: "a", AnalyticsAvailable: true, IsTraded: true, BondType: BondTypeFixed, YTMNet: 3, DurationMod: 5, MaturityYears: 6, Price: 100}
	b := a
	b.ISIN = "b"
	b.YTMNet = 4
	bonds := ComputeAdvancedScores([]BTP{a, b}, ScoringConfig{})
	if bonds[0].Score-bonds[1].Score > 44.6 {
		t.Errorf("without a curve the yield was rewarded twice: %.1f point gap", bonds[0].Score-bonds[1].Score)
	}
}

func TestLiveCatalog(t *testing.T) {
	if os.Getenv("SQUIRREL_INTEGRATION") != "1" {
		t.Skip("opt in to live MOT and Rendimenti.it")
	}
	bonds, err := NewScraper("").ScrapeAll(context.Background(), ScoringConfig{TaxRate: 0.125})
	if err != nil {
		t.Fatal(err)
	}
	var dated, ranked, priced int
	kinds := map[BondType]int{}
	for _, b := range bonds {
		kinds[b.BondType]++
		switch b.BondType {
		case BondTypeOther:
			t.Errorf("unrecognized MOT issue %s", b.ISIN)
		case BondTypeInflation, BondTypeItalia, BondTypeFloating:
			if b.AnalyticsAvailable {
				t.Errorf("modeled uncertain payments for %s", b.ISIN)
			}
		default:
			if b.SnapshotAt != "" && b.MaturityYears > 0 && !b.AnalyticsAvailable {
				t.Errorf("check payment terms for %s", b.ISIN)
			}
		}
		if b.Price > 0 {
			priced++
		}
		if b.SnapshotAt != "" {
			dated++
		}
		if b.Score > 0 {
			ranked++
		}
	}
	t.Logf("%d listings, %d priced, %d dated, %d ranked, %v", len(bonds), priced, dated, ranked, kinds)
	if ranked == 0 || dated == 0 {
		t.Fatal("no comparable bonds")
	}
}
