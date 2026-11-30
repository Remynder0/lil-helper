import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { AppHeader } from '../components/AppHeader';
import { ProfileDropdownMenu } from '../components/profile/ProfileDropdownMenu';
import { ToastProvider } from '../components/Toast';
import { ParsedGameContext } from '../services/logs/logWatcher';

const mockGameContext: ParsedGameContext = {
  state: 'hideout',
  stateLabel: 'In Hideout',
  playerName: 'Player1',
  playerSlot: null,
  myHeroName: 'Infernus',
  myHeroId: 1,
  assignedLane: null,
  detectedHeroIds: [],
  mapName: 'citadel',
  matchId: null,
  lastUpdated: new Date().toISOString(),
};

const mockProfile = {
  accountId: 98765432,
  personaName: 'DeadlockAgent',
  avatarUrl: 'https://example.com/avatar.png',
  profileUrl: 'https://steamcommunity.com/id/test',
  lastSyncedAt: new Date().toISOString(),
};

describe('AppHeader Navigation & Layout', () => {
  beforeEach(() => {
    (window as any).__TAURI_INTERNALS__ = {};
  });

  afterEach(() => {
    cleanup();
    delete (window as any).__TAURI_INTERNALS__;
  });

  it('renders centered navigation section buttons for History, Analytics, and Draft Assistant in desktop mode', () => {
    render(
      <ToastProvider>
        <AppHeader
          gameContext={mockGameContext}
          profile={mockProfile}
          isSyncing={false}
          cooldownRemaining={0}
          onSync={vi.fn()}
          onDisconnect={vi.fn()}
        />
      </ToastProvider>
    );

    const nav = screen.getByRole('navigation', { name: /Sections principales/i });
    expect(nav).toBeDefined();
    expect(nav.className).toContain('md:absolute');
    expect(nav.className).toContain('md:left-1/2');

    expect(screen.getByRole('button', { name: /History/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /Analytics/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /Draft Assistant/i })).toBeDefined();
  });

  it('hides Draft Assistant, live state badge, and Steam login in web mode', () => {
    delete (window as any).__TAURI_INTERNALS__;
    render(
      <ToastProvider>
        <AppHeader
          gameContext={{ ...mockGameContext, state: 'in_game', stateLabel: 'IN GAME' }}
          profile={null}
          isSyncing={false}
          cooldownRemaining={0}
          onSync={vi.fn()}
          onDisconnect={vi.fn()}
        />
      </ToastProvider>
    );

    expect(screen.getByRole('button', { name: /History/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /Analytics/i })).toBeDefined();
    expect(screen.queryByRole('button', { name: /Draft Assistant/i })).toBeNull();
    expect(screen.queryByText(/IN GAME/i)).toBeNull();
    expect(screen.getByRole('button', { name: /Search profile/i })).toBeDefined();
    expect(screen.queryByRole('button', { name: /connect \?/i })).toBeNull();
  });

  it('renders stats pill as base format with hover indicators for account matches and account winrate', () => {
    render(
      <ToastProvider>
        <AppHeader
          gameContext={mockGameContext}
          profile={mockProfile}
          isSyncing={false}
          cooldownRemaining={0}
          onSync={vi.fn()}
          onDisconnect={vi.fn()}
        />
      </ToastProvider>
    );

    const matchesPill = screen.getByTitle('account matches');
    expect(matchesPill).toBeDefined();
    expect(matchesPill.textContent).toContain('account matches');

    const winratePill = screen.getByTitle('account winrate');
    expect(winratePill).toBeDefined();
    expect(winratePill.textContent).toContain('account winrate');
  });
});

describe('ProfileDropdownMenu Refresh Button', () => {
  it('renders refresh button with icon and no static text when idle', () => {
    render(
      <ToastProvider>
        <ProfileDropdownMenu
          profile={mockProfile}
          isSyncing={false}
          cooldownRemaining={0}
          onSync={vi.fn()}
          onDisconnect={vi.fn()}
        />
      </ToastProvider>
    );

    const refreshBtn = screen.getByRole('button', { name: /Refresh & sync matches/i });
    expect(refreshBtn).toBeDefined();
    expect(refreshBtn.textContent).toBe('');
    expect(screen.queryByText(/Refresh/i)).toBeNull();
  });

  it('displays only the countdown timer when cooldown is active', () => {
    render(
      <ToastProvider>
        <ProfileDropdownMenu
          profile={mockProfile}
          isSyncing={false}
          cooldownRemaining={105} // 1m 45s
          onSync={vi.fn()}
          onDisconnect={vi.fn()}
        />
      </ToastProvider>
    );

    const refreshBtn = screen.getByRole('button', { name: /Cooldown active/i });
    expect(refreshBtn).toBeDefined();
    expect(screen.getByText('1:45')).toBeDefined();
    expect(screen.queryByText(/Refresh/i)).toBeNull();
  });
});
