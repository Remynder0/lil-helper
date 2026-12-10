import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act } from '@testing-library/react';
import { FeedbackWidget } from '../components/feedback/FeedbackWidget';
import { ToastProvider } from '../components/Toast';
import {
  buildPrefilledGitHubIssueUrl,
  collectDiagnosticLogs,
  collectFeedbackContext,
  submitFeedback,
} from '../services/feedback/githubFeedback';
import { logApiRequest, clearApiLogs } from '../services/api/apiLogger';
import { saveOcrCapture, clearOcrCaptures } from '../services/ocr/ocrHistory';

describe('GitHub Feedback Service & FeedbackWidget', () => {
  beforeEach(() => {
    delete (window as any).__TAURI_INTERNALS__;
    clearApiLogs();
    clearOcrCaptures();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
    delete (window as any).__TAURI_INTERNALS__;
  });

  describe('githubFeedback service', () => {
    it('builds prefilled GitHub issue URL with category label, prefix, and context', () => {
      const url = buildPrefilledGitHubIssueUrl({
        category: 'improvement',
        title: 'Add hero filter shortcut',
        description: 'Allow pressing / to focus the hero search bar.',
        context: {
          platform: 'Web Browser',
          activeTab: 'analytics',
          appVersion: '0.1.0',
        },
      });

      const parsed = new URL(url);
      expect(parsed.origin + parsed.pathname).toBe(
        'https://github.com/Remynder0/lil-helper/issues/new'
      );
      expect(parsed.searchParams.get('title')).toBe('[Enhancement] Add hero filter shortcut');
      expect(parsed.searchParams.get('labels')).toBe('enhancement');
      expect(parsed.searchParams.get('body')).toContain('Web Browser');
      expect(parsed.searchParams.get('body')).toContain('`analytics`');
    });

    it('submits directly when /api/feedback succeeds', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        status: 201,
        json: async () => ({
          success: true,
          issueNumber: 42,
          issueUrl: 'https://github.com/Remynder0/lil-helper/issues/42',
        }),
      });
      vi.stubGlobal('fetch', fetchMock);

      const res = await submitFeedback({
        category: 'bug',
        title: 'Chart tooltip clipped',
        description: 'Tooltip is cut off on narrow viewports.',
        context: collectFeedbackContext('analytics'),
      });

      expect(res.ok).toBe(true);
      expect(res.mode).toBe('direct');
      expect(res.issueNumber).toBe(42);
      expect(res.issueUrl).toBe('https://github.com/Remynder0/lil-helper/issues/42');
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/feedback',
        expect.objectContaining({ method: 'POST' })
      );
    });

    it('returns prefilled fallbackUrl when server token is unconfigured (503)', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: false,
        status: 503,
        json: async () => ({
          success: false,
          fallbackRequired: true,
          error: 'GitHub feedback token is not configured on the server.',
        }),
      });
      vi.stubGlobal('fetch', fetchMock);

      const res = await submitFeedback({
        category: 'remark',
        title: 'Great layout',
        description: 'Really like the new analytics lane gauges.',
        context: collectFeedbackContext('history'),
      });

      expect(res.ok).toBe(false);
      expect(res.mode).toBe('fallback');
      expect(res.fallbackUrl).toContain('https://github.com/Remynder0/lil-helper/issues/new');
      expect(res.fallbackUrl).toContain('labels=feedback');
    });
  });

  describe('FeedbackWidget UI', () => {
    const renderWidget = (activeTab = 'history') =>
      render(
        <ToastProvider>
          <FeedbackWidget activeTab={activeTab} />
        </ToastProvider>
      );

    it('renders floating bubble on both Web and Desktop and opens modal on click', async () => {
      renderWidget('analytics');

      const bubble = screen.getByRole('button', { name: /Send feedback or report a bug/i });
      expect(bubble).toBeDefined();

      await act(async () => {
        fireEvent.click(bubble);
      });

      expect(screen.getByText('Send Feedback')).toBeDefined();
      expect(screen.getByText(/Web Browser · #analytics/i)).toBeDefined();
    });

    it('submits form directly to /api/feedback and displays created GitHub issue link', async () => {
      (window as any).__TAURI_INTERNALS__ = {};
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        status: 201,
        json: async () => ({
          success: true,
          issueNumber: 77,
          issueUrl: 'https://github.com/Remynder0/lil-helper/issues/77',
        }),
      });
      vi.stubGlobal('fetch', fetchMock);

      renderWidget('assistant');

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Send feedback or report a bug/i }));
      });

      expect(screen.getByText(/Desktop · #assistant/i)).toBeDefined();

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Improvement/i }));
        fireEvent.change(screen.getByLabelText('Title'), {
          target: { value: 'Keyboard navigation' },
        });
        fireEvent.change(screen.getByLabelText('Description'), {
          target: { value: 'Support arrow keys when browsing draft picks.' },
        });
      });

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /^Submit$/i }));
      });

      expect(screen.getAllByText(/GitHub Issue #77 created/i).length).toBeGreaterThanOrEqual(1);
      expect(screen.getByRole('button', { name: /View on GitHub/i })).toBeDefined();
    });

    it('opens prefilled GitHub fallback URL when /api/feedback returns 503', async () => {
      const openMock = vi.fn();
      vi.stubGlobal('open', openMock);
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({
          ok: false,
          status: 503,
          json: async () => ({
            success: false,
            fallbackRequired: true,
            error: 'Missing token',
          }),
        })
      );

      renderWidget('history');

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Send feedback or report a bug/i }));
      });

      await act(async () => {
        fireEvent.change(screen.getByLabelText('Title'), {
          target: { value: 'UI spacing glitch' },
        });
        fireEvent.change(screen.getByLabelText('Description'), {
          target: { value: 'Minor padding overlap on small laptop screens.' },
        });
      });

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /^Submit$/i }));
      });

      expect(openMock).toHaveBeenCalledWith(
        expect.stringContaining('https://github.com/Remynder0/lil-helper/issues/new'),
        '_blank',
        'noopener,noreferrer'
      );
      expect(screen.getByText(/Direct submission unavailable/i)).toBeDefined();
    });

    it('attaches last API requests and safe OCR scan metadata (without rawText or base64 images) when Include diagnostic logs is checked', async () => {
      logApiRequest({
        method: 'GET',
        url: 'https://api.deadlock-api.com/v1/players/123',
        endpoint: '/players/123',
        status: 200,
        statusText: 'OK',
        durationMs: 120,
        success: true,
        summary: 'OK (200)',
      });
      saveOcrCapture({
        detectedSide: 'hidden_king',
        allies: [{ id: 1, name: 'Infernus' }],
        enemies: [{ id: 2, name: 'Seven' }],
        linesCount: 5,
        matchedWordsCount: 2,
        durationMs: 42,
        capturedImagePreview: 'data:image/png;base64,HUGE_BASE64',
        rawText: 'Private Discord DM with secret token',
        statusLog: ['[12:00:00] Found Enemies header at line 3: "Enemy private message".', 'OK'],
      });

      const snapshot = collectDiagnosticLogs();
      expect(snapshot.apiRequests).toHaveLength(1);
      expect(snapshot.ocrScans).toHaveLength(1);
      expect((snapshot.ocrScans[0] as any).rawText).toBeUndefined();
      expect((snapshot.ocrScans[0] as any).capturedImagePreview).toBeUndefined();
      expect(snapshot.ocrScans[0].statusLog[0]).toBe('[12:00:00] Found Enemies header at line 3.');
      expect(snapshot.ocrScans[0].allies).toEqual(['Infernus']);
      expect(snapshot.ocrScans[0].enemies).toEqual(['Seven']);
      expect(snapshot.userSettings).toBeDefined();
      expect(snapshot.draftSession).toBeDefined();

      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        status: 201,
        json: async () => ({
          success: true,
          issueNumber: 88,
          issueUrl: 'https://github.com/Remynder0/lil-helper/issues/88',
        }),
      });
      vi.stubGlobal('fetch', fetchMock);

      renderWidget('logs');

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Send feedback or report a bug/i }));
      });

      const logsCheckbox = screen.getByRole('checkbox');
      await act(async () => {
        fireEvent.click(logsCheckbox);
        fireEvent.change(screen.getByLabelText('Title'), {
          target: { value: 'OCR mismatch' },
        });
        fireEvent.change(screen.getByLabelText('Description'), {
          target: { value: 'Attached logs showing the API and OCR scan.' },
        });
      });

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /^Submit$/i }));
      });

      const postedBody = JSON.parse(fetchMock.mock.calls[0][1].body as string);
      expect(postedBody.logs).toBeDefined();
      expect(postedBody.logs.apiRequests).toHaveLength(1);
      expect(postedBody.logs.ocrScans).toHaveLength(1);
      expect(postedBody.logs.ocrScans[0].rawText).toBeUndefined();
      expect(postedBody.logs.ocrScans[0].capturedImagePreview).toBeUndefined();
      expect(postedBody.logs.userSettings).toBeDefined();
      expect(postedBody.logs.draftSession).toBeDefined();
    });
  });
});
