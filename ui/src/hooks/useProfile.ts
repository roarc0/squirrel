import { useState, useEffect } from 'react';
import { notifications } from '@mantine/notifications';
import { errorMessage } from '../utils/errorMessage';
import { profileClient, starInstrument } from '../api';
import { setHideBalancesState } from '../utils/format';
import { getActiveUserKey } from '../auth';
import { resolveUserTheme, saveUserThemeLocally } from '../utils/userTheme';

export type UserProfile = {
  theme: string;
  preferred_currency: string;
  monthly_expenses_minor: number;
  reserve_months: number;
  hide_balances: boolean;
  emergency_goal_minor: number;
  fire_expenses_minor: number;
  instrument_columns_json: string;
  show_fire_calculator: boolean;
  enable_btp_ranks: boolean;
  active_tab: string;
  ai_settings_json: string;
  draft_portfolios_json: string;
  user_description: string;
  starred_instruments: string[];
  starred_btps: string[];
};

const DEFAULTS: UserProfile = {
  theme: '',
  preferred_currency: '',
  monthly_expenses_minor: 0,
  reserve_months: 6,
  hide_balances: false,
  emergency_goal_minor: 0,
  fire_expenses_minor: 2_400_000,   // €24,000/yr
  instrument_columns_json: '',
  show_fire_calculator: false,
  enable_btp_ranks: false,
  active_tab: 'overview',
  ai_settings_json: '',
  draft_portfolios_json: '',
  user_description: '',
  starred_instruments: [],
  starred_btps: [],
};

export type ProfileSyncStatus = 'idle' | 'saving' | 'saved' | 'error';

let _profile: UserProfile = { ...DEFAULTS };
let _loaded = false;
let generation = 0;
const pendingStars = new Set<string>();
let pending: Partial<UserProfile> = {};
let saving: Promise<void> | undefined;
let _syncStatus: ProfileSyncStatus = 'idle';
let _syncError = '';
const _listeners = new Set<() => void>();

function notify() {
  _listeners.forEach(fn => fn());
}

export async function loadProfile(): Promise<void> {
  if (_loaded) return;
  const session = ++generation;
  const userKey = getActiveUserKey();
  try {
    const res = await profileClient.getProfile({});
    if (session !== generation) return;
    const p = res.profile;
    if (!p) throw new Error('empty profile');
    const resolvedTheme = resolveUserTheme(p.theme, userKey);
    const themeStr = `${resolvedTheme.scheme}:${resolvedTheme.accent}`;
    _profile = {
      theme: p.theme || themeStr,
      preferred_currency: p.preferredCurrency ?? '',
      monthly_expenses_minor: Number(p.monthlyExpensesMinor ?? 0),
      reserve_months: Number(p.reserveMonths ?? 6) || 6,
      hide_balances: Boolean(p.hideBalances),
      emergency_goal_minor: Number(p.emergencyGoalMinor ?? 0),
      fire_expenses_minor: Number(p.fireExpensesMinor ?? 0) || 2_400_000,
      instrument_columns_json: p.instrumentColumnsJson ?? '',
      show_fire_calculator: Boolean(p.showFireCalculator),
      enable_btp_ranks: Boolean(p.enableBtpRanks),
      active_tab: p.activeTab ?? 'overview',
      ai_settings_json: p.aiSettingsJson ?? '',
      draft_portfolios_json: p.draftPortfoliosJson ?? '',
      user_description: p.userDescription ?? '',
      starred_instruments: p.starredInstruments ?? [],
      starred_btps: p.starredBtps ?? [],
    };
    saveUserThemeLocally(userKey, resolvedTheme.scheme, resolvedTheme.accent);
  } catch (cause) {
    if (session !== generation) return;
    _syncStatus = 'error';
    _syncError = cause instanceof Error ? cause.message : String(cause);
    notify();
    throw cause;
  }
  _loaded = true;
  _syncStatus = 'saved';
  setHideBalancesState(_profile.hide_balances);
  notify();
}

let _saveTimer: ReturnType<typeof setTimeout> | undefined;

