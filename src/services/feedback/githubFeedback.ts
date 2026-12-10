import { isTauriEnvironment } from '../storage/storage';
import { subscribeToApiLogs, ApiLogEntry } from '../api/apiLogger';
import { subscribeToOcrCaptures, OcrCaptureEntry } from '../ocr/ocrHistory';
import { subscribeToMatchQueue, QueuedMatch } from '../logs/matchQueue';
import { loadUserSettings } from '../storage/userSettings';
import { loadDraftSessionState } from '../storage/draftStorage';

export type FeedbackCategory = 'bug' | 'remark' | 'improvement';

export interface FeedbackContext {
  platform: 'Desktop' | 'Web Browser';
  activeTab: string;
  appVersion: string;
  viewport?: string;
  userAgent?: string;
}

export interface FeedbackDiagnosticLogs {
  apiRequests: {
    timestamp: string;
    method: string;
    url: string;
    endpoint: string;
    status: number;
    statusText: string;
    durationMs: number;
    success: boolean;
    summary: string;
    error?: string;
  }[];
  ocrScans: {
    timestamp: string;
    detectedSide?: string;
    allies: string[];
    enemies: string[];
    linesCount: number;
    matchedWordsCount: number;
    durationMs: number;
    statusLog: string[];
  }[];
  matchQueue: {
    matchId: number;
    status: string;
    source?: string;
    heroName?: string | null;
    heroId?: number | null;
    attempts: number;
    lastAttempt?: string;
    message?: string;
    detectedAt: string;
  }[];
  userSettings: {
    shieldDisplayMode: string;
    vialDisplayMode: string;
    draftMode: string;
    autoNavigateToDraft: boolean;
    toastDurationMs: number;
    hasCustomLogPath: boolean;
  };
  draftSession: {
    side: string;
    myHeroId: number | null;
    assignedLane: string;
    bannedHeroIds: (number | null)[];
    lanes: Record<string, { allies: (number | null)[]; enemies: (number | null)[] }>;
  };
}

export interface FeedbackPayload {
  category: FeedbackCategory;
  title: string;
  description: string;
  context: FeedbackContext;
  logs?: FeedbackDiagnosticLogs;
  website?: string;
}

export interface FeedbackSubmitResult {
  ok: boolean;
  mode: 'direct' | 'fallback';
  issueNumber?: number;
  issueUrl?: string;
  fallbackUrl?: string;
  error?: string;
}

const DEFAULT_GITHUB_REPO = 'Remynder0/lil-helper';
const DEFAULT_PUBLIC_APP_URL = 'https://lil-helper.vercel.app';

const CATEGORY_GITHUB_META: Record<FeedbackCategory, { label: string; prefix: string }> = {
  bug: { label: 'bug', prefix: '[Bug]' },
  remark: { label: 'feedback', prefix: '[Remark]' },
  improvement: { label: 'enhancement', prefix: '[Enhancement]' },
};

export function collectFeedbackContext(activeTab: string): FeedbackContext {
  const viewport =
    typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : undefined;
  return {
    platform: isTauriEnvironment() ? 'Desktop' : 'Web Browser',
    activeTab,
    appVersion: '0.1.0',
    viewport,
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : undefined,
  };
}

/**
 * Redacts any quoted raw screen line that may appear in OCR statusLog entries
 * (e.g. `Found Enemies header at line 5: "..."`) so unreviewed screen text is never exported.
 */
function sanitizeOcrStatusLog(statusLog: string[]): string[] {
  return statusLog.map((line) =>
    line.replace(/(Found (?:Allies|Enemies) header at line \d+):\s*"[^"]*"\.?/g, '$1.')
  );
}

/**
 * Collects safe diagnostic metadata (without raw OCR screen text, base64 screenshots, or local OS usernames):
 * - Last 10 API requests (full URL, status, timing, error)
 * - Last 10 OCR scans (safe metadata only: detected heroes/side, counts, timing, sanitized statusLog)
 * - Current match queue
 * - Non-sensitive user settings & active draft session state
 */
