package service

import (
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"slices"
	"strings"
	"time"

	"connectrpc.com/connect"

	"github.com/roarc0/squirrel/backend/internal/auth"
	"github.com/roarc0/squirrel/backend/internal/justetf"
	"github.com/roarc0/squirrel/backend/internal/portfolio"
	"github.com/roarc0/squirrel/backend/internal/store"
	portv1 "github.com/roarc0/squirrel/proto/gen/go/v1"
)

func (s *Server) ListInstruments(ctx context.Context, req *connect.Request[portv1.ListInstrumentsRequest]) (*connect.Response[portv1.ListInstrumentsResponse], error) {
	userID := auth.UserIDOrEmpty(ctx)
	instruments, err := s.store.ListInstrumentsForUser(ctx, userID)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	sortField := ""
	if req.Msg.Sort != nil {
		sortField = *req.Msg.Sort
	}

	if sortField == "" {
		slices.SortStableFunc(instruments, func(a, b portfolio.Instrument) int {
			if order := cmp.Compare(boolInt(b.Starred), boolInt(a.Starred)); order != 0 {
				return order
			}
			if order := cmp.Compare(strings.ToLower(a.Name), strings.ToLower(b.Name)); order != 0 {
				return order
			}
			return cmp.Compare(a.ISIN, b.ISIN)
		})
	} else {
		columns := map[string]func(portfolio.Instrument, portfolio.Instrument) int{
			"isin": func(a, b portfolio.Instrument) int { return cmp.Compare(a.ISIN, b.ISIN) },
			"name": func(a, b portfolio.Instrument) int {
				return cmp.Compare(strings.ToLower(a.Name), strings.ToLower(b.Name))
			},
			"ticker": func(a, b portfolio.Instrument) int {
				return cmp.Compare(strings.ToLower(a.Ticker), strings.ToLower(b.Ticker))
			},
			"type":            func(a, b portfolio.Instrument) int { return cmp.Compare(a.InstrumentType, b.InstrumentType) },
			"instrument_type": func(a, b portfolio.Instrument) int { return cmp.Compare(a.InstrumentType, b.InstrumentType) },
			"instrumentType":  func(a, b portfolio.Instrument) int { return cmp.Compare(a.InstrumentType, b.InstrumentType) },
			"issuer": func(a, b portfolio.Instrument) int {
				return cmp.Compare(strings.ToLower(a.Provider), strings.ToLower(b.Provider))
			},
			"provider": func(a, b portfolio.Instrument) int {
				return cmp.Compare(strings.ToLower(a.Provider), strings.ToLower(b.Provider))
			},
			"asset":       func(a, b portfolio.Instrument) int { return cmp.Compare(a.AssetClass, b.AssetClass) },
			"asset_class": func(a, b portfolio.Instrument) int { return cmp.Compare(a.AssetClass, b.AssetClass) },
			"assetClass":  func(a, b portfolio.Instrument) int { return cmp.Compare(a.AssetClass, b.AssetClass) },
			"exposure": func(a, b portfolio.Instrument) int {
				return cmp.Compare(strings.ToLower(a.IndexName), strings.ToLower(b.IndexName))
			},
			"index_name": func(a, b portfolio.Instrument) int {
				return cmp.Compare(strings.ToLower(a.IndexName), strings.ToLower(b.IndexName))
			},
			"indexName": func(a, b portfolio.Instrument) int {
				return cmp.Compare(strings.ToLower(a.IndexName), strings.ToLower(b.IndexName))
			},
			"strategy": func(a, b portfolio.Instrument) int { return cmp.Compare(a.Strategy, b.Strategy) },
			"hedged": func(a, b portfolio.Instrument) int {
				return cmp.Compare(boolInt(a.CurrencyHedged), boolInt(b.CurrencyHedged))
			},
			"status":            func(a, b portfolio.Instrument) int { return cmp.Compare(a.DataStatus, b.DataStatus) },
			"distribution":      func(a, b portfolio.Instrument) int { return cmp.Compare(a.Distribution, b.Distribution) },
			"policy":            func(a, b portfolio.Instrument) int { return cmp.Compare(a.Distribution, b.Distribution) },
			"replication":       func(a, b portfolio.Instrument) int { return cmp.Compare(a.Replication, b.Replication) },
			"ter":               func(a, b portfolio.Instrument) int { return cmp.Compare(a.TERBPS, b.TERBPS) },
			"ter_bps":           func(a, b portfolio.Instrument) int { return cmp.Compare(a.TERBPS, b.TERBPS) },
			"terBps":            func(a, b portfolio.Instrument) int { return cmp.Compare(a.TERBPS, b.TERBPS) },
			"size":              func(a, b portfolio.Instrument) int { return cmp.Compare(a.FundSizeMillion, b.FundSizeMillion) },
			"fund_size_million": func(a, b portfolio.Instrument) int { return cmp.Compare(a.FundSizeMillion, b.FundSizeMillion) },
			"fundSizeMillion":   func(a, b portfolio.Instrument) int { return cmp.Compare(a.FundSizeMillion, b.FundSizeMillion) },
			"domicile":          func(a, b portfolio.Instrument) int { return cmp.Compare(a.Domicile, b.Domicile) },
			"currency":          func(a, b portfolio.Instrument) int { return cmp.Compare(a.FundCurrency, b.FundCurrency) },
			"fund_currency":     func(a, b portfolio.Instrument) int { return cmp.Compare(a.FundCurrency, b.FundCurrency) },
			"fundCurrency":      func(a, b portfolio.Instrument) int { return cmp.Compare(a.FundCurrency, b.FundCurrency) },
			"inception":         func(a, b portfolio.Instrument) int { return cmp.Compare(a.InceptionDate, b.InceptionDate) },
			"inception_date":    func(a, b portfolio.Instrument) int { return cmp.Compare(a.InceptionDate, b.InceptionDate) },
			"inceptionDate":     func(a, b portfolio.Instrument) int { return cmp.Compare(a.InceptionDate, b.InceptionDate) },
			"tracking": func(a, b portfolio.Instrument) int {
				return compareOptional(a.TrackingDifferenceBPS, b.TrackingDifferenceBPS)
			},
			"tracking_diff": func(a, b portfolio.Instrument) int {
				return compareOptional(a.TrackingDifferenceBPS, b.TrackingDifferenceBPS)
			},
			"trackingDiff": func(a, b portfolio.Instrument) int {
				return compareOptional(a.TrackingDifferenceBPS, b.TrackingDifferenceBPS)
			},
			"tracking_error": func(a, b portfolio.Instrument) int { return compareOptional(a.TrackingErrorBPS, b.TrackingErrorBPS) },
			"trackingError":  func(a, b portfolio.Instrument) int { return compareOptional(a.TrackingErrorBPS, b.TrackingErrorBPS) },
			"ucits":          func(a, b portfolio.Instrument) int { return cmp.Compare(boolInt(a.UCITS), boolInt(b.UCITS)) },
			"starred":        func(a, b portfolio.Instrument) int { return cmp.Compare(boolInt(a.Starred), boolInt(b.Starred)) },
			"enriched":       func(a, b portfolio.Instrument) int { return cmp.Compare(a.RefreshedAt, b.RefreshedAt) },
			"enriched_at":    func(a, b portfolio.Instrument) int { return cmp.Compare(a.RefreshedAt, b.RefreshedAt) },
			"enrichedAt":     func(a, b portfolio.Instrument) int { return cmp.Compare(a.RefreshedAt, b.RefreshedAt) },
			"last_refreshed": func(a, b portfolio.Instrument) int { return cmp.Compare(a.RefreshedAt, b.RefreshedAt) },
		}
		if err := sortSlice(sortField, instruments, columns); err != nil {
			return nil, connect.NewError(connect.CodeInvalidArgument, err)
		}
	}

	pbInstruments := make([]*portv1.Instrument, len(instruments))
	for i, inst := range instruments {
		pbInstruments[i] = instrumentToProto(inst)
	}
	return connect.NewResponse(&portv1.ListInstrumentsResponse{Instruments: pbInstruments}), nil
}

