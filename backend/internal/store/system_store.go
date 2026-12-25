package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/roarc0/squirrel/backend/internal/portfolio"
)

const backupVersion = 3

// UserBackup is the JSON schema for portable, user-scoped backups.
type UserBackup struct {
	Version           int              `json:"version"`
	App               string           `json:"app"`
	ExportedAt        string           `json:"exported_at"`
	Accounts          []BackupAccount  `json:"accounts"`
	Snapshots         []BackupSnapshot `json:"snapshots"`
	Profile           *BackupProfile   `json:"profile,omitempty"`
	Chats             []BackupChat     `json:"chats,omitempty"`
	BTPStarred        []string         `json:"btp_starred,omitempty"`
	InstrumentStarred []string         `json:"instrument_starred,omitempty"`
}

type BackupAccount struct {
	Activity           []InvestmentActivity `json:"investment_activity,omitempty"`
	Name               string               `json:"name"`
	Institution        string               `json:"institution"`
	AccountType        string               `json:"account_type"`
	Preferred          bool                 `json:"preferred"`
	Archived           bool                 `json:"archived"`
	Currency           string               `json:"currency"`
	BalanceMinor       int64                `json:"balance_minor"`
	BalanceConfirmedAt string               `json:"balance_confirmed_at,omitempty"`
	TaxBps             int                  `json:"tax_bps"`
	AnnualFeeMinor     int64                `json:"annual_fee_minor"`
	PacAmountMinor     int64                `json:"pac_amount_minor"`
	Notes              string               `json:"notes"`
	CreatedAt          string               `json:"created_at"`
	UpdatedAt          string               `json:"updated_at"`
	InterestTiers      []BackupTier         `json:"interest_tiers,omitempty"`
	Holdings           []BackupHolding      `json:"holdings,omitempty"`
}

type BackupTier struct {
	Position      int     `json:"position"`
	UpToMinor     *int64  `json:"up_to_minor,omitempty"`
	FixedRateBps  *int    `json:"fixed_rate_bps,omitempty"`
	ReferenceCode *string `json:"reference_code,omitempty"`
	SpreadBps     int     `json:"spread_bps"`
}

type BackupHolding struct {
	TargetBPS           *int64 `json:"target_bps,omitempty"`
	InstrumentISIN      string `json:"instrument_isin"`
	InstrumentName      string `json:"instrument_name,omitempty"`
	InstrumentType      string `json:"instrument_type,omitempty"`
	FundCurrency        string `json:"fund_currency,omitempty"`
	Distribution        string `json:"distribution,omitempty"`
	Replication         string `json:"replication,omitempty"`
	InvestedMinor       int64  `json:"invested_minor"`
	ValueMinor          int64  `json:"value_minor"`
	InvestedConfirmedAt string `json:"invested_confirmed_at,omitempty"`
	ValueConfirmedAt    string `json:"value_confirmed_at,omitempty"`
	TaxBps              int    `json:"tax_bps"`
	IsPac               bool   `json:"is_pac"`
	PacBps              int    `json:"pac_bps"`
	PacFrequency        string `json:"pac_frequency"`
	Notes               string `json:"notes"`
	UpdatedAt           string `json:"updated_at"`
}

type BackupSnapshot struct {
	ObservedOn string        `json:"observed_on"`
	CreatedAt  string        `json:"created_at"`
	Entries    []BackupEntry `json:"entries"`
}

type BackupEntry struct {
	AccountName   string `json:"account_name"`
	Currency      string `json:"currency"`
	Kind          string `json:"kind"`
	AssetKey      string `json:"asset_key"`
	AssetName     string `json:"asset_name"`
	InvestedMinor int64  `json:"invested_minor"`
	ValueMinor    int64  `json:"value_minor"`
	TaxBps        int    `json:"tax_bps"`
}

type BackupProfile struct {
	Theme                 string `json:"theme"`
	PreferredCurrency     string `json:"preferred_currency"`
	MonthlyExpensesMinor  int64  `json:"monthly_expenses_minor"`
	ReserveMonths         int32  `json:"reserve_months"`
	HideBalances          bool   `json:"hide_balances"`
	EmergencyGoalMinor    int64  `json:"emergency_goal_minor"`
	FireExpensesMinor     int64  `json:"fire_expenses_minor"`
	InstrumentColumnsJSON string `json:"instrument_columns_json"`
	ShowFireCalculator    bool   `json:"show_fire_calculator"`
	EnableBtpRanks        bool   `json:"enable_btp_ranks"`
	ActiveTab             string `json:"active_tab,omitempty"`
	AISettingsJSON        string `json:"ai_settings_json,omitempty"`
	DraftPortfoliosJSON   string `json:"draft_portfolios_json,omitempty"`
	UserDescription       string `json:"user_description,omitempty"`
}

