/**
 * User preferences and display settings service.
 * Persisted in localStorage and synced with Tauri backend app settings.
 */

import { saveAppSettings } from './storage';
import { API_AND_TELEMETRY_CONFIG } from '../../config';

export type ShieldDisplayMode = 'badges' | 'tooltip';
export type DraftMode = 'ocr' | 'manual';
export type VialDisplayMode = 'echarts' | 'classic';

export const DEFAULT_DEADLOCK_LOG_PATH =
  'C:\\Program Files (x86)\\Steam\\steamapps\\common\\Deadlock\\game\\citadel\\console.log';

export const TOAST_DURATION_BOUNDS = {
  min: 2000,
  max: 8000,
  step: 500,
} as const;

export interface UserSettings {
  /**
   * Shield display style on the ranked progression chart:
   * - 'badges': floating badges above chart nodes
   * - 'tooltip': shield indicator inside hover tooltip only
   */
  shieldDisplayMode: ShieldDisplayMode;
  /**
   * Lane performance vials display style:
   * - 'echarts': animated liquid waves with Deadlock district themes
   * - 'classic': calibrated flat SVG alchemical vial gauge
   */
  vialDisplayMode: VialDisplayMode;
  /**
   * Draft Assistant mode:
   * - 'ocr': automatic OCR screen capture and live game log sync
   * - 'manual': sandbox mode to manually build compositions
   */
  draftMode: DraftMode;
  /**
   * Automatically switch to the Draft Assistant tab when entering draft phase.
   */
  autoNavigateToDraft: boolean;
  /**
   * Auto-dismiss duration (in milliseconds) for toast notifications.
   */
  toastDurationMs: number;
  /**
   * Custom path to Deadlock's console.log file (empty string = default/auto-detected).
   */
  customLogPath: string;
}

const SETTINGS_KEY = 'deadlock_user_settings_v1';
const CUSTOM_LOG_PATH_KEY = 'deadlock_custom_log_path';

export const DEFAULT_SETTINGS: UserSettings = {
  shieldDisplayMode: 'badges',
  vialDisplayMode: 'echarts',
  draftMode: 'ocr',
  autoNavigateToDraft: true,
  toastDurationMs: API_AND_TELEMETRY_CONFIG.DEFAULT_TOAST_AUTO_DISMISS_DURATION_MS,
  customLogPath: '',
};

function clampToastDuration(ms: unknown): number {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) {
    return DEFAULT_SETTINGS.toastDurationMs;
  }
  return Math.min(TOAST_DURATION_BOUNDS.max, Math.max(TOAST_DURATION_BOUNDS.min, Math.round(ms)));
}

export function loadUserSettings(): UserSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<UserSettings>) : {};
    const merged: UserSettings = { ...DEFAULT_SETTINGS, ...parsed };
    const fallbackLogPath = localStorage.getItem(CUSTOM_LOG_PATH_KEY) || '';
    const customLogPath =
      typeof parsed.customLogPath === 'string' && parsed.customLogPath.trim()
        ? parsed.customLogPath.trim()
        : fallbackLogPath;

    return {
      ...merged,
      vialDisplayMode: merged.vialDisplayMode ?? 'echarts',
      toastDurationMs: clampToastDuration(merged.toastDurationMs),
      customLogPath,
    };
  } catch (err) {
    console.error('Failed to load user settings:', err);
    return {
      ...DEFAULT_SETTINGS,
      customLogPath: localStorage.getItem(CUSTOM_LOG_PATH_KEY) || '',
    };
  }
}

export function saveUserSettings(settings: Partial<UserSettings>): UserSettings {
  try {
    const current = loadUserSettings();
    const updated: UserSettings = {
      ...current,
      ...settings,
      vialDisplayMode: settings.vialDisplayMode ?? current.vialDisplayMode ?? 'echarts',
      toastDurationMs: clampToastDuration(
        settings.toastDurationMs !== undefined ? settings.toastDurationMs : current.toastDurationMs
      ),
    };

    if ('customLogPath' in settings) {
      updated.customLogPath = (settings.customLogPath ?? '').trim();
      if (updated.customLogPath) {
        localStorage.setItem(CUSTOM_LOG_PATH_KEY, updated.customLogPath);
      } else {
        localStorage.removeItem(CUSTOM_LOG_PATH_KEY);
      }
    }

    localStorage.setItem(SETTINGS_KEY, JSON.stringify(updated));
    window.dispatchEvent(new Event('deadlock_settings_updated'));
    saveAppSettings({
      settings: updated,
      customLogPath: updated.customLogPath || null,
    }).catch(console.error);
    return updated;
  } catch (err) {
    console.error('Failed to save user settings:', err);
    return DEFAULT_SETTINGS;
  }
}

export function resetUserSettings(): UserSettings {
  try {
    localStorage.removeItem(CUSTOM_LOG_PATH_KEY);
    const defaults: UserSettings = { ...DEFAULT_SETTINGS };
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(defaults));
    window.dispatchEvent(new Event('deadlock_settings_updated'));
    saveAppSettings({
      settings: defaults,
      customLogPath: null,
    }).catch(console.error);
    return defaults;
  } catch (err) {
    console.error('Failed to reset user settings:', err);
    return { ...DEFAULT_SETTINGS };
  }
}