func (s *Server) SearchInstruments(ctx context.Context, req *connect.Request[portv1.SearchInstrumentsRequest]) (*connect.Response[portv1.SearchInstrumentsResponse], error) {
	query := strings.TrimSpace(req.Msg.Query)
	if query == "" {
		return connect.NewResponse(&portv1.SearchInstrumentsResponse{Instruments: []*portv1.Instrument{}}), nil
	}
	results, err := s.justETF.Search(ctx, query)
	if err != nil {
		return nil, justETFConnectError(ctx, query, err)
	}
	if len(results) > 15 {
		results = results[:15]
	}
	pbInstruments := make([]*portv1.Instrument, len(results))
	for i, inst := range results {
		pbInstruments[i] = instrumentToProto(inst)
	}
	return connect.NewResponse(&portv1.SearchInstrumentsResponse{Instruments: pbInstruments}), nil
}

func (s *Server) SyncInstrumentCatalog(ctx context.Context, req *connect.Request[portv1.SyncInstrumentCatalogRequest]) (*connect.Response[portv1.SyncInstrumentCatalogResponse], error) {
	if err := s.requireAdmin(ctx); err != nil {
		return nil, err
	}
	limit := int(req.Msg.Limit)
	if limit <= 0 {
		limit = 4000
	}
	items, available, received, err := s.justETF.Catalog(ctx, limit)
	if err != nil {
		return nil, justETFConnectError(ctx, "catalog sync", err)
	}
	saved, err := s.store.SaveInstrumentCatalogBatch(ctx, items)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}
	return connect.NewResponse(&portv1.SyncInstrumentCatalogResponse{Saved: int32(saved), Available: int32(available), Received: int32(received), Truncated: received < available}), nil
}

