package portfolio

import "errors"

type Holding struct {
	ID                  int64  `json:"id,omitempty"`
	AccountID           int64  `json:"account_id"`
	InstrumentID        int64  `json:"instrument_id"`
	AccountName         string `json:"account_name,omitempty"`
	Currency            string `json:"currency,omitempty"`
	InstrumentName      string `json:"instrument_name,omitempty"`
	InstrumentISIN      string `json:"instrument_isin,omitempty"`
	InstrumentTicker    string `json:"instrument_ticker,omitempty"`
	InstrumentType      string `json:"instrument_type,omitempty"`
	AssetClass          string `json:"asset_class,omitempty"`
	InvestedMinor       int64  `json:"invested_minor"`
	ValueMinor          int64  `json:"value_minor"`
	TaxBPS              int64  `json:"tax_bps"`
	ActualBPS           int64  `json:"actual_bps"`
	TERBPS              int64  `json:"ter_bps,omitempty"`
	IsPAC               bool   `json:"is_pac"`
	PACBPS              int64  `json:"pac_bps"`
	PACFrequency        string `json:"pac_frequency"`
	Notes               string `json:"notes,omitempty"`
	UpdatedAt           string `json:"updated_at,omitempty"`
	ValueConfirmedAt    string `json:"value_confirmed_at,omitempty"`
	InvestedConfirmedAt string `json:"invested_confirmed_at,omitempty"`
}

func ValidateHolding(holding Holding) error {
	if holding.AccountID <= 0 || holding.InstrumentID <= 0 {
		return errors.New("account and instrument are required")
	}
	return ValidateHoldingAmounts(holding.InvestedMinor, holding.ValueMinor, holding.TaxBPS, holding.PACBPS)
}

func ValidateHoldingAmounts(invested, value, tax, pac int64) error {
	if invested < 0 || value < 0 || invested > 1_000_000_000_000 || value > 1_000_000_000_000 {
		return errors.New("holding values are outside the supported range")
	}
	if tax < 0 || tax > 10_000 {
		return errors.New("tax rate must be between 0% and 100%")
	}
	if pac < 0 || pac > 10_000 {
		return errors.New("PAC allocation percentage must be between 0% and 100%")
	}
	return nil
}
