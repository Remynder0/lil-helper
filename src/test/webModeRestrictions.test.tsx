import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act } from '@testing-library/react';
import { ProfileConnectModal } from '../components/profile/ProfileConnectModal';
import { ProfileDropdownMenu } from '../components/profile/ProfileDropdownMenu';
import { ToastProvider } from '../components/Toast';
import App from '../App';
import * as deadlockApi from '../services/api/deadlockApi';

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn().mockResolvedValue(null),
}));

describe('Desktop vs Web feature differentiation', () => {
  beforeEach(() => {
    delete (window as any).__TAURI_INTERNALS__;
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
    delete (window as any).__TAURI_INTERNALS__;
  });

  describe('ProfileConnectModal', () => {
    it('disables Steam OAuth login in web mode and allows searching & viewing an account', async () => {
      const searchSpy = vi.spyOn(deadlockApi, 'searchSteamProfiles').mockResolvedValue([
        {
          account_id: 123456789,
          personaname: 'WebViewer',
          avatar: '',
          profileurl: 'https://steamcommunity.com/profiles/123456789',
        },
      ]);
      const onConnect = vi.fn();
      const onClose = vi.fn();

      render(
        <ProfileConnectModal
          isOpen={true}
          onClose={onClose}
          currentProfile={null}
          onConnect={onConnect}
          onDisconnect={vi.fn()}
        />
      );

      expect(screen.getByText(/Search Steam Profile/i)).toBeDefined();
      expect(screen.queryByRole('button', { name: /connect \?/i })).toBeNull();

      const input = screen.getByPlaceholderText(/Enter nickname, Friend Code/i);
      await act(async () => {
        fireEvent.change(input, { target: { value: 'WebViewer' } });
      });
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /^Search$/i }));
      });

      expect(searchSpy).toHaveBeenCalledWith('WebViewer');
      expect(screen.getByText('WebViewer')).toBeDefined();

      const viewButton = screen.getByRole('button', { name: /^View$/i });
      await act(async () => {
        fireEvent.click(viewButton);
      });

      expect(onConnect).toHaveBeenCalledWith(
        expect.objectContaining({
          accountId: 123456789,
          personaName: 'WebViewer',
        })
      );
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('renders Steam OAuth login button in desktop mode', () => {
      (window as any).__TAURI_INTERNALS__ = {};

      render(
        <ProfileConnectModal
          isOpen={true}
          onClose={vi.fn()}
          currentProfile={null}
          onConnect={vi.fn()}
          onDisconnect={vi.fn()}
        />
      );

      expect(screen.getByText(/Connect Steam Profile/i)).toBeDefined();
      expect(screen.getByRole('button', { name: /connect \?/i })).toBeDefined();
    });
  });

  describe('ProfileDropdownMenu', () => {
    it('hides Settings option in web mode', async () => {
      render(
        <ToastProvider>
          <ProfileDropdownMenu
            profile={{
              accountId: 42,
              personaName: 'WebUser',
              avatarUrl: '',
              profileUrl: '',
              lastSyncedAt: new Date().toISOString(),
            }}
            isSyncing={false}
            cooldownRemaining={0}
            onSync={vi.fn()}
            onDisconnect={vi.fn()}
          />
        </ToastProvider>
      );

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /WebUser/i }));
      });

      expect(screen.queryByText(/^Settings$/i)).toBeNull();
      expect(screen.queryByText(/Import Match by ID/i)).toBeNull();
      expect(screen.getByText(/Switch Profile/i)).toBeDefined();
    });
  });

  describe('HideoutSplashQuote visibility in App', () => {
    it('hides the hero hideout quote in web mode', () => {
      render(<App />);
      expect(screen.queryByTestId('hideout-splash-quote')).toBeNull();
    });

    it('renders the hero hideout quote in desktop mode', () => {
      (window as any).__TAURI_INTERNALS__ = {};
      render(<App />);
      expect(screen.getByTestId('hideout-splash-quote')).toBeDefined();
    });
  });
});