async function savePending(session: number) {
  while (session === generation && Object.keys(pending).length) {
    const patch = pending;
    pending = {};
    _syncStatus = 'saving';
    _syncError = '';
    notify();
    try {
      await profileClient.updateProfile({ profile: {
        theme: patch.theme,
        preferredCurrency: patch.preferred_currency,
        monthlyExpensesMinor: patch.monthly_expenses_minor === undefined ? undefined : BigInt(Math.round(patch.monthly_expenses_minor)),
        reserveMonths: patch.reserve_months,
        hideBalances: patch.hide_balances,
        emergencyGoalMinor: patch.emergency_goal_minor === undefined ? undefined : BigInt(Math.round(patch.emergency_goal_minor)),
        fireExpensesMinor: patch.fire_expenses_minor === undefined ? undefined : BigInt(Math.round(patch.fire_expenses_minor)),
        instrumentColumnsJson: patch.instrument_columns_json,
        showFireCalculator: patch.show_fire_calculator,
        enableBtpRanks: patch.enable_btp_ranks,
        activeTab: patch.active_tab,
        aiSettingsJson: patch.ai_settings_json,
        draftPortfoliosJson: patch.draft_portfolios_json,
        userDescription: patch.user_description,
      }});
      if (session === generation && (patch.monthly_expenses_minor !== undefined || patch.reserve_months !== undefined || patch.emergency_goal_minor !== undefined)) {
        window.dispatchEvent(new Event('reserveChanged'));
      }
    } catch (cause) {
      if (session !== generation) return;
      pending = { ...patch, ...pending };
      _syncStatus = 'error';
      _syncError = cause instanceof Error ? cause.message : String(cause);
      notify();
      notifications.show({ color: 'red', title: 'Profile was not saved', message: _syncError });
      return;
    }
  }
  if (session === generation) {
    _syncStatus = 'saved';
    notify();
  }
}

export async function flushProfile(): Promise<boolean> {
  clearTimeout(_saveTimer);
  _saveTimer = undefined;
  if (!_loaded) return true;
  const session = generation;
  saving ??= savePending(session).finally(() => {
    if (session === generation) saving = undefined;
  });
  await saving;
  return generation === session && _syncStatus === 'saved';
}

export function resetProfile(): void {
  generation++;
  pendingStars.clear();
  pending = {};
  saving = undefined;
  clearTimeout(_saveTimer);
  _saveTimer = undefined;
  _profile = { ...DEFAULTS };
  _loaded = false;
  _syncStatus = 'idle';
  _syncError = '';
  setHideBalancesState(false);
  notify();
}

export function updateProfile(patch: Partial<UserProfile>): void {
  if (!_loaded) return;
  pending = { ...pending, ...patch };
  _profile = { ..._profile, ...patch };
  _syncStatus = 'saving';
  if (patch.hide_balances !== undefined) setHideBalancesState(patch.hide_balances);
  notify();
  clearTimeout(_saveTimer);
  _saveTimer = setTimeout(() => {
    _saveTimer = undefined;
    void flushProfile();
  }, 600);
}

export function getProfile(): UserProfile {
  return _profile;
}

export function isProfileLoaded(): boolean {
  return _loaded;
}

export function useProfile(): [UserProfile, (patch: Partial<UserProfile>) => void] {
  const [, rerender] = useState(0);
  useEffect(() => {
    const fn = () => rerender(n => n + 1);
    _listeners.add(fn);
    return () => { _listeners.delete(fn); };
  }, []);
  return [_profile, updateProfile];
}

export function useProfileSyncStatus(): { status: ProfileSyncStatus; error: string; retry: () => void } {
  const [, rerender] = useState(0);
  useEffect(() => {
    const fn = () => rerender(n => n + 1);
    _listeners.add(fn);
    return () => { _listeners.delete(fn); };
  }, []);
  return {
    status: _syncStatus,
    error: _syncError,
    retry: () => void flushProfile(),
  };
}

export function savingInstrumentStar(isin: string) {
  return pendingStars.has(isin.toUpperCase());
}

export async function toggleInstrumentStar(isin: string) {
  const key = isin.toUpperCase();
  if (!_loaded || pendingStars.has(key)) return;
  const session = generation;
  const starred = !_profile.starred_instruments.includes(key);
  pendingStars.add(key);
  setInstrumentStarredInProfile(key, starred);
  try {
    await starInstrument(key, starred);
  } catch (cause) {
    if (session !== generation) return;
    setInstrumentStarredInProfile(key, !starred);
    notifications.show({ color: 'red', title: 'Failed to update star', message: errorMessage(cause) });
  } finally {
    if (session === generation) {
      pendingStars.delete(key);
      notify();
    }
  }
}

export function isBtpStarred(isin: string): boolean {
  return _profile.starred_btps.includes(isin.toUpperCase());
}

function setInstrumentStarredInProfile(isin: string, starred: boolean): void {
  const norm = isin.toUpperCase();
  const next = starred
    ? Array.from(new Set([..._profile.starred_instruments, norm]))
    : _profile.starred_instruments.filter(x => x !== norm);
  _profile = { ..._profile, starred_instruments: next };
  notify();
}

export function setBtpStarredInProfile(isin: string, starred: boolean): void {
  const norm = isin.toUpperCase();
  const next = starred
    ? Array.from(new Set([..._profile.starred_btps, norm]))
    : _profile.starred_btps.filter(x => x !== norm);
  _profile = { ..._profile, starred_btps: next };
  notify();
}
