package service

import (
	"connectrpc.com/connect"
	"context"
	"errors"

	"github.com/roarc0/squirrel/backend/internal/auth"
	"github.com/roarc0/squirrel/backend/internal/store"
	portv1 "github.com/roarc0/squirrel/proto/gen/go/v1"
)

func targetsToProto(targets []store.AllocationTarget) []*portv1.AllocationTarget {
	out := make([]*portv1.AllocationTarget, 0, len(targets))
	for _, t := range targets {
		out = append(out, &portv1.AllocationTarget{HoldingId: t.HoldingID, InstrumentId: t.InstrumentID, WeightBps: t.Weight})
	}
	return out
}

func (s *Server) ListAllocationTargets(ctx context.Context, _ *connect.Request[portv1.ListAllocationTargetsRequest]) (*connect.Response[portv1.ListAllocationTargetsResponse], error) {
	targets, err := s.store.AllocationTargets(ctx, auth.UserIDOrEmpty(ctx))
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}
	return connect.NewResponse(&portv1.ListAllocationTargetsResponse{Targets: targetsToProto(targets)}), nil
}

func (s *Server) ListInvestmentRecords(ctx context.Context, req *connect.Request[portv1.ListInvestmentRecordsRequest]) (*connect.Response[portv1.ListInvestmentRecordsResponse], error) {
	targets, entries, err := s.store.InvestmentRecords(ctx, auth.UserIDOrEmpty(ctx), req.Msg.AccountId, req.Msg.Currency)
	if err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, err)
	}
	out := &portv1.ListInvestmentRecordsResponse{Targets: targetsToProto(targets)}
	for _, e := range entries {
		out.Activity = append(out.Activity, &portv1.InvestmentActivity{Id: e.ID, Isin: e.ISIN, ObservedOn: e.ObservedOn, Kind: e.Kind, AmountMinor: e.Amount})
	}
	return connect.NewResponse(out), nil
}

func (s *Server) SaveAllocationTargets(ctx context.Context, req *connect.Request[portv1.SaveAllocationTargetsRequest]) (*connect.Response[portv1.SaveAllocationTargetsResponse], error) {
	var targets []store.AllocationTarget
	for _, t := range req.Msg.Targets {
		targets = append(targets, store.AllocationTarget{HoldingID: t.HoldingId, InstrumentID: t.InstrumentId, Weight: t.WeightBps, Previous: t.PreviousBps})
	}
	if err := s.store.SaveAllocationTargets(ctx, auth.UserIDOrEmpty(ctx), req.Msg.AccountId, req.Msg.Currency, targets); err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, err)
	}
	return connect.NewResponse(&portv1.SaveAllocationTargetsResponse{}), nil
}

func (s *Server) AddInvestmentActivity(ctx context.Context, req *connect.Request[portv1.AddInvestmentActivityRequest]) (*connect.Response[portv1.AddInvestmentActivityResponse], error) {
	e := req.Msg.Entry
	if e == nil || e.Id != 0 {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("new entry required"))
	}
	if err := s.store.AddInvestmentActivity(ctx, auth.UserIDOrEmpty(ctx), req.Msg.AccountId, req.Msg.Currency, store.InvestmentActivity{ISIN: e.Isin, ObservedOn: e.ObservedOn, Kind: e.Kind, Amount: e.AmountMinor}); err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, err)
	}
	return connect.NewResponse(&portv1.AddInvestmentActivityResponse{}), nil
}

func (s *Server) DeleteInvestmentActivity(ctx context.Context, req *connect.Request[portv1.DeleteInvestmentActivityRequest]) (*connect.Response[portv1.DeleteInvestmentActivityResponse], error) {
	if err := s.store.DeleteInvestmentActivity(ctx, auth.UserIDOrEmpty(ctx), req.Msg.AccountId, req.Msg.Id); err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, err)
	}
	return connect.NewResponse(&portv1.DeleteInvestmentActivityResponse{}), nil
}
