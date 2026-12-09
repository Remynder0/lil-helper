import React, { useState } from 'react';
import {
  Bug,
  MessageSquare,
  Lightbulb,
  MessageSquarePlus,
  X,
  Send,
  ExternalLink,
  CheckCircle2,
  Loader2,
  AlertTriangle,
} from 'lucide-react';
import {
  FeedbackCategory,
  buildPrefilledGitHubIssueUrl,
  collectDiagnosticLogs,
  collectFeedbackContext,
  submitFeedback,
} from '../../services/feedback/githubFeedback';
import { isTauriEnvironment } from '../../services/storage/storage';
import { useToast } from '../Toast';

interface FeedbackWidgetProps {
  activeTab: string;
}

const CATEGORIES: {
  id: FeedbackCategory;
  label: string;
  placeholder: string;
  icon: React.ReactNode;
  activeClass: string;
}[] = [
  {
    id: 'bug',
    label: 'Bug Report',
    placeholder: 'Describe what happened, steps to reproduce, and expected behavior...',
    icon: <Bug className="w-3.5 h-3.5" />,
    activeClass: 'bg-rose-500/20 text-rose-300 border-rose-500/50',
  },
  {
    id: 'remark',
    label: 'Remark',
    placeholder: 'Share any feedback, UI observation, or general note...',
    icon: <MessageSquare className="w-3.5 h-3.5" />,
    activeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/50',
  },
  {
    id: 'improvement',
    label: 'Improvement',
    placeholder: 'Describe the feature or improvement you would like to see...',
    icon: <Lightbulb className="w-3.5 h-3.5" />,
    activeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50',
  },
];

