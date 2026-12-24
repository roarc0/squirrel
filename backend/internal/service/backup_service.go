package service

import (
	"context"

	"connectrpc.com/connect"

	"github.com/roarc0/squirrel/backend/internal/auth"
	portv1 "github.com/roarc0/squirrel/proto/gen/go/v1"
)

func (s *Server) ExportBackup(ctx context.Context, req *connect.Request[portv1.ExportBackupRequest]) (*connect.Response[portv1.ExportBackupResponse], error) {
	data, filename, err := s.store.ExportBackup(ctx, auth.UserIDOrEmpty(ctx))
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}
	return connect.NewResponse(&portv1.ExportBackupResponse{
		BackupData: data,
		Filename:   filename,
	}), nil
}

func (s *Server) RestoreBackup(ctx context.Context, req *connect.Request[portv1.RestoreBackupRequest]) (*connect.Response[portv1.RestoreBackupResponse], error) {
	userID := auth.UserIDOrEmpty(ctx)
	allowMissingInstruments := s.config.Auth.SessionSecret == ""
	if user, ok := auth.UserFromContext(ctx); ok && s.config.Auth.AdminGoogleID != "" && user.GoogleID == s.config.Auth.AdminGoogleID {
		allowMissingInstruments = true
	}
	s.profileMu.Lock()
	defer s.profileMu.Unlock()
	if err := s.store.RestoreBackup(ctx, userID, req.Msg.BackupData, allowMissingInstruments, req.Msg.ConfirmEmpty); err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, err)
	}
	return connect.NewResponse(&portv1.RestoreBackupResponse{
		Success: true,
		Message: "Backup restored successfully",
	}), nil
}