type BackupChat struct {
	Title     string              `json:"title"`
	CreatedAt string              `json:"created_at"`
	UpdatedAt string              `json:"updated_at"`
	Messages  []BackupChatMessage `json:"messages,omitempty"`
}

type BackupChatMessage struct {
	Role          string `json:"role"`
	Content       string `json:"content"`
	Timestamp     string `json:"timestamp,omitempty"`
	ToolCallsJSON string `json:"tool_calls_json,omitempty"`
	CreatedAt     string `json:"created_at"`
}

// ExportBackup exports only the authenticated user's data as JSON.
func (s *Store) ExportBackup(ctx context.Context, userID string) ([]byte, string, error) {
	tx, err := s.db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if err != nil {
		return nil, "", err
	}
	defer tx.Rollback()
	backup := UserBackup{
		Version:    backupVersion,
		App:        "squirrel",
		ExportedAt: time.Now().UTC().Format(time.RFC3339),
	}

	// Accounts
	rows, err := tx.QueryContext(ctx, `
		SELECT id, name, institution, account_type, preferred, archived, currency,
		       balance_minor, tax_bps, annual_fee_minor, pac_amount_minor, notes, created_at, updated_at, balance_confirmed_at
		FROM accounts WHERE user_id=? ORDER BY id`, userID)
	if err != nil {
		return nil, "", fmt.Errorf("query accounts: %w", err)
	}
	defer rows.Close()

	accountIDs := map[int64]int{}
	for rows.Next() {
		var id int64
		var a BackupAccount
		if err := rows.Scan(&id, &a.Name, &a.Institution, &a.AccountType, &a.Preferred, &a.Archived,
			&a.Currency, &a.BalanceMinor, &a.TaxBps, &a.AnnualFeeMinor, &a.PacAmountMinor,
			&a.Notes, &a.CreatedAt, &a.UpdatedAt, &a.BalanceConfirmedAt); err != nil {
			return nil, "", fmt.Errorf("scan account: %w", err)
		}
		backup.Accounts = append(backup.Accounts, a)
		accountIDs[id] = len(backup.Accounts) - 1
	}
	if err := rows.Err(); err != nil {
		return nil, "", fmt.Errorf("read accounts: %w", err)
	}

	// Interest tiers per account
	if len(accountIDs) > 0 {
		tierRows, err := tx.QueryContext(ctx, `
			SELECT account_id, position, up_to_minor, fixed_rate_bps, reference_code, spread_bps
			FROM interest_tiers
			WHERE account_id IN (SELECT id FROM accounts WHERE user_id=?)
			ORDER BY account_id, position`, userID)
		if err != nil {
			return nil, "", fmt.Errorf("query interest_tiers: %w", err)
		}
		defer tierRows.Close()
		for tierRows.Next() {
			var accountID int64
			var t BackupTier
			if err := tierRows.Scan(&accountID, &t.Position, &t.UpToMinor, &t.FixedRateBps, &t.ReferenceCode, &t.SpreadBps); err != nil {
				return nil, "", fmt.Errorf("scan tier: %w", err)
			}
			if index, ok := accountIDs[accountID]; ok {
				backup.Accounts[index].InterestTiers = append(backup.Accounts[index].InterestTiers, t)
			}
		}
		if err := tierRows.Err(); err != nil {
			return nil, "", fmt.Errorf("read interest_tiers: %w", err)
		}

		// Holdings per account (with instrument ISIN)
		holdingRows, err := tx.QueryContext(ctx, `
			SELECT h.account_id, i.isin, i.name, i.instrument_type, i.fund_currency,
			       i.distribution, i.replication, h.invested_minor, h.value_minor, h.tax_bps,
			       h.is_pac, h.pac_bps, h.pac_frequency, h.notes, h.updated_at, h.invested_confirmed_at, h.value_confirmed_at, t.weight_bps
			FROM holdings h
			JOIN instruments i ON i.id = h.instrument_id
            LEFT JOIN allocation_targets t ON t.holding_id=h.id
			WHERE h.account_id IN (SELECT id FROM accounts WHERE user_id=?)
			ORDER BY h.account_id`, userID)
		if err != nil {
			return nil, "", fmt.Errorf("query holdings: %w", err)
		}
		defer holdingRows.Close()
		for holdingRows.Next() {
			var accountID int64
			var h BackupHolding
			if err := holdingRows.Scan(&accountID, &h.InstrumentISIN, &h.InstrumentName, &h.InstrumentType,
				&h.FundCurrency, &h.Distribution, &h.Replication, &h.InvestedMinor, &h.ValueMinor,
				&h.TaxBps, &h.IsPac, &h.PacBps, &h.PacFrequency, &h.Notes, &h.UpdatedAt,
				&h.InvestedConfirmedAt, &h.ValueConfirmedAt, &h.TargetBPS); err != nil {
				return nil, "", fmt.Errorf("scan holding: %w", err)
			}
			if index, ok := accountIDs[accountID]; ok {
				backup.Accounts[index].Holdings = append(backup.Accounts[index].Holdings, h)
			}
		}
		if err := holdingRows.Err(); err != nil {
			return nil, "", fmt.Errorf("read holdings: %w", err)
		}
	}

	for id, index := range accountIDs {
		entries, err := readActivity(ctx, tx, id)
		if err != nil {
			return nil, "", err
		}
		backup.Accounts[index].Activity = entries
	}

	// Snapshots
	snapRows, err := tx.QueryContext(ctx, `
		SELECT id, observed_on, created_at FROM snapshots WHERE user_id=? ORDER BY observed_on`, userID)
	if err != nil {
		return nil, "", fmt.Errorf("query snapshots: %w", err)
	}
	defer snapRows.Close()

	snapIDs := map[int64]int{}
	for snapRows.Next() {
		var id int64
		var sn BackupSnapshot
		if err := snapRows.Scan(&id, &sn.ObservedOn, &sn.CreatedAt); err != nil {
			return nil, "", fmt.Errorf("scan snapshot: %w", err)
		}
		backup.Snapshots = append(backup.Snapshots, sn)
		snapIDs[id] = len(backup.Snapshots) - 1
	}
	if err := snapRows.Err(); err != nil {
		return nil, "", fmt.Errorf("read snapshots: %w", err)
	}

	// Snapshot entries
	if len(snapIDs) > 0 {
		entryRows, err := tx.QueryContext(ctx, `
			SELECT e.snapshot_id, e.account_name, e.currency, e.kind, e.asset_key,
			       e.asset_name, e.invested_minor, e.value_minor, e.tax_bps
			FROM snapshot_entries e
			WHERE e.snapshot_id IN (SELECT id FROM snapshots WHERE user_id=?)
			ORDER BY e.snapshot_id`, userID)
		if err != nil {
			return nil, "", fmt.Errorf("query snapshot_entries: %w", err)
		}
		defer entryRows.Close()
		for entryRows.Next() {
			var snapID int64
			var e BackupEntry
			if err := entryRows.Scan(&snapID, &e.AccountName, &e.Currency, &e.Kind, &e.AssetKey,
				&e.AssetName, &e.InvestedMinor, &e.ValueMinor, &e.TaxBps); err != nil {
				return nil, "", fmt.Errorf("scan snapshot entry: %w", err)
			}
			if index, ok := snapIDs[snapID]; ok {
				backup.Snapshots[index].Entries = append(backup.Snapshots[index].Entries, e)
			}
		}
		if err := entryRows.Err(); err != nil {
			return nil, "", fmt.Errorf("read snapshot entries: %w", err)
		}
	}

	// Profile
	var p BackupProfile
	err = tx.QueryRowContext(ctx, `
		SELECT theme, preferred_currency, monthly_expenses_minor, reserve_months,
		       hide_balances, emergency_goal_minor, fire_expenses_minor,
		       instrument_columns_json, show_fire_calculator, enable_btp_ranks,
		       active_tab, ai_settings_json, draft_portfolios_json, user_description
		FROM user_profiles WHERE user_id=?`, userID).Scan(
		&p.Theme, &p.PreferredCurrency, &p.MonthlyExpensesMinor, &p.ReserveMonths,
		&p.HideBalances, &p.EmergencyGoalMinor, &p.FireExpensesMinor,
		&p.InstrumentColumnsJSON, &p.ShowFireCalculator, &p.EnableBtpRanks,
		&p.ActiveTab, &p.AISettingsJSON, &p.DraftPortfoliosJSON, &p.UserDescription)
	if err == nil {
		p.AISettingsJSON = stripAIAPIKey(p.AISettingsJSON)
		backup.Profile = &p
	} else if !errors.Is(err, sql.ErrNoRows) {
		return nil, "", fmt.Errorf("read profile: %w", err)
	}

	chats, err := listChatSessions(ctx, tx, userID)
	if err != nil {
		return nil, "", fmt.Errorf("list chats: %w", err)
	}
	for _, chat := range chats {
		full, err := getChatSession(ctx, tx, chat.ID, userID)
		if err != nil {
			return nil, "", fmt.Errorf("read chat: %w", err)
		}
		if full == nil {
			continue
		}
		backupChat := BackupChat{Title: chat.Title, CreatedAt: chat.CreatedAt.Format(time.RFC3339Nano), UpdatedAt: chat.UpdatedAt.Format(time.RFC3339Nano)}
		for _, message := range full.Messages {
			backupChat.Messages = append(backupChat.Messages, BackupChatMessage{
				Role: message.Role, Content: message.Content, Timestamp: message.Timestamp,
				ToolCallsJSON: message.ToolCallsJSON, CreatedAt: message.CreatedAt.Format(time.RFC3339Nano),
			})
		}
		backup.Chats = append(backup.Chats, backupChat)
	}
	starRows, err := tx.QueryContext(ctx, `SELECT isin FROM btp_starred WHERE user_id=? ORDER BY isin`, userID)
	if err != nil {
		return nil, "", fmt.Errorf("list starred BTPs: %w", err)
	}
	defer starRows.Close()
	for starRows.Next() {
		var isin string
		if err := starRows.Scan(&isin); err != nil {
			return nil, "", fmt.Errorf("read starred BTP: %w", err)
		}
		backup.BTPStarred = append(backup.BTPStarred, isin)
	}
	if err := starRows.Err(); err != nil {
		return nil, "", fmt.Errorf("read starred BTPs: %w", err)
	}

	instStarRows, err := tx.QueryContext(ctx, `SELECT isin FROM instrument_starred WHERE user_id=? ORDER BY isin`, userID)
	if err != nil {
		return nil, "", fmt.Errorf("list starred instruments: %w", err)
	}
	defer instStarRows.Close()
	for instStarRows.Next() {
		var isin string
		if err := instStarRows.Scan(&isin); err != nil {
			return nil, "", fmt.Errorf("read starred instrument: %w", err)
		}
		backup.InstrumentStarred = append(backup.InstrumentStarred, isin)
	}
	if err := instStarRows.Err(); err != nil {
		return nil, "", fmt.Errorf("read starred instruments: %w", err)
	}

	if err := tx.Commit(); err != nil {
		return nil, "", err
	}
	data, err := json.MarshalIndent(backup, "", "  ")
	if err != nil {
		return nil, "", fmt.Errorf("marshal backup: %w", err)
	}

	filename := fmt.Sprintf("squirrel-backup-%s.json", time.Now().UTC().Format("2006-01-02"))
	return data, filename, nil
}

