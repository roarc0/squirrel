-- +goose Up
ALTER TABLE instruments ADD COLUMN composition_json TEXT;

-- +goose Down
ALTER TABLE instruments DROP COLUMN composition_json;