func (s *Server) StreamInstrumentCatalog(ctx context.Context, req *connect.Request[portv1.StreamInstrumentCatalogRequest], stream *connect.ServerStream[portv1.EnrichmentProgress]) error {
	if err := s.requireAdmin(ctx); err != nil {
		return err
	}
	mode := req.Msg.Mode
	if mode == "" {
		mode = "missing"
	}
	instruments, err := s.store.ListInstrumentsForEnrichment(ctx, mode)
	if err != nil {
		return connect.NewError(connect.CodeInternal, err)
	}

	avail := int32(len(instruments))
	progress := &portv1.EnrichmentProgress{
		Mode:      mode,
		Phase:     "enriching",
		Total:     int32(len(instruments)),
		Available: &avail,
	}
	if err := stream.Send(progress); err != nil {
		return err
	}

	for _, target := range instruments {
		isin := target.ISIN
		progress.Current = &isin
		progress.Processed++

		if err := s.enrichInstrument(ctx, target.ISIN); err != nil {
			progress.Failed++
			errMsg := fmt.Sprintf("Failed to refresh %s: %v", target.ISIN, err)
			progress.Error = &errMsg
			if sendErr := stream.Send(progress); sendErr != nil {
				return sendErr
			}
			if ctx.Err() != nil || errors.Is(err, justetf.ErrRateLimited) {
				return justETFConnectError(ctx, target.ISIN, err)
			}
			continue
		}

		progress.Enriched++
		progress.Error = nil
		if err := stream.Send(progress); err != nil {
			return err
		}
	}

	progress.Current = nil
	progress.Error = nil
	progress.Phase = "done"
	progress.Done = true
	return stream.Send(progress)
}

func (s *Server) EnrichInstrumentCatalog(ctx context.Context, req *connect.Request[portv1.EnrichInstrumentCatalogRequest]) (*connect.Response[portv1.EnrichInstrumentCatalogResponse], error) {
	if err := s.requireAdmin(ctx); err != nil {
		return nil, err
	}
	limit := int(req.Msg.Limit)
	if limit <= 0 {
		limit = 20
	}
	candidates, err := s.store.ListInstrumentsToEnrich(ctx, limit)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}
	var enriched, failed int32
	for _, target := range candidates {
		if err := s.enrichInstrument(ctx, target.ISIN); err != nil {
			slog.WarnContext(ctx, "failed to enrich instrument", "isin", target.ISIN, "error", err)
			failed++
			continue
		}
		enriched++
	}
	return connect.NewResponse(&portv1.EnrichInstrumentCatalogResponse{Enriched: enriched, Failed: failed}), nil
}

