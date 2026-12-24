package service

import (
	"cmp"
	"context"
	"errors"
	"slices"

	"connectrpc.com/connect"

	"github.com/roarc0/squirrel/backend/internal/auth"
	"github.com/roarc0/squirrel/backend/internal/portfolio"
	"github.com/roarc0/squirrel/backend/internal/store"
	portv1 "github.com/roarc0/squirrel/proto/gen/go/v1"
)

func (s *Server) ListSnapshots(ctx context.Context, req *connect.Request[portv1.ListSnapshotsRequest]) (*connect.Response[portv1.ListSnapshotsResponse], error) {
	snapshots, err := s.store.SnapshotHistory(ctx, auth.UserIDOrEmpty(ctx), req.Msg.GetIncludePositions())
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	sortField := ""
	if req.Msg.Sort != nil {
		sortField = *req.Msg.Sort
	}

	if sortField == "" {
		slices.SortStableFunc(snapshots, func(a, b portfolio.Snapshot) int {
			return cmp.Compare(b.ObservedOn, a.ObservedOn)
		})
	} else {
		columns := map[string]func(portfolio.Snapshot, portfolio.Snapshot) int{
			"date":        func(a, b portfolio.Snapshot) int { return cmp.Compare(a.ObservedOn, b.ObservedOn) },
			"observed_on": func(a, b portfolio.Snapshot) int { return cmp.Compare(a.ObservedOn, b.ObservedOn) },
			"observedOn":  func(a, b portfolio.Snapshot) int { return cmp.Compare(a.ObservedOn, b.ObservedOn) },
			"cash":        func(a, b portfolio.Snapshot) int { return cmp.Compare(a.CashMinor, b.CashMinor) },
			"invested":    func(a, b portfolio.Snapshot) int { return cmp.Compare(a.InvestedMinor, b.InvestedMinor) },
			"portfolio":   func(a, b portfolio.Snapshot) int { return cmp.Compare(a.PortfolioMinor, b.PortfolioMinor) },
			"total":       func(a, b portfolio.Snapshot) int { return cmp.Compare(a.TotalMinor, b.TotalMinor) },
		}
		if err := sortSlice(sortField, snapshots, columns); err != nil {
			return nil, connect.NewError(connect.CodeInvalidArgument, err)
		}
	}

	pbSnapshots := make([]*portv1.Snapshot, len(snapshots))
	for i, snap := range snapshots {
		pbSnapshots[i] = snapshotToProto(snap)
	}
	return connect.NewResponse(&portv1.ListSnapshotsResponse{Snapshots: pbSnapshots}), nil
}

func (s *Server) CreateSnapshot(ctx context.Context, req *connect.Request[portv1.CreateSnapshotRequest]) (*connect.Response[portv1.CreateSnapshotResponse], error) {
	observedOn := req.Msg.ObservedOn
	if observedOn == "" {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("observed_on is required"))
	}
	if err := s.store.SaveSnapshot(ctx, observedOn, auth.UserIDOrEmpty(ctx), req.Msg.ReplaceId); err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, err)
	}
	return connect.NewResponse(&portv1.CreateSnapshotResponse{}), nil
}

func (s *Server) UpdateSnapshot(ctx context.Context, req *connect.Request[portv1.UpdateSnapshotRequest]) (*connect.Response[portv1.UpdateSnapshotResponse], error) {
	snapshot := portfolio.Snapshot{
		ID:             req.Msg.Id,
		ObservedOn:     req.Msg.ObservedOn,
		Currency:       req.Msg.Currency,
		CashMinor:      req.Msg.CashMinor,
		InvestedMinor:  req.Msg.InvestedMinor,
		PortfolioMinor: req.Msg.PortfolioMinor,
	}
	if err := s.store.UpdateSnapshot(ctx, &snapshot, auth.UserIDOrEmpty(ctx)); err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, err)
	}
	return connect.NewResponse(&portv1.UpdateSnapshotResponse{Snapshot: snapshotToProto(snapshot)}), nil
}

func (s *Server) DeleteSnapshot(ctx context.Context, req *connect.Request[portv1.DeleteSnapshotRequest]) (*connect.Response[portv1.DeleteSnapshotResponse], error) {
	if err := s.store.DeleteSnapshot(ctx, req.Msg.Id, auth.UserIDOrEmpty(ctx), req.Msg.AllCurrencies); err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, err)
	}
	return connect.NewResponse(&portv1.DeleteSnapshotResponse{}), nil
}

