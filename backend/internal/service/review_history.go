package service

import (
	"context"
	"fmt"

	"connectrpc.com/connect"
	"github.com/roarc0/squirrel/backend/internal/auth"
	portv1 "github.com/roarc0/squirrel/proto/gen/go/v1"
)

func (s *Server) ListReviews(ctx context.Context, _ *connect.Request[portv1.ListReviewsRequest]) (*connect.Response[portv1.ListReviewsResponse], error) {
	history, err := s.store.ListReviews(ctx, auth.UserIDOrEmpty(ctx))
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}
	out := &portv1.ListReviewsResponse{}
	for _, review := range history {
		r := &portv1.SavedReview{Id: review.ID, SavedAt: review.SavedAt, UndoneAt: review.UndoneAt, CanUndo: review.CanUndo}
		for _, d := range review.Rows {
			b, a := d.Before, d.After
			item := a
			if a.ID == 0 {
				item = b
			}
			line := func(field string, prev, next *int64, detail string) {
				if b.ID == 0 {
					prev = nil
				}
				if a.ID == 0 {
					next = nil
				}
				r.Lines = append(r.Lines, &portv1.ReviewLine{Label: item.Label + field, Currency: item.Currency, PreviousMinor: prev, SavedMinor: next, Detail: detail})
			}
			switch item.Kind {
			case "snapshot":
				detail := "Restore the previous snapshot"
				if b.ID == 0 {
					detail = "Remove the new snapshot"
				}
				line(" · History", nil, nil, detail)
			case "cash":
				line(" · Cash", &b.Amount, &a.Amount, restoreCheck(b.Checked))
			case "activity":
				line("", &b.Amount, &a.Amount, "")
			case "holding":
				if b.ID != a.ID || b.Amount != a.Amount || b.Checked != a.Checked {
					detail := restoreCheck(b.Checked)
					if b.ID == 0 {
						detail = "Remove the added position"
					} else if a.ID == 0 {
						detail = "Restore the removed position and its settings"
					}
					line(" · Market value", &b.Amount, &a.Amount, detail)
				}
				if b.ID != a.ID || b.Basis != a.Basis || b.BasisChecked != a.BasisChecked {
					line(" · Cost basis", &b.Basis, &a.Basis, restoreCheck(b.BasisChecked))
				}
				if b.PAC != a.PAC {
					line(" · PAC", nil, nil, fmt.Sprintf("Restore %.2f%% from %.2f%%", float64(b.PAC)/100, float64(a.PAC)/100))
				}
			}
		}
		out.Reviews = append(out.Reviews, r)
	}
	return connect.NewResponse(out), nil
}

func restoreCheck(at string) string {
	if at == "" {
		return "Restore unchecked status"
	}
	return "Restore check from " + at
}

func (s *Server) UndoReview(ctx context.Context, req *connect.Request[portv1.UndoReviewRequest]) (*connect.Response[portv1.UndoReviewResponse], error) {
	if err := s.store.UndoReview(ctx, auth.UserIDOrEmpty(ctx), req.Msg.Id); err != nil {
		return nil, connect.NewError(connect.CodeFailedPrecondition, err)
	}
	return connect.NewResponse(&portv1.UndoReviewResponse{}), nil
}
