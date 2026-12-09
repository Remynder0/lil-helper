import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act } from '@testing-library/react';
import { SettingsView } from '../components/settings/SettingsView';
import { ToastProvider } from '../components/Toast';
import {
  DEFAULT_SETTINGS,
  loadUserSettings,
  resetUserSettings,
  saveUserSettings,
} from '../services/storage/userSettings';
import * as logWatcher from '../services/logs/logWatcher';

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(),
}));

describe('userSettings persistence & SettingsView', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  describe('userSettings service', () => {
    it('returns default values when nothing is stored', () => {
      const settings = loadUserSettings();
      expect(settings).toEqual(DEFAULT_SETTINGS);
    });

    it('persists partial updates, dispatches update event, and syncs deadlock_custom_log_path', () => {
      const listener = vi.fn();
      window.addEventListener('deadlock_settings_updated', listener);

      try {
        const updated = saveUserSettings({
          shieldDisplayMode: 'tooltip',
          vialDisplayMode: 'classic',
          draftMode: 'manual',
          autoNavigateToDraft: false,
          customLogPath: '  D:\\Games\\Deadlock\\console.log  ',
        });

        expect(updated.shieldDisplayMode).toBe('tooltip');
        expect(updated.vialDisplayMode).toBe('classic');
        expect(updated.draftMode).toBe('manual');
        expect(updated.autoNavigateToDraft).toBe(false);
        expect(updated.customLogPath).toBe('D:\\Games\\Deadlock\\console.log');
        expect(localStorage.getItem('deadlock_custom_log_path')).toBe(
          'D:\\Games\\Deadlock\\console.log'
        );
        expect(loadUserSettings()).toEqual(updated);
        expect(listener).toHaveBeenCalledTimes(1);

        // Clearing customLogPath removes legacy mirror key
        saveUserSettings({ customLogPath: '' });
        expect(localStorage.getItem('deadlock_custom_log_path')).toBeNull();
      } finally {
        window.removeEventListener('deadlock_settings_updated', listener);
      }
    });

    it('clamps toastDurationMs within [2000, 8000] bounds', () => {
      expect(saveUserSettings({ toastDurationMs: 500 }).toastDurationMs).toBe(2000);
      expect(saveUserSettings({ toastDurationMs: 25000 }).toastDurationMs).toBe(8000);
      expect(saveUserSettings({ toastDurationMs: Number.NaN }).toastDurationMs).toBe(
        DEFAULT_SETTINGS.toastDurationMs
      );
    });

    it('resets all settings to defaults and clears custom log path', () => {
      saveUserSettings({
        shieldDisplayMode: 'tooltip',
        vialDisplayMode: 'classic',
        draftMode: 'manual',
        autoNavigateToDraft: false,
        toastDurationMs: 7000,
        customLogPath: 'D:\\Deadlock\\console.log',
      });

      const reset = resetUserSettings();
      expect(reset).toEqual(DEFAULT_SETTINGS);
      expect(loadUserSettings()).toEqual(DEFAULT_SETTINGS);
      expect(localStorage.getItem('deadlock_custom_log_path')).toBeNull();
    });
  });

  describe('SettingsView component', () => {
    const renderSettings = (overrides?: {
      onExport?: () => void;
      onTriggerImportFile?: () => void;
    }) => {
      const onExport = overrides?.onExport ?? vi.fn();
      const onTriggerImportFile = overrides?.onTriggerImportFile ?? vi.fn();
      render(
        <ToastProvider>
          <SettingsView onExport={onExport} onTriggerImportFile={onTriggerImportFile} />
        </ToastProvider>
      );
      return { onExport, onTriggerImportFile };
    };

    it('renders all 6 configurable settings and updates preferences on interaction', async () => {
      renderSettings();

      expect(screen.getByText('Ranked Shield Display')).toBeDefined();
      expect(screen.getByText('Lane Vial Style')).toBeDefined();
      expect(screen.getByText('Notification Duration')).toBeDefined();
      expect(screen.getByText('Default Draft Mode')).toBeDefined();
      expect(screen.getByText('Auto-Navigate to Draft')).toBeDefined();
      expect(screen.getByLabelText('Deadlock Console Log Path')).toBeDefined();

      // Switch shield mode -> Tooltip
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Tooltip' }));
      });
      expect(loadUserSettings().shieldDisplayMode).toBe('tooltip');
      expect(screen.getByRole('button', { name: 'Tooltip' }).getAttribute('aria-pressed')).toBe(
        'true'
      );

      // Switch vial style -> Classic
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Classic' }));
      });
      expect(loadUserSettings().vialDisplayMode).toBe('classic');

      // Switch draft mode -> Manual
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Manual' }));
      });
      expect(loadUserSettings().draftMode).toBe('manual');

      // Toggle Auto-Navigate switch off
      const autoNavSwitch = screen.getByRole('switch', { name: 'Auto-Navigate to Draft' });
      expect(autoNavSwitch.getAttribute('aria-checked')).toBe('true');
      await act(async () => {
        fireEvent.click(autoNavSwitch);
      });
      expect(loadUserSettings().autoNavigateToDraft).toBe(false);
      expect(autoNavSwitch.getAttribute('aria-checked')).toBe('false');

      // Adjust Notification Duration slider -> 6500ms (6.5s)
      const slider = screen.getByLabelText('Notification Duration') as HTMLInputElement;
      await act(async () => {
        fireEvent.change(slider, { target: { value: '6500' } });
      });
      expect(loadUserSettings().toastDurationMs).toBe(6500);
      expect(screen.getByText('6.5s')).toBeDefined();
    });

    it('saves custom log path, supports Auto-Detect, and resets all settings to defaults', async () => {
      const detectSpy = vi
        .spyOn(logWatcher, 'detectDeadlockLogPath')
        .mockResolvedValue('E:\\SteamLibrary\\Deadlock\\console.log');

      renderSettings();

      const input = screen.getByLabelText('Deadlock Console Log Path') as HTMLInputElement;
      await act(async () => {
        fireEvent.change(input, { target: { value: 'D:\\Custom\\console.log' } });
      });
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Save Path/i }));
      });
      expect(loadUserSettings().customLogPath).toBe('D:\\Custom\\console.log');

      // Auto-detect
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Auto-Detect/i }));
      });
      expect(detectSpy).toHaveBeenCalledTimes(1);
      expect(loadUserSettings().customLogPath).toBe('E:\\SteamLibrary\\Deadlock\\console.log');
      expect(input.value).toBe('E:\\SteamLibrary\\Deadlock\\console.log');

      // Reset to defaults
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Reset to Defaults/i }));
      });
      expect(loadUserSettings()).toEqual(DEFAULT_SETTINGS);
      expect(input.value).toBe('');
    });

    it('renders Data & Backup section and triggers export and import callbacks', async () => {
      const onExport = vi.fn();
      const onTriggerImportFile = vi.fn();
      renderSettings({ onExport, onTriggerImportFile });

      expect(screen.getByText(/Data & Backup/i)).toBeDefined();

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Export Matches \(JSON\)/i }));
        fireEvent.click(screen.getByRole('button', { name: /Import Matches \(JSON\)/i }));
      });

      expect(onExport).toHaveBeenCalledTimes(1);
      expect(onTriggerImportFile).toHaveBeenCalledTimes(1);
    });
  });
});