func (s *Server) CreateInstrument(ctx context.Context, req *connect.Request[portv1.CreateInstrumentRequest]) (*connect.Response[portv1.CreateInstrumentResponse], error) {
	if err := s.requireAdmin(ctx); err != nil {
		return nil, err
	}
	if req.Msg.Instrument == nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("instrument is required"))
	}
	inst := instrumentFromProto(req.Msg.Instrument)
	inst.ID = 0
	if err := s.store.SaveInstrument(ctx, &inst); err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, err)
	}
	saved, err := s.store.GetInstrumentByIDForUser(ctx, inst.ID, auth.UserIDOrEmpty(ctx))
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}
	return connect.NewResponse(&portv1.CreateInstrumentResponse{Instrument: instrumentToProto(saved)}), nil
}

func (s *Server) LookupInstrument(ctx context.Context, req *connect.Request[portv1.LookupInstrumentRequest]) (*connect.Response[portv1.LookupInstrumentResponse], error) {
	if err := s.requireAdmin(ctx); err != nil {
		return nil, err
	}
	query := strings.TrimSpace(req.Msg.Query)
	if query == "" {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("lookup query is required"))
	}
	isin, err := s.justETF.ResolveISIN(ctx, query)
	if err != nil {
		return nil, justETFConnectError(ctx, query, err)
	}
	if err := s.enrichInstrument(ctx, isin); err != nil {
		return nil, justETFConnectError(ctx, isin, err)
	}
	saved, err := s.store.GetInstrumentByISINForUser(ctx, isin, auth.UserIDOrEmpty(ctx))
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}
	return connect.NewResponse(&portv1.LookupInstrumentResponse{Instrument: instrumentToProto(saved)}), nil
}

func (s *Server) ImportInstruments(ctx context.Context, req *connect.Request[portv1.ImportInstrumentsRequest]) (*connect.Response[portv1.ImportInstrumentsResponse], error) {
	if err := s.requireAdmin(ctx); err != nil {
		return nil, err
	}
	seen := map[string]bool{}
	var isins []string
	for _, raw := range req.Msg.Isins {
		isin := strings.ToUpper(strings.TrimSpace(raw))
		if !portfolio.ValidISIN(isin) {
			return nil, connect.NewError(connect.CodeInvalidArgument, fmt.Errorf("invalid ISIN %q", raw))
		}
		if !seen[isin] {
			isins = append(isins, isin)
			seen[isin] = true
		}
	}
	result := &portv1.ImportInstrumentsResponse{}
	for i, isin := range isins {
		res, err := s.LookupInstrument(ctx, connect.NewRequest(&portv1.LookupInstrumentRequest{Query: isin}))
		if err != nil {
			if ctx.Err() != nil {
				return nil, ctx.Err()
			}
			if errors.Is(err, justetf.ErrRateLimited) {
				result.FailedIsins = append(result.FailedIsins, isins[i:]...)
				break
			}
			result.FailedIsins = append(result.FailedIsins, isin)
			continue
		}
		result.Instruments = append(result.Instruments, res.Msg.Instrument)
	}
	return connect.NewResponse(result), nil
}

func (s *Server) DeleteInstrument(ctx context.Context, req *connect.Request[portv1.DeleteInstrumentRequest]) (*connect.Response[portv1.DeleteInstrumentResponse], error) {
	if err := s.requireAdmin(ctx); err != nil {
		return nil, err
	}
	if err := s.store.DeleteInstrument(ctx, req.Msg.Id); err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, err)
	}
	return connect.NewResponse(&portv1.DeleteInstrumentResponse{}), nil
}

func (s *Server) StarInstrument(ctx context.Context, req *connect.Request[portv1.StarInstrumentRequest]) (*connect.Response[portv1.StarInstrumentResponse], error) {
	userID := auth.UserIDOrEmpty(ctx)
	if err := s.store.SetInstrumentStarredForUser(ctx, userID, req.Msg.Isin, req.Msg.Starred); err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, err)
	}
	return connect.NewResponse(&portv1.StarInstrumentResponse{}), nil
}

