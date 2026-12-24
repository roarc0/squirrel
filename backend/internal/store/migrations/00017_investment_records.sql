-- +goose Up
-- Targets are optional. No weight can be inferred from a recurring contribution.
CREATE TABLE allocation_targets (
    holding_id INTEGER PRIMARY KEY REFERENCES holdings(id) ON DELETE CASCADE,
    weight_bps INTEGER NOT NULL CHECK (weight_bps BETWEEN 0 AND 10000)
);

-- Activity survives position closure. One manually reconciled total per kind per day.
CREATE TABLE investment_activity (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    isin TEXT NOT NULL,
    observed_on TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('valuation','contribution','withdrawal','dividend','fee')),
    amount_minor INTEGER NOT NULL CHECK (amount_minor >= 0),
    UNIQUE (account_id, isin, observed_on, kind)
);

-- +goose Down
DROP TABLE investment_activity;
DROP TABLE allocation_targets;
