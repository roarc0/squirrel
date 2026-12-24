-- +goose Up
-- Existing record edit dates include notes and PAC changes. Leave confirmations unknown.
ALTER TABLE accounts ADD COLUMN balance_confirmed_at TEXT NOT NULL DEFAULT '';
ALTER TABLE holdings ADD COLUMN value_confirmed_at TEXT NOT NULL DEFAULT '';
ALTER TABLE holdings ADD COLUMN invested_confirmed_at TEXT NOT NULL DEFAULT '';

-- +goose Down
ALTER TABLE holdings DROP COLUMN invested_confirmed_at;
ALTER TABLE holdings DROP COLUMN value_confirmed_at;
ALTER TABLE accounts DROP COLUMN balance_confirmed_at;