func validConfirmation(value string) bool {
	if value == "" {
		return true
	}
	_, err := time.Parse(time.RFC3339, value)
	return err == nil
}

// RestoreBackup replaces the current user's data with the contents of a backup.
func (s *Store) RestoreBackup(ctx context.Context, userID string, backupData []byte, allowMissingInstruments, confirmEmpty bool) error {
	if len(backupData) == 0 {
		return errors.New("backup data is empty")
	}

	var backup UserBackup
	if err := json.Unmarshal(backupData, &backup); err != nil {
		return errors.New("invalid backup: not valid JSON")
	}
	if backup.App != "squirrel" {
		return fmt.Errorf("backup belongs to unknown application %q", backup.App)
	}
	if backup.Version < 1 {
		return errors.New("backup version is missing or invalid")
	}
	if backup.Version > backupVersion {
		return fmt.Errorf("backup version %d is newer than supported version %d", backup.Version, backupVersion)
	}
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(backupData, &fields); err != nil || fields["accounts"] == nil || fields["snapshots"] == nil {
		return errors.New("incomplete backup: missing accounts or snapshots")
	}
	if backup.Version >= 2 {
		if _, err := time.Parse(time.RFC3339, backup.ExportedAt); err != nil {
			return errors.New("invalid or missing export time")
		}
		// Decode presence separately so a missing amount never becomes a zero balance.
		var accounts []struct {
			Balance  *int64 `json:"balance_minor"`
			Holdings []struct {
				Invested *int64 `json:"invested_minor"`
				Value    *int64 `json:"value_minor"`
			} `json:"holdings"`
		}
		if err := json.Unmarshal(fields["accounts"], &accounts); err != nil {
			return errors.New("invalid accounts")
		}
		for _, a := range accounts {
			if a.Balance == nil {
				return errors.New("missing account balance")
			}
			for _, h := range a.Holdings {
				if h.Invested == nil || h.Value == nil {
					return errors.New("missing holding amounts")
				}
			}
		}
	}
	if len(backup.Accounts) == 0 && !confirmEmpty {
		return errors.New("confirm restoring a backup with no accounts")
	}
	for _, a := range backup.Accounts {
		if !validConfirmation(a.BalanceConfirmedAt) {
			return errors.New("invalid balance confirmation time")
		}
		account := portfolio.Account{Name: a.Name, Type: a.AccountType, Currency: a.Currency, BalanceMinor: a.BalanceMinor, AnnualFeeMinor: a.AnnualFeeMinor, TaxBPS: int64(a.TaxBps), PACAmountMinor: a.PacAmountMinor}
		for i, t := range a.InterestTiers {
			if t.Position != i {
				return errors.New("invalid interest tier order")
			}
			tier := portfolio.InterestTier{UpToMinor: t.UpToMinor, SpreadBPS: int64(t.SpreadBps)}
			if t.FixedRateBps != nil {
				rate := int64(*t.FixedRateBps)
				tier.FixedRateBPS = &rate
			}
			if t.ReferenceCode != nil {
				tier.ReferenceCode = *t.ReferenceCode
			}
			account.Tiers = append(account.Tiers, tier)
		}
		if err := portfolio.ValidateAccount(account); err != nil {
			return fmt.Errorf("invalid backup account: %w", err)
		}
		total := 0
		var assigned int64
		for _, h := range a.Holdings {
			if h.TargetBPS != nil {
				assigned += *h.TargetBPS
				if *h.TargetBPS < 0 || *h.TargetBPS > 10000 || assigned > 10000 {
					return errors.New("invalid allocation target")
				}
			}
			if !validConfirmation(h.ValueConfirmedAt) || !validConfirmation(h.InvestedConfirmedAt) {
				return errors.New("invalid holding confirmation time")
			}
			if !portfolio.ValidISIN(h.InstrumentISIN) || h.IsPac != (h.PacBps > 0) {
				return errors.New("invalid holding ISIN or inconsistent PAC")
			}
			if err := portfolio.ValidateHoldingAmounts(h.InvestedMinor, h.ValueMinor, int64(h.TaxBps), int64(h.PacBps)); err != nil {
				return err
			}
			total += h.PacBps
		}
		if total > 10000 {
			return errors.New("backup PAC allocation exceeds 100%")
		}
	}
	for _, sn := range backup.Snapshots {
		if _, err := time.Parse(time.DateOnly, sn.ObservedOn); err != nil || len(sn.Entries) == 0 {
			return errors.New("invalid snapshot date or missing entries")
		}
		for _, e := range sn.Entries {
			if e.Kind != "cash" && e.Kind != "holding" || len(e.Currency) != 3 {
				return errors.New("invalid snapshot entry")
			}
			if err := portfolio.ValidateHoldingAmounts(e.InvestedMinor, e.ValueMinor, int64(e.TaxBps), 0); err != nil {
				return err
			}
		}
	}
	var restoredProfile *UserProfile
	if p := backup.Profile; p != nil {
		restoredProfile = &UserProfile{
			Theme: p.Theme, PreferredCurrency: p.PreferredCurrency, MonthlyExpensesMinor: p.MonthlyExpensesMinor,
			ReserveMonths: p.ReserveMonths, HideBalances: p.HideBalances, EmergencyGoalMinor: p.EmergencyGoalMinor,
			FireExpensesMinor: p.FireExpensesMinor, InstrumentColumnsJSON: p.InstrumentColumnsJSON,
			ShowFireCalculator: p.ShowFireCalculator, EnableBtpRanks: p.EnableBtpRanks, ActiveTab: p.ActiveTab,
			AISettingsJSON: p.AISettingsJSON, DraftPortfoliosJSON: p.DraftPortfoliosJSON, UserDescription: p.UserDescription,
		}
		if err := normalizeProfile(restoredProfile); err != nil {
			return fmt.Errorf("invalid backup profile: %w", err)
		}
	}

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin transaction: %w", err)
	}
	defer tx.Rollback()

	for _, a := range backup.Accounts {
		for _, t := range a.InterestTiers {
			if t.ReferenceCode != nil {
				var found bool
				if err := tx.QueryRowContext(ctx, "SELECT EXISTS(SELECT 1 FROM reference_rates WHERE code=?)", *t.ReferenceCode).Scan(&found); err != nil {
					return err
				}
				if !found {
					return fmt.Errorf("reference rate %q must be configured before restore", *t.ReferenceCode)
				}
			}
		}
	}
	// Activity survives position deletion and is replaced only by a full restore.
	if _, err := tx.ExecContext(ctx, `DELETE FROM investment_activity WHERE account_id IN (SELECT id FROM accounts WHERE user_id=?)`, userID); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM review_history WHERE user_id=?`, userID); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM snapshots WHERE user_id=?`, userID); err != nil {
		return fmt.Errorf("delete snapshots: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM accounts WHERE user_id=?`, userID); err != nil {
		return fmt.Errorf("delete accounts: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM chat_sessions WHERE user_id=?`, userID); err != nil {
		return fmt.Errorf("delete chats: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM btp_starred WHERE user_id=?`, userID); err != nil {
		return fmt.Errorf("delete starred BTPs: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM instrument_starred WHERE user_id=?`, userID); err != nil {
		return fmt.Errorf("delete starred instruments: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM user_profiles WHERE user_id=?`, userID); err != nil {
		return fmt.Errorf("delete profile: %w", err)
	}

	now := time.Now().UTC().Format(time.RFC3339)

	// Insert accounts with nested tiers and holdings.
	for _, a := range backup.Accounts {
		createdAt := a.CreatedAt
		if createdAt == "" {
			createdAt = now
		}
		// Preserve unknown edit dates. Restoration does not verify balances.
		preferred := 0
		if a.Preferred {
			preferred = 1
		}
		archived := 0
		if a.Archived {
			archived = 1
		}

		var accountID int64
		if err := tx.QueryRowContext(ctx, `
			INSERT INTO accounts (user_id, name, institution, account_type, preferred, archived,
			                      currency, balance_minor, tax_bps, annual_fee_minor, pac_amount_minor,
			                      notes, created_at, updated_at, balance_confirmed_at)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
			userID, a.Name, a.Institution, a.AccountType, preferred, archived,
			a.Currency, a.BalanceMinor, a.TaxBps, a.AnnualFeeMinor, a.PacAmountMinor,
			a.Notes, createdAt, a.UpdatedAt, a.BalanceConfirmedAt).Scan(&accountID); err != nil {
			return fmt.Errorf("insert account %q: %w", a.Name, err)
		}

		for _, entry := range a.Activity {
			if err := insertActivity(ctx, tx, accountID, entry); err != nil {
				return fmt.Errorf("restore activity: %w", err)
			}
		}
		for _, t := range a.InterestTiers {
			if _, err := tx.ExecContext(ctx, `
				INSERT INTO interest_tiers (account_id, position, up_to_minor, fixed_rate_bps, reference_code, spread_bps)
				VALUES (?, ?, ?, ?, ?, ?)`,
				accountID, t.Position, t.UpToMinor, t.FixedRateBps, t.ReferenceCode, t.SpreadBps); err != nil {
				return fmt.Errorf("insert tier for account %q: %w", a.Name, err)
			}
		}

		for _, h := range a.Holdings {
			var instrumentID int64
			err := tx.QueryRowContext(ctx, `SELECT id FROM instruments WHERE isin=?`, h.InstrumentISIN).Scan(&instrumentID)
			if errors.Is(err, sql.ErrNoRows) {
				if !allowMissingInstruments {
					return fmt.Errorf("restore instrument %q is not in the shared catalog", h.InstrumentISIN)
				}
				inst := portfolio.Instrument{
					ISIN: h.InstrumentISIN, Name: h.InstrumentName, InstrumentType: h.InstrumentType,
					FundCurrency: h.FundCurrency, Distribution: h.Distribution, Replication: h.Replication,
					DataStatus: portfolio.InstrumentStatusCatalog, RefreshedAt: now,
				}
				if inst.Name == "" {
					inst.Name = inst.ISIN
				}
				inst.InstrumentType = portfolio.ResolveInstrumentType(inst.Name, inst.InstrumentType)
				if inst.FundCurrency == "" {
					inst.FundCurrency = "EUR"
				}
				if inst.Distribution == "" {
					inst.Distribution = portfolio.DistributionAccumulating
				}
				if inst.Replication == "" {
					inst.Replication = portfolio.ReplicationPhysicalFull
				}
				if err := portfolio.ValidateInstrument(inst); err != nil {
					return fmt.Errorf("restore instrument %q: %w", h.InstrumentISIN, err)
				}
				// ponytail: restore the metadata needed by holdings; profile refresh fills optional catalog fields.
				if err := tx.QueryRowContext(ctx, `
					INSERT INTO instruments (isin, name, instrument_type, data_status, distribution, replication,
					                         fund_currency, ter_bps, refreshed_at, created_at, updated_at)
					VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?) RETURNING id`,
					inst.ISIN, inst.Name, inst.InstrumentType, inst.DataStatus, inst.Distribution,
					inst.Replication, inst.FundCurrency, now, now, now).Scan(&instrumentID); err != nil {
					return fmt.Errorf("insert restore instrument %q: %w", h.InstrumentISIN, err)
				}
			} else if err != nil {
				return fmt.Errorf("find restore instrument %q: %w", h.InstrumentISIN, err)
			}
			isPac := 0
			if h.IsPac {
				isPac = 1
			}
			if _, err := tx.ExecContext(ctx, `
				INSERT INTO holdings (account_id, instrument_id, invested_minor, value_minor, tax_bps,
				                      is_pac, pac_bps, pac_frequency, notes, updated_at, invested_confirmed_at, value_confirmed_at)
				VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
				accountID, instrumentID, h.InvestedMinor, h.ValueMinor, h.TaxBps,
				isPac, h.PacBps, h.PacFrequency, h.Notes, h.UpdatedAt, h.InvestedConfirmedAt, h.ValueConfirmedAt); err != nil {
				return fmt.Errorf("insert holding %s for account %q: %w", h.InstrumentISIN, a.Name, err)
			}
			if h.TargetBPS != nil {
				if _, err := tx.ExecContext(ctx, `INSERT INTO allocation_targets(holding_id,weight_bps) SELECT id,? FROM holdings WHERE account_id=? AND instrument_id=?`, *h.TargetBPS, accountID, instrumentID); err != nil {
					return err
				}
			}
		}
	}

	// Insert snapshots with entries.
	for _, sn := range backup.Snapshots {
		createdAt := sn.CreatedAt
		if createdAt == "" {
			createdAt = now
		}
		var snapshotID int64
		if err := tx.QueryRowContext(ctx, `
			INSERT INTO snapshots (user_id, observed_on, created_at) VALUES (?, ?, ?) RETURNING id`,
			userID, sn.ObservedOn, createdAt).Scan(&snapshotID); err != nil {
			return fmt.Errorf("insert snapshot %s: %w", sn.ObservedOn, err)
		}
		for _, e := range sn.Entries {
			if _, err := tx.ExecContext(ctx, `
				INSERT INTO snapshot_entries (snapshot_id, account_name, currency, kind, asset_key,
				                              asset_name, invested_minor, value_minor, tax_bps)
				VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
				snapshotID, e.AccountName, e.Currency, e.Kind, e.AssetKey,
				e.AssetName, e.InvestedMinor, e.ValueMinor, e.TaxBps); err != nil {
				return fmt.Errorf("insert snapshot entry: %w", err)
			}
		}
	}

	// Restore chats with fresh internal IDs so a portable backup cannot collide with another user.
	restoreNonce := time.Now().UnixNano()
	for chatIndex, chat := range backup.Chats {
		if len(chat.Title) > 200 || len(chat.Messages) > 200 {
			return errors.New("invalid backup chat size")
		}
		title := strings.TrimSpace(chat.Title)
		if title == "" {
			title = "New Conversation"
		}
		createdAt, updatedAt := chat.CreatedAt, chat.UpdatedAt
		if createdAt == "" {
			createdAt = now
		}
		if updatedAt == "" {
			updatedAt = createdAt
		}
		if _, err := time.Parse(time.RFC3339Nano, createdAt); err != nil {
			return errors.New("invalid backup chat creation time")
		}
		if _, err := time.Parse(time.RFC3339Nano, updatedAt); err != nil {
			return errors.New("invalid backup chat update time")
		}
		sessionID := fmt.Sprintf("restored-%d-%d", restoreNonce, chatIndex)
		if _, err := tx.ExecContext(ctx, `INSERT INTO chat_sessions (id, user_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)`, sessionID, userID, title, createdAt, updatedAt); err != nil {
			return fmt.Errorf("restore chat: %w", err)
		}
		totalSize := 0
		for messageIndex, message := range chat.Messages {
			if message.Role != "user" && message.Role != "assistant" && message.Role != "tool" && message.Role != "error" {
				return errors.New("invalid backup chat role")
			}
			if len(message.Content) > 128<<10 || len(message.Timestamp) > 64 || len(message.ToolCallsJSON) > 128<<10 || (message.ToolCallsJSON != "" && !json.Valid([]byte(message.ToolCallsJSON))) {
				return errors.New("invalid backup chat message")
			}
			totalSize += len(message.Content) + len(message.ToolCallsJSON)
			if totalSize > 2<<20 {
				return errors.New("invalid backup chat history size")
			}
			createdAt := message.CreatedAt
			if createdAt == "" {
				createdAt = now
			}
			if _, err := time.Parse(time.RFC3339Nano, createdAt); err != nil {
				return errors.New("invalid backup chat message time")
			}
			messageID := fmt.Sprintf("%s-msg-%d", sessionID, messageIndex)
			if _, err := tx.ExecContext(ctx, `INSERT INTO chat_messages (id, session_id, user_id, role, content, timestamp, tool_calls_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, messageID, sessionID, userID, message.Role, message.Content, message.Timestamp, message.ToolCallsJSON, createdAt); err != nil {
				return fmt.Errorf("restore chat message: %w", err)
			}
		}
	}
	for _, isin := range backup.BTPStarred {
		isin = strings.ToUpper(strings.TrimSpace(isin))
		if len(isin) != 12 {
			return errors.New("invalid starred BTP ISIN")
		}
		if _, err := tx.ExecContext(ctx, `INSERT INTO btp_starred (user_id, isin, created_at) VALUES (?, ?, ?)`, userID, isin, now); err != nil {
			return fmt.Errorf("restore starred BTP: %w", err)
		}
	}
	for _, isin := range backup.InstrumentStarred {
		isin = strings.ToUpper(strings.TrimSpace(isin))
		if !portfolio.ValidISIN(isin) {
			return errors.New("invalid starred instrument ISIN")
		}
		if _, err := tx.ExecContext(ctx, `INSERT INTO instrument_starred (user_id, isin, created_at) VALUES (?, ?, ?)`, userID, isin, now); err != nil {
			return fmt.Errorf("restore starred instrument: %w", err)
		}
	}

	// Upsert profile.
	if restoredProfile != nil {
		p := restoredProfile
		hideBalances := 0
		if p.HideBalances {
			hideBalances = 1
		}
		showFire := 0
		if p.ShowFireCalculator {
			showFire = 1
		}
		enableBtpRanks := 0
		if p.EnableBtpRanks {
			enableBtpRanks = 1
		}
		if _, err := tx.ExecContext(ctx, `
			INSERT INTO user_profiles (user_id, theme, preferred_currency, monthly_expenses_minor,
			                           reserve_months, hide_balances, emergency_goal_minor,
			                           fire_expenses_minor, instrument_columns_json, show_fire_calculator,
			                           enable_btp_ranks, active_tab, ai_settings_json, draft_portfolios_json,
			                           user_description)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT(user_id) DO UPDATE SET
			  theme=excluded.theme, preferred_currency=excluded.preferred_currency,
			  monthly_expenses_minor=excluded.monthly_expenses_minor, reserve_months=excluded.reserve_months,
			  hide_balances=excluded.hide_balances, emergency_goal_minor=excluded.emergency_goal_minor,
			  fire_expenses_minor=excluded.fire_expenses_minor,
			  instrument_columns_json=excluded.instrument_columns_json,
			  show_fire_calculator=excluded.show_fire_calculator,
			  enable_btp_ranks=excluded.enable_btp_ranks, active_tab=excluded.active_tab,
			  ai_settings_json=excluded.ai_settings_json,
			  draft_portfolios_json=excluded.draft_portfolios_json,
			  user_description=excluded.user_description`,
			userID, p.Theme, p.PreferredCurrency, p.MonthlyExpensesMinor, p.ReserveMonths,
			hideBalances, p.EmergencyGoalMinor, p.FireExpensesMinor, p.InstrumentColumnsJSON, showFire,
			enableBtpRanks, p.ActiveTab, p.AISettingsJSON, p.DraftPortfoliosJSON, p.UserDescription); err != nil {
			return fmt.Errorf("upsert profile: %w", err)
		}
	}

	return tx.Commit()
}