func (s *Server) GetInstrumentAlternatives(ctx context.Context, req *connect.Request[portv1.GetInstrumentAlternativesRequest]) (*connect.Response[portv1.GetInstrumentAlternativesResponse], error) {
	inst, err := s.store.GetInstrumentByIDForUser(ctx, req.Msg.Id, auth.UserIDOrEmpty(ctx))
	if err != nil {
		return nil, connect.NewError(connect.CodeNotFound, err)
	}
	instruments, err := s.store.ListInstrumentsForUser(ctx, auth.UserIDOrEmpty(ctx))
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}
	alts := portfolio.FindInstrumentAlternatives(inst, instruments, time.Now())
	pbAlts := make([]*portv1.InstrumentAlternative, len(alts))
	for i, alt := range alts {
		pbAlts[i] = instrumentAlternativeToProto(alt)
	}
	return connect.NewResponse(&portv1.GetInstrumentAlternativesResponse{Alternatives: pbAlts}), nil
}

func (s *Server) RankInstruments(ctx context.Context, req *connect.Request[portv1.RankInstrumentsRequest]) (*connect.Response[portv1.RankInstrumentsResponse], error) {
	if req.Msg.Criteria == nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("criteria is required"))
	}
	criteria := rankCriteriaFromProto(req.Msg.Criteria)
	instruments, err := s.store.ListInstrumentsForUser(ctx, auth.UserIDOrEmpty(ctx))
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}
	ranked, err := portfolio.RankInstruments(instruments, criteria, time.Now())
	if err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, err)
	}
	pbRanked := make([]*portv1.RankedInstrument, len(ranked))
	for i, score := range ranked {
		pbRanked[i] = rankedInstrumentToProto(score)
	}
	return connect.NewResponse(&portv1.RankInstrumentsResponse{RankedInstruments: pbRanked}), nil
}

func (s *Server) ReclassifyInstruments(ctx context.Context, req *connect.Request[portv1.ReclassifyInstrumentsRequest]) (*connect.Response[portv1.ReclassifyInstrumentsResponse], error) {
	if err := s.requireAdmin(ctx); err != nil {
		return nil, err
	}
	updated, total, err := s.store.ReclassifyInstruments(ctx)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}
	return connect.NewResponse(&portv1.ReclassifyInstrumentsResponse{
		Updated: int32(updated),
		Total:   int32(total),
	}), nil
}

func (s *Server) handleReclassifyInstruments(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if err := s.requireAdmin(r.Context()); err != nil {
		http.Error(w, err.Error(), http.StatusForbidden)
		return
	}
	updated, total, err := s.store.ReclassifyInstruments(r.Context())
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"updated": updated,
		"total":   total,
	})
}

func (s *Server) enrichInstrument(ctx context.Context, isin string) error {
	result := s.providerRequests.DoChan(isin, func() (any, error) { return nil, s.refreshProfile(ctx, isin) })
	select {
	case <-ctx.Done():
		return ctx.Err()
	case r := <-result:
		return r.Err
	}
}

func (s *Server) refreshProfile(ctx context.Context, isin string) error {
	existing, err := s.store.GetInstrumentByISIN(ctx, isin)
	if err != nil && !errors.Is(err, store.ErrNotFound) {
		return err
	}
	if err := s.store.RecordInstrumentRefreshAttempt(ctx, isin); err != nil {
		return err
	}
	profile, err := s.justETF.RefreshProfile(ctx, isin, existing)
	if err != nil {
		return err
	}
	if existing.ID > 0 {
		profile.ID = existing.ID
		if profile.Name == "" {
			profile.Name = existing.Name
		}
		if profile.InstrumentType == "" {
			profile.InstrumentType = existing.InstrumentType
		}
		if profile.FundCurrency == "" {
			profile.FundCurrency = existing.FundCurrency
		}
		if profile.Ticker == "" && existing.Ticker != "" {
			profile.Ticker = existing.Ticker
		}
		if profile.Provider == "" && existing.Provider != "" {
			profile.Provider = existing.Provider
		}
		if profile.InceptionDate == "" && existing.InceptionDate != "" {
			profile.InceptionDate = existing.InceptionDate
		}
		if profile.FundSizeMillion == 0 && existing.FundSizeMillion > 0 {
			profile.FundSizeMillion = existing.FundSizeMillion
		}
	}
	return s.store.SaveInstrument(ctx, &profile)
}
