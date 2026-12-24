-- +goose Up
ALTER TABLE btp_cache ADD COLUMN snapshot_at TEXT NOT NULL DEFAULT '';
ALTER TABLE btp_cache ADD COLUMN period_coupon REAL;

-- +goose Down
ALTER TABLE btp_cache DROP COLUMN period_coupon;
ALTER TABLE btp_cache DROP COLUMN snapshot_at;