func (s *Server) UpdateSituation(ctx context.Context, req *connect.Request[portv1.UpdateSituationRequest]) (*connect.Response[portv1.UpdateSituationResponse], error) {
	cash := make(map[int64]store.CashUpdate, len(req.Msg.AccountUpdates))
	for _, u := range req.Msg.AccountUpdates {
		if _, duplicate := cash[u.GetAccountId()]; duplicate || u.GetAccountId() <= 0 {
			return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("invalid or duplicate account"))
		}
		cash[u.AccountId] = store.CashUpdate{
			BalanceMinor: u.BalanceMinor, ConfirmUnchanged: u.ConfirmUnchanged,
			ExpectedBalanceMinor: u.ExpectedBalanceMinor, ExpectedCurrency: u.ExpectedCurrency,
		}
	}
	positions := make(map[int64]store.PositionUpdate, len(req.Msg.HoldingUpdates))
	for _, u := range req.Msg.HoldingUpdates {
		if _, duplicate := positions[u.GetHoldingId()]; duplicate || u.GetHoldingId() <= 0 {
			return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("invalid or duplicate holding"))
		}
		positions[u.HoldingId] = store.PositionUpdate{
			ValueMinor: u.ValueMinor, InvestedMinor: u.InvestedMinor, ConfirmUnchanged: u.ConfirmUnchanged,
			ConfirmValue: u.ConfirmValue, ConfirmInvested: u.ConfirmInvested,
			ExpectedValueMinor: u.ExpectedValueMinor, ExpectedInvestedMinor: u.ExpectedInvestedMinor,
			ExpectedAccountID: u.ExpectedAccountId, ExpectedInstrumentID: u.ExpectedInstrumentId, ExpectedCurrency: u.ExpectedCurrency,
		}
	}

	changes := make([]store.HoldingChange, 0, len(req.Msg.Actions)+len(req.Msg.Additions))
	// Insert before any removals so SQLite cannot reuse a reviewed holding ID in this update.
	for _, a := range req.Msg.Additions {
		changes = append(changes, store.HoldingChange{Kind: "add", Holding: portfolio.Holding{
			AccountID: a.GetAccountId(), InstrumentID: a.GetInstrumentId(), Currency: a.GetCurrency(),
			ValueMinor: a.GetValueMinor(), InvestedMinor: a.GetInvestedMinor(), TaxBPS: a.GetTaxBps(),
		}})
	}
	for _, a := range req.Msg.Actions {
		if a.GetHoldingId() <= 0 || a.Kind == "add" {
			return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("invalid holding action"))
		}
		changes = append(changes, store.HoldingChange{Kind: a.Kind, Holding: portfolio.Holding{
			ID: a.HoldingId, AccountID: a.AccountId, InstrumentID: a.InstrumentId, Currency: a.Currency,
			ValueMinor: a.ValueMinor, InvestedMinor: a.InvestedMinor, PACBPS: a.PacBps, UpdatedAt: a.UpdatedAt,
		}})
	}
	update := store.SituationUpdate{Cash: cash, Positions: positions, Changes: changes,
		DailyUTCOffsetMinutes: req.Msg.DailyUtcOffsetMinutes,
		SaveSnapshot:          req.Msg.SaveSnapshot, ObservedOn: req.Msg.GetObservedOn(), ReplaceID: req.Msg.ReplaceId}
	update.StatementTotals = make(map[int64]store.StatementTotal, len(req.Msg.StatementTotals))
	for _, total := range req.Msg.StatementTotals {
		if _, duplicate := update.StatementTotals[total.GetAccountId()]; duplicate || total.GetAccountId() <= 0 || total.InvestmentsMinor < 0 {
			return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("invalid or duplicate statement total"))
		}
		update.StatementTotals[total.AccountId] = store.StatementTotal{Currency: total.Currency, InvestmentsMinor: total.InvestmentsMinor}
	}
	for _, item := range req.Msg.Activity {
		e := item.GetEntry()
		if e == nil {
			return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("activity required"))
		}
		update.Activity = append(update.Activity, store.ReviewedActivity{
			AccountID: item.AccountId, InstrumentID: item.InstrumentId, HoldingID: item.HoldingId, Currency: item.Currency,
			ExpectedAmountMinor: item.ExpectedAmountMinor,
			Entry:               store.InvestmentActivity{ID: e.Id, ISIN: e.Isin, ObservedOn: e.ObservedOn, Kind: e.Kind, Amount: e.AmountMinor},
		})
	}
	saved, err := s.store.UpdateSituation(ctx, auth.UserIDOrEmpty(ctx), update)
	if err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, err)
	}

	return connect.NewResponse(&portv1.UpdateSituationResponse{SnapshotSaved: saved}), nil
}