async function openExternalUrl(url: string): Promise<void> {
  if (isTauriEnvironment()) {
    try {
      const { openUrl } = await import('@tauri-apps/plugin-opener');
      await openUrl(url);
      return;
    } catch {
      // Fall back to window.open if opener fails
    }
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

/**
 * Floating bottom-right feedback bubble & modal for submitting GitHub Issues
 * on both Desktop (Tauri) and Web Browser modes.
 */
export const FeedbackWidget: React.FC<FeedbackWidgetProps> = ({ activeTab }) => {
  const toast = useToast();
  const [isOpen, setIsOpen] = useState(false);
  const [category, setCategory] = useState<FeedbackCategory>('bug');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [includeLogs, setIncludeLogs] = useState(false);
  const [website, setWebsite] = useState(''); // Honeypot
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createdIssue, setCreatedIssue] = useState<{
    issueNumber?: number;
    issueUrl: string;
  } | null>(null);
  const [fallbackNotice, setFallbackNotice] = useState<{
    url: string;
    reason?: string;
  } | null>(null);

  const selectedCategoryMeta =
    CATEGORIES.find((c) => c.id === category) || CATEGORIES[0];
  const contextPreview = collectFeedbackContext(activeTab);
  const logsSnapshot = isOpen ? collectDiagnosticLogs() : null;

  const resetForm = () => {
    setTitle('');
    setDescription('');
    setIncludeLogs(false);
    setWebsite('');
    setCreatedIssue(null);
    setFallbackNotice(null);
  };

  const handleClose = () => {
    setIsOpen(false);
  };

  const handleOpen = () => {
    setCreatedIssue(null);
    setFallbackNotice(null);
    setIsOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    const trimmedDesc = description.trim();
    if (trimmedTitle.length < 3) {
      toast.warning('Please enter a title (at least 3 characters).');
      return;
    }
    if (trimmedDesc.length < 10) {
      toast.warning('Please enter a description (at least 10 characters).');
      return;
    }

    setIsSubmitting(true);
    setFallbackNotice(null);
    setCreatedIssue(null);

    try {
      const payload = {
        category,
        title: trimmedTitle,
        description: trimmedDesc,
        context: contextPreview,
        ...(includeLogs ? { logs: collectDiagnosticLogs() } : {}),
        website,
      };
      const result = await submitFeedback(payload);

      if (result.ok && result.issueUrl) {
        setCreatedIssue({
          issueNumber: result.issueNumber,
          issueUrl: result.issueUrl,
        });
        setTitle('');
        setDescription('');
        toast.success(
          result.issueNumber
            ? `GitHub Issue #${result.issueNumber} created!`
            : 'Feedback submitted!'
        );
      } else if (result.fallbackUrl) {
        setFallbackNotice({
          url: result.fallbackUrl,
          reason: result.error,
        });
        await openExternalUrl(result.fallbackUrl);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOpenPrefilled = async () => {
    const url = buildPrefilledGitHubIssueUrl({
      category,
      title: title.trim() || 'Feedback',
      description: description.trim() || '',
      context: contextPreview,
      ...(includeLogs ? { logs: collectDiagnosticLogs() } : {}),
    });
    await openExternalUrl(url);
  };

  return (
    <>
      {/* Floating Bottom-Right Bubble */}
      <button
        type="button"
        onClick={handleOpen}
        aria-label="Send feedback or report a bug"
        title="Report a bug, share a remark, or suggest an improvement"
        className="fixed bottom-5 right-5 z-40 flex items-center gap-2 px-3.5 py-2.5 rounded-full steam-glass border border-deadlock-brass/60 hover:border-deadlock-accent text-deadlock-steam hover:text-deadlock-accent shadow-[0_8px_28px_rgba(0,0,0,0.75)] hover:shadow-[0_0_20px_rgba(229,190,144,0.3)] transition-all duration-200 cursor-pointer group"
      >
        <MessageSquarePlus className="w-4 h-4 text-deadlock-accent group-hover:scale-110 transition-transform shrink-0" />
        <span className="text-xs font-bold tracking-wide hidden sm:inline">Feedback</span>
      </button>

      {/* Feedback Modal */}
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md animate-fadeIn">
          <div className="liquid-glass-modal steam-panel rounded-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]">
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-deadlock-border/80 flex items-center justify-between bg-deadlock-dark/60">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-deadlock-accent/20 border border-deadlock-accent/40 flex items-center justify-center text-deadlock-accent shrink-0">
                  <MessageSquarePlus className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-gray-100">Send Feedback</h2>
                </div>
              </div>
              <button
                type="button"
                onClick={handleClose}
                aria-label="Close feedback modal"
                className="p-1.5 rounded-lg text-deadlock-muted hover:text-deadlock-steam hover:bg-deadlock-dark transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex flex-col gap-4">
              {createdIssue ? (
                <div className="p-4 rounded-xl bg-emerald-950/35 border border-emerald-500/40 flex flex-col gap-3 animate-fadeIn">
                  <div className="flex items-center gap-2 text-emerald-300 font-bold text-sm">
                    <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                    <span>
                      {createdIssue.issueNumber
                        ? `GitHub Issue #${createdIssue.issueNumber} created`
                        : 'Feedback submitted'}
                    </span>
                  </div>
                  <p className="text-xs text-gray-300 leading-relaxed">
                    Thank you! Your report has been posted on the issue tracker.
                  </p>
                  <div className="flex items-center gap-2 flex-wrap pt-1">
                    {createdIssue.issueUrl && (
                      <button
                        type="button"
                        onClick={() => openExternalUrl(createdIssue.issueUrl)}
                        className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-500/20 border border-emerald-500/40 hover:bg-emerald-500/30 text-xs font-bold text-emerald-200 transition-colors cursor-pointer"
                      >
                        <span>View on GitHub</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                  {/* Category Selector */}
                  <div className="flex flex-col gap-1.5">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-deadlock-muted">
                      Type
                    </span>
                    <div className="grid grid-cols-3 gap-2">
                      {CATEGORIES.map((cat) => {
                        const active = category === cat.id;
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setCategory(cat.id)}
                            className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border text-xs font-bold transition-all cursor-pointer ${
                              active
                                ? cat.activeClass
                                : 'bg-deadlock-dark/70 border-deadlock-border/70 text-deadlock-muted hover:text-deadlock-steam'
                            }`}
                          >
                            {cat.icon}
                            <span>{cat.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Title */}
                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="feedback-title-input"
                      className="text-[11px] font-bold uppercase tracking-wider text-deadlock-muted"
                    >
                      Title
                    </label>
                    <input
                      id="feedback-title-input"
                      type="text"
                      maxLength={140}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Short summary..."
                      className="w-full bg-deadlock-card border border-deadlock-border rounded-xl px-3.5 py-2 text-xs text-deadlock-steam placeholder-deadlock-muted/70 focus:outline-none focus:border-deadlock-accent"
                    />
                  </div>

                  {/* Description */}
                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="feedback-description-input"
                      className="text-[11px] font-bold uppercase tracking-wider text-deadlock-muted"
                    >
                      Description
                    </label>
                    <textarea
                      id="feedback-description-input"
                      rows={4}
                      maxLength={4000}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder={selectedCategoryMeta.placeholder}
                      className="w-full bg-deadlock-card border border-deadlock-border rounded-xl px-3.5 py-2.5 text-xs text-deadlock-steam placeholder-deadlock-muted/70 focus:outline-none focus:border-deadlock-accent resize-y"
                    />
                  </div>

                  {/* Hidden Honeypot */}
                  <input
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    aria-hidden="true"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                    className="hidden"
                  />

                  {/* Optional Diagnostic Logs Opt-in */}
                  <label className="flex items-start gap-2.5 p-3 rounded-xl bg-deadlock-dark/70 border border-deadlock-border/70 hover:border-deadlock-brass/60 transition-colors cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeLogs}
                      onChange={(e) => setIncludeLogs(e.target.checked)}
                      className="mt-0.5 accent-deadlock-accent cursor-pointer shrink-0"
                    />
                    <div className="flex flex-col gap-0.5 text-xs">
                      <span className="font-semibold text-deadlock-steam">
                        Include diagnostic logs
                      </span>
                    </div>
                  </label>

                  {/* Attached Context Info */}
                  <div className="px-3 py-2 rounded-lg bg-deadlock-dark/70 border border-deadlock-border/60 text-[11px] text-deadlock-muted flex items-center justify-between gap-2 flex-wrap">
                    <span>Auto-attached context:</span>
                    <span className="font-mono text-deadlock-steam">
                      {contextPreview.platform} · #{contextPreview.activeTab} · v{contextPreview.appVersion}
                    </span>
                  </div>

                  {/* Fallback Notice */}
                  {fallbackNotice && (
                    <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-500/40 text-xs text-amber-200 flex flex-col gap-2">
                      <div className="flex items-center gap-2 font-bold text-amber-300">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        <span>Direct submission unavailable — pre-filled GitHub form opened</span>
                      </div>
                      {fallbackNotice.reason && (
                        <span className="text-[11px] text-amber-200/80">{fallbackNotice.reason}</span>
                      )}
                      <button
                        type="button"
                        onClick={() => openExternalUrl(fallbackNotice.url)}
                        className="self-start flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-500/20 border border-amber-500/40 hover:bg-amber-500/30 text-xs font-bold text-amber-200 cursor-pointer"
                      >
                        <span>Open pre-filled GitHub Issue</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {/* Actions */}
                  <div className="flex items-center justify-between gap-3 pt-1">
                    <button
                      type="button"
                      onClick={handleOpenPrefilled}
                      className="flex items-center gap-1.5 text-[11px] font-semibold text-deadlock-muted hover:text-deadlock-steam transition-colors cursor-pointer"
                    >
                      <span>Open on GitHub instead</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>

                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="flex items-center gap-2 px-4 py-2 rounded-xl bg-deadlock-accent text-black hover:bg-yellow-400 font-bold text-xs shadow-md transition-all disabled:opacity-60 cursor-pointer"
                    >
                      {isSubmitting ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Submitting...</span>
                        </>
                      ) : (
                        <>
                          <Send className="w-3.5 h-3.5" />
                          <span>Submit</span>
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