export function collectDiagnosticLogs(): FeedbackDiagnosticLogs {
  let rawApiLogs: ApiLogEntry[] = [];
  let rawOcrCaptures: OcrCaptureEntry[] = [];
  let rawMatchQueue: QueuedMatch[] = [];

  try {
    const unsubApi = subscribeToApiLogs((logs) => {
      rawApiLogs = logs;
    });
    unsubApi();
  } catch {
    // Ignore storage read errors
  }

  try {
    const unsubOcr = subscribeToOcrCaptures((captures) => {
      rawOcrCaptures = captures;
    });
    unsubOcr();
  } catch {
    // Ignore storage read errors
  }

  try {
    const unsubQueue = subscribeToMatchQueue((queue) => {
      rawMatchQueue = queue;
    });
    unsubQueue();
  } catch {
    // Ignore storage read errors
  }

  const settings = loadUserSettings();
  const draft = loadDraftSessionState();

  return {
    apiRequests: rawApiLogs.slice(0, 10).map((entry) => ({
      timestamp: entry.timestamp,
      method: entry.method,
      url: entry.url,
      endpoint: entry.endpoint,
      status: entry.status,
      statusText: entry.statusText,
      durationMs: entry.durationMs,
      success: entry.success,
      summary: entry.summary,
      ...(entry.error ? { error: entry.error } : {}),
    })),
    ocrScans: rawOcrCaptures.slice(0, 10).map((entry) => ({
      timestamp: entry.timestamp,
      ...(entry.detectedSide ? { detectedSide: entry.detectedSide } : {}),
      allies: entry.allies.map((h) => h.name),
      enemies: entry.enemies.map((h) => h.name),
      linesCount: entry.linesCount,
      matchedWordsCount: entry.matchedWordsCount,
      durationMs: entry.durationMs,
      statusLog: sanitizeOcrStatusLog(entry.statusLog),
    })),
    matchQueue: rawMatchQueue.map((item) => ({
      matchId: item.matchId,
      status: item.status,
      ...(item.source ? { source: item.source } : {}),
      heroName: item.heroName ?? null,
      heroId: item.heroId ?? null,
      attempts: item.attempts,
      ...(item.lastAttempt ? { lastAttempt: new Date(item.lastAttempt).toISOString() } : {}),
      ...(item.message ? { message: item.message } : {}),
      detectedAt: new Date(item.detectedAt).toISOString(),
    })),
    userSettings: {
      shieldDisplayMode: settings.shieldDisplayMode,
      vialDisplayMode: settings.vialDisplayMode,
      draftMode: settings.draftMode,
      autoNavigateToDraft: settings.autoNavigateToDraft,
      toastDurationMs: settings.toastDurationMs,
      hasCustomLogPath: Boolean(settings.customLogPath),
    },
    draftSession: {
      side: draft.side,
      myHeroId: draft.myHeroId,
      assignedLane: draft.assignedLane,
      bannedHeroIds: draft.bannedHeroIds,
      lanes: draft.lanes,
    },
  };
}

export function buildPrefilledGitHubIssueUrl(payload: FeedbackPayload): string {
  const meta = CATEGORY_GITHUB_META[payload.category];
  const fullTitle = `${meta.prefix} ${payload.title.trim()}`;
  const bodyLines = [
    payload.description.trim(),
    '',
    '---',
    '### Environment Context',
    `- **Category:** ${payload.category}`,
    `- **Platform:** ${payload.context.platform}`,
    `- **Active Tab:** \`${payload.context.activeTab}\``,
    `- **App Version:** \`v${payload.context.appVersion}\``,
  ];
  if (payload.context.viewport) {
    bodyLines.push(`- **Viewport:** \`${payload.context.viewport}\``);
  }
  if (payload.context.userAgent) {
    bodyLines.push(`- **User-Agent:** \`${payload.context.userAgent.slice(0, 180)}\``);
  }
  if (payload.logs) {
    const compactLogs = JSON.stringify(payload.logs).slice(0, 1500);
    bodyLines.push(
      '',
      '<details><summary>Diagnostic Logs (truncated for URL)</summary>',
      '',
      '```json',
      compactLogs,
      '```',
      '</details>'
    );
  }

  const params = new URLSearchParams({
    title: fullTitle,
    body: bodyLines.join('\n'),
    labels: meta.label,
  });

  return `https://github.com/${DEFAULT_GITHUB_REPO}/issues/new?${params.toString()}`;
}

function getCandidateEndpoints(): string[] {
  const endpoints: string[] = [];
  const env = (import.meta as any).env || {};
  const publicBase =
    typeof env.VITE_PUBLIC_APP_URL === 'string' && env.VITE_PUBLIC_APP_URL.trim()
      ? env.VITE_PUBLIC_APP_URL.trim().replace(/\/+$/, '')
      : DEFAULT_PUBLIC_APP_URL;

  if (!isTauriEnvironment()) {
    endpoints.push('/api/feedback');
  } else {
    if (env.DEV) {
      endpoints.push('http://localhost:1420/api/feedback');
    }
    endpoints.push(`${publicBase}/api/feedback`);
  }

  return endpoints;
}

export async function submitFeedback(payload: FeedbackPayload): Promise<FeedbackSubmitResult> {
  const fallbackUrl = buildPrefilledGitHubIssueUrl(payload);
  const endpoints = getCandidateEndpoints();
  let lastError = 'Could not reach feedback server.';

  for (const endpoint of endpoints) {
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await response.json().catch(() => ({}));

      if (response.ok && data?.success) {
        return {
          ok: true,
          mode: 'direct',
          issueNumber: data.issueNumber,
          issueUrl: data.issueUrl,
        };
      }

      lastError = data?.error || `HTTP ${response.status}`;

      // If validation or rate-limit failed, do not fall through to another endpoint
      if (response.status === 400 || response.status === 429) {
        return {
          ok: false,
          mode: 'fallback',
          fallbackUrl,
          error: lastError,
        };
      }
    } catch (err: any) {
      lastError = err?.message || 'Network error';
    }
  }

  return {
    ok: false,
    mode: 'fallback',
    fallbackUrl,
    error: lastError,
  };
}
