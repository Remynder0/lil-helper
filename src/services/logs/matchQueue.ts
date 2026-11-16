import {
  getTrackedPendingMatches,
  saveTrackedPendingMatch,
  removeTrackedPendingMatch,
} from '../storage/storage';
import { isSeason2Match } from '../ranked/seasonConfig';

export type QueueMatchStatus = 'pending' | 'syncing' | 'synced' | 'failed' | 'not_ranked';

export interface QueuedMatch {
  matchId: number;
  detectedAt: number;
  heroId?: number | null;
  heroName?: string | null;
  status: QueueMatchStatus;
  lastAttempt?: number;
  attempts: number;
  message?: string;
  source?: 'log' | 'manual';
}

const STORAGE_KEY = 'deadlock_rich_match_queue_v1';

type QueueListener = (queue: QueuedMatch[]) => void;
const listeners = new Set<QueueListener>();

let memoryQueue: QueuedMatch[] = (() => {
  let list: QueuedMatch[] = [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        list = parsed;
      }
    }
  } catch {
    // Ignore parse error
  }

  // Fallback: seed from basic tracked pending matches
  if (list.length === 0) {
    const basic = getTrackedPendingMatches();
    if (basic.length > 0) {
      list = basic.map((item) => ({
        matchId: item.matchId,
        detectedAt: item.detectedAt,
        heroId: item.heroId,
        heroName: item.heroName,
        status: 'pending',
        attempts: 0,
        source: item.source || 'manual',
      }));
    }
  }

  return list;
})();

function notify(): void {
  const current = [...memoryQueue];
  listeners.forEach((fn) => {
    try {
      fn(current);
    } catch (e) {
      console.error('Error in QueueListener:', e);
    }
  });
}

function persist(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(memoryQueue));
  } catch {
    // Storage quota
  }
}

export function getMatchQueue(): QueuedMatch[] {
  return [...memoryQueue];
}

export function addMatchToQueue(
  matchId: number,
  detectedAt = Date.now(),
  heroId?: number | null,
  heroName?: string | null,
  source: 'log' | 'manual' = 'manual'
): QueuedMatch {
  if (isSeason2Match({ matchId, date: detectedAt })) {
    const existing = memoryQueue.find((m) => m.matchId === matchId);
    if (existing) {
      removeMatchFromQueue(matchId);
    }
    return {
      matchId,
      detectedAt,
      heroId,
      heroName,
      status: 'failed',
      attempts: 0,
      source,
      message: 'Season 2 match recording is temporarily blocked.',
    };
  }

  const existing = memoryQueue.find((m) => m.matchId === matchId);
  if (existing) {
    if (heroId && !existing.heroId) {
      existing.heroId = heroId;
      existing.heroName = heroName;
    }
    if (detectedAt) {
      existing.detectedAt = detectedAt;
    }
    if (source) {
      existing.source = source;
    }
    if (existing.status === 'synced') {
      existing.status = 'pending';
    }
    saveTrackedPendingMatch(
      matchId,
      existing.detectedAt,
      existing.heroId,
      existing.heroName,
      existing.source
    );
    persist();
    notify();
    return existing;
  }

  const newEntry: QueuedMatch = {
    matchId,
    detectedAt,
    heroId,
    heroName,
    status: 'pending',
    attempts: 0,
    source,
  };

  memoryQueue = [newEntry, ...memoryQueue];
  saveTrackedPendingMatch(matchId, detectedAt, heroId, heroName, source);
  persist();
  notify();
  return newEntry;
}

export function updateQueuedMatchDate(matchId: number, detectedAt: number): void {
  const item = memoryQueue.find((m) => m.matchId === matchId);
  if (item) {
    item.detectedAt = detectedAt;
    saveTrackedPendingMatch(matchId, detectedAt, item.heroId, item.heroName, item.source);
    persist();
    notify();
  }
}

export function updateQueuedMatchStatus(
  matchId: number,
  status: QueueMatchStatus,
  message?: string,
  incrementAttempt = false
): void {
  const item = memoryQueue.find((m) => m.matchId === matchId);
  if (item) {
    item.status = status;
    item.lastAttempt = Date.now();
    if (incrementAttempt) {
      item.attempts += 1;
    }
    if (message !== undefined) {
      item.message = message;
    }
    if (status === 'synced' || status === 'not_ranked') {
      removeTrackedPendingMatch(matchId);
    }
    persist();
    notify();
  }
}

export function removeMatchFromQueue(matchId: number): void {
  memoryQueue = memoryQueue.filter((m) => m.matchId !== matchId);
  removeTrackedPendingMatch(matchId);
  persist();
  notify();
}

export function clearFinishedMatches(): void {
  // Clear any that are synced, not_ranked, or failed
  const finishedIds = memoryQueue
    .filter((m) => m.status === 'synced' || m.status === 'not_ranked' || m.status === 'failed')
    .map((m) => m.matchId);
  finishedIds.forEach((id) => removeTrackedPendingMatch(id));
  memoryQueue = memoryQueue.filter((m) => m.status === 'pending' || m.status === 'syncing');
  persist();
  notify();
}

export function clearEntireMatchQueue(): void {
  memoryQueue.forEach((m) => removeTrackedPendingMatch(m.matchId));
  memoryQueue = [];
  persist();
  notify();
}

export function subscribeToMatchQueue(callback: QueueListener): () => void {
  listeners.add(callback);
  callback([...memoryQueue]);
  return () => {
    listeners.delete(callback);
  };
}

/**
 * Formate un timestamp sous forme de durée écoulée en jour / heure / minute :
 * - >= 1 jour : "Xj Yh Zm" (ex: "7j 2h 15m")
 * - >= 1 heure : "Xh Ym" (ex: "3h 45m")
 * - < 1 heure : "Xm" (ex: "12m")
 * - < 1 minute : "< 1m"
 */
export function formatDurationDHM(timestampMs?: number | null): string {
  if (!timestampMs || isNaN(timestampMs)) return 'Unknown';
  const diffMs = Math.max(0, Date.now() - timestampMs);
  const totalMinutes = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMinutes / (24 * 60));
  const hours = Math.floor((totalMinutes % (24 * 60)) / 60);
  const minutes = totalMinutes % 60;

  if (days > 0) {
    if (hours > 0) {
      return `${days}d ${hours}h ${minutes}m`;
    }
    return `${days}d ${minutes}m`;
  }
  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  if (minutes > 0) {
    return `${minutes}m`;
  }
  return '< 1m';
}

export const FIVE_HOURS_MS = 5 * 60 * 60 * 1000;

/**
 * Un match est considéré bloqué s'il a été détecté il y a plus de 5h
 * et n'a jamais été synchronisé avec succès.
 */
export function isMatchBlocked(match: QueuedMatch, now = Date.now()): boolean {
  return match.status !== 'synced' && (now - match.detectedAt >= FIVE_HOURS_MS);
}

