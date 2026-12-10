import type { VercelRequest, VercelResponse } from '@vercel/node';

export type FeedbackCategory = 'bug' | 'remark' | 'improvement';

const CATEGORY_META: Record<FeedbackCategory, { label: string; prefix: string }> = {
  bug: { label: 'bug', prefix: '[Bug]' },
  remark: { label: 'feedback', prefix: '[Remark]' },
  improvement: { label: 'enhancement', prefix: '[Enhancement]' },
};

const RATE_LIMIT_WINDOW_MS = 24 * 60 * 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 5;
const rateLimitBuckets = new Map<string, number[]>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (rateLimitBuckets.get(ip) || []).filter(
    (ts) => now - ts < RATE_LIMIT_WINDOW_MS
  );
  if (recent.length >= RATE_LIMIT_MAX_REQUESTS) {
    rateLimitBuckets.set(ip, recent);
    return true;
  }
  recent.push(now);
  rateLimitBuckets.set(ip, recent);
  return false;
}

function getClientIp(req: VercelRequest): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  if (Array.isArray(forwarded) && forwarded.length > 0) {
    return forwarded[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  const body = req.body || {};

  // Honeypot trap for automated bots
  if (typeof body.website === 'string' && body.website.trim().length > 0) {
    return res.status(200).json({ success: true, issueNumber: 0, issueUrl: '' });
  }

  const category: FeedbackCategory =
    body.category === 'bug' || body.category === 'remark' || body.category === 'improvement'
      ? body.category
      : 'remark';
  const rawTitle = typeof body.title === 'string' ? body.title.trim() : '';
  const rawDescription = typeof body.description === 'string' ? body.description.trim() : '';

  if (rawTitle.length < 3 || rawTitle.length > 140) {
    return res.status(400).json({
      success: false,
      error: 'Title must be between 3 and 140 characters.',
    });
  }

  if (rawDescription.length < 10 || rawDescription.length > 4000) {
    return res.status(400).json({
      success: false,
      error: 'Description must be between 10 and 4000 characters.',
    });
  }

  const token = process.env.GITHUB_FEEDBACK_TOKEN || '';
  const repo = process.env.GITHUB_FEEDBACK_REPO || 'Remynder0/lil-helper';

  if (!token) {
    return res.status(503).json({
      success: false,
      fallbackRequired: true,
      error: 'GitHub feedback token is not configured on the server.',
    });
  }

  const clientIp = getClientIp(req);
  if (isRateLimited(clientIp)) {
    return res.status(429).json({
      success: false,
      error: 'Daily feedback limit reached. Please try again tomorrow.',
    });
  }

  const meta = CATEGORY_META[category];
  const context = body.context && typeof body.context === 'object' ? body.context : {};
  const platform = typeof context.platform === 'string' ? context.platform : 'Unknown';
  const activeTab = typeof context.activeTab === 'string' ? context.activeTab : 'Unknown';
  const appVersion = typeof context.appVersion === 'string' ? context.appVersion : '0.1.0';
  const viewport = typeof context.viewport === 'string' ? context.viewport : '';
  const userAgent = typeof context.userAgent === 'string' ? context.userAgent : '';

  let logsSection: string | null = null;
  if (body.logs && typeof body.logs === 'object') {
    try {
      const sanitizedLogs: Record<string, unknown> = { ...(body.logs as Record<string, unknown>) };
      if (Array.isArray(sanitizedLogs.ocrScans)) {
        sanitizedLogs.ocrScans = sanitizedLogs.ocrScans.map((scan) => {
          if (!scan || typeof scan !== 'object') return scan;
          const {
            rawText: _rawText,
            capturedImage: _capturedImage,
            capturedImagePreview: _capturedImagePreview,
            statusLog,
            ...safeScan
          } = scan as Record<string, unknown>;
          return {
            ...safeScan,
            ...(Array.isArray(statusLog)
              ? {
                  statusLog: statusLog.map((line) =>
                    typeof line === 'string'
                      ? line.replace(/(Found (?:Allies|Enemies) header at line \d+):\s*"[^"]*"\.?/g, '$1.')
                      : line
                  ),
                }
              : {}),
          };
        });
      }
      const serializedLogs = JSON.stringify(sanitizedLogs, null, 2).slice(0, 55000);
      logsSection = [
        '',
        '<details>',
        '<summary>Diagnostic Logs (API Requests, OCR Scans, Match Queue, Settings & Draft State)</summary>',
        '',
        '```json',
        serializedLogs,
        '```',
        '</details>',
      ].join('\n');
    } catch {
      // Ignore unserializable logs
    }
  }

  const issueTitle = `${meta.prefix} ${rawTitle}`;
  const issueBody = [
    rawDescription,
    '',
    '---',
    '### Environment Context',
    `- **Category:** ${category}`,
    `- **Platform:** ${platform}`,
    `- **Active Tab:** \`${activeTab}\``,
    `- **App Version:** \`v${appVersion}\``,
    viewport ? `- **Viewport:** \`${viewport}\`` : null,
    userAgent ? `- **User-Agent:** \`${userAgent.slice(0, 180)}\`` : null,
    logsSection,
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const ghResponse = await fetch(`https://api.github.com/repos/${repo}/issues`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'Content-Type': 'application/json',
        'User-Agent': 'lil-helper-feedback-bot',
      },
      body: JSON.stringify({
        title: issueTitle,
        body: issueBody,
        labels: [meta.label],
      }),
    });

    if (!ghResponse.ok) {
      const errText = await ghResponse.text();
      return res.status(ghResponse.status).json({
        success: false,
        fallbackRequired: ghResponse.status === 401 || ghResponse.status === 403,
        error: `GitHub API error (${ghResponse.status}): ${errText.slice(0, 200)}`,
      });
    }

    const created = (await ghResponse.json()) as { number?: number; html_url?: string };
    return res.status(201).json({
      success: true,
      issueNumber: created.number ?? 0,
      issueUrl: created.html_url ?? '',
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      fallbackRequired: true,
      error: err?.message || 'Failed to reach GitHub API.',
    });
  }
}
