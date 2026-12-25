-- +goose Up
CREATE TABLE review_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    saved_at TEXT NOT NULL,
    changes TEXT NOT NULL,
    undone_at TEXT NOT NULL DEFAULT ''
);
CREATE INDEX review_history_by_user ON review_history(user_id,id);

-- +goose Down
DROP TABLE review_history;
