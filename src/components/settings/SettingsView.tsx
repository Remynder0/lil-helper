import React, { useEffect, useState } from 'react';
import {
  Settings as SettingsIcon,
  RotateCcw,
  Shield,
  FlaskConical,
  Waves,
  Bell,
  Brain,
  Eye,
  Pencil,
  Terminal,
  Search,
  Save,
  Trash2,
  Database,
  Download,
  Upload,
} from 'lucide-react';
import {
  DEFAULT_DEADLOCK_LOG_PATH,
  DraftMode,
  ShieldDisplayMode,
  TOAST_DURATION_BOUNDS,
  UserSettings,
  VialDisplayMode,
  loadUserSettings,
  resetUserSettings,
  saveUserSettings,
} from '../../services/storage/userSettings';
import { detectDeadlockLogPath } from '../../services/logs/logWatcher';
import { useToast } from '../Toast';

interface SegmentOption<T extends string> {
  value: T;
  label: string;
  title?: string;
  icon?: React.ReactNode;
}

interface SegmentedToggleProps<T extends string> {
  groupLabel: string;
  value: T;
  options: SegmentOption<T>[];
  onChange: (value: T) => void;
}

function SegmentedToggle<T extends string>({
  groupLabel,
  value,
  options,
  onChange,
}: SegmentedToggleProps<T>) {
  return (
    <div
      role="group"
      aria-label={groupLabel}
      className="flex items-center p-1 bg-deadlock-dark/90 rounded-lg border border-deadlock-border/70 shrink-0"
    >
      {options.map((opt) => {
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={active}
            title={opt.title}
            onClick={() => onChange(opt.value)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer ${
              active
                ? 'bg-deadlock-accent text-black shadow-sm font-bold'
                : 'text-deadlock-muted hover:text-deadlock-steam hover:bg-deadlock-card/40'
            }`}
          >
            {opt.icon}
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

interface SettingRowProps {
  title: string;
  description: string;
  children: React.ReactNode;
}

const SettingRow: React.FC<SettingRowProps> = ({ title, description, children }) => (
  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-4 border-b border-deadlock-border/50 last:border-b-0 last:pb-0 first:pt-0">
    <div className="flex flex-col gap-0.5 max-w-xl">
      <span className="text-sm font-semibold text-deadlock-steam">{title}</span>
      <span className="text-xs text-deadlock-muted leading-relaxed">{description}</span>
    </div>
    <div className="flex items-center gap-2 shrink-0">{children}</div>
  </div>
);

interface SettingsViewProps {
  onExport: () => void;
  onTriggerImportFile: () => void;
}

/**
 * Centralized Settings view accessible from the profile dropdown menu.
 * Covers all user-configurable display, Draft Assistant, game-log, and backup preferences.
 */
export const SettingsView: React.FC<SettingsViewProps> = ({
  onExport,
  onTriggerImportFile,
}) => {
  const toast = useToast();
  const [settings, setSettings] = useState<UserSettings>(() => loadUserSettings());
  const [logPathInput, setLogPathInput] = useState<string>(() => loadUserSettings().customLogPath);
  const [isDetectingPath, setIsDetectingPath] = useState<boolean>(false);

  useEffect(() => {
    const handleSettingsUpdate = () => {
      const next = loadUserSettings();
      setSettings(next);
      setLogPathInput(next.customLogPath);
    };
    window.addEventListener('deadlock_settings_updated', handleSettingsUpdate);
    return () => window.removeEventListener('deadlock_settings_updated', handleSettingsUpdate);
  }, []);

  const updateSettings = (patch: Partial<UserSettings>) => {
    const updated = saveUserSettings(patch);
    setSettings(updated);
  };

  const handleReset = () => {
    const defaults = resetUserSettings();
    setSettings(defaults);
    setLogPathInput(defaults.customLogPath);
    toast.info('Settings reset to defaults');
  };

  const handleSaveLogPath = () => {
    const trimmed = logPathInput.trim();
    updateSettings({ customLogPath: trimmed });
    setLogPathInput(trimmed);
    toast.success(
      trimmed ? 'Custom console.log path saved' : 'Reverted to default console.log path'
    );
  };

  const handleAutoDetectLogPath = async () => {
    setIsDetectingPath(true);
    try {
      const detected = await detectDeadlockLogPath();
      if (detected) {
        updateSettings({ customLogPath: detected });
        setLogPathInput(detected);
        toast.success(`Detected Deadlock log: ${detected}`);
      } else {
        toast.warning(
          'Could not auto-detect console.log. Set the path manually or launch Deadlock with -condebug.'
        );
      }
    } finally {
      setIsDetectingPath(false);
    }
  };

  const handleClearLogPath = () => {
    updateSettings({ customLogPath: '' });
    setLogPathInput('');
    toast.info('Cleared custom log path override');
  };

  const formattedSeconds = `${(settings.toastDurationMs / 1000).toFixed(1)}s`;

  return (
    <div className="flex flex-col gap-6 animate-fadeIn">
      {/* Page Header */}
      <div className="steam-glass steam-panel rounded-xl p-5 border border-deadlock-border/80 shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-lg bg-deadlock-accent/15 border border-deadlock-brass/50 text-deadlock-accent shrink-0">
            <SettingsIcon className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-wide text-deadlock-steam">Settings</h1>
            <p className="text-xs text-deadlock-muted mt-0.5">
              Customize visual styles, Draft Assistant automation, notifications, console log integration, and match backups.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleReset}
          className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-deadlock-dark/80 border border-deadlock-border hover:border-deadlock-brass/70 text-xs font-bold text-deadlock-steam hover:text-deadlock-accent transition-colors self-start sm:self-auto cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset to Defaults</span>
        </button>
      </div>

      {/* Section 1: Display & Interface */}
      <section className="steam-glass steam-panel rounded-xl p-5 border border-deadlock-border/80 shadow-xl flex flex-col">
        <div className="flex items-center gap-2 pb-3 mb-4 border-b border-deadlock-border/70">
          <Shield className="w-4 h-4 text-deadlock-accent" />
          <h2 className="text-xs font-bold uppercase tracking-wider text-deadlock-steam">
            Display & Interface
          </h2>
        </div>

        <SettingRow
          title="Ranked Shield Display"
          description="Choose whether Demotion Protection shield events appear as floating badges above chart nodes or inside hover tooltips."
        >
          <SegmentedToggle<ShieldDisplayMode>
            groupLabel="Ranked Shield Display"
            value={settings.shieldDisplayMode}
            onChange={(mode) => updateSettings({ shieldDisplayMode: mode })}
            options={[
              {
                value: 'badges',
                label: 'Badges',
                title: 'Show floating shield pins above match nodes',
                icon: <Shield className="w-3.5 h-3.5" />,
              },
              {
                value: 'tooltip',
                label: 'Tooltip',
                title: 'Show shield indicator inside node hover tooltip only',
              },
            ]}
          />
        </SettingRow>

        <SettingRow
          title="Lane Vial Style"
          description="Select the rendering style for York, Broadway, and Greenwich lane performance gauges in Analytics."
        >
          <SegmentedToggle<VialDisplayMode>
            groupLabel="Lane Vial Style"
            value={settings.vialDisplayMode}
            onChange={(mode) => updateSettings({ vialDisplayMode: mode })}
            options={[
              {
                value: 'echarts',
                label: 'ECharts',
                title: 'Animated liquid waves with Deadlock district themes',
                icon: <Waves className="w-3.5 h-3.5" />,
              },
              {
                value: 'classic',
                label: 'Classic',
                title: 'Calibrated flat SVG alchemical vial gauge',
                icon: <FlaskConical className="w-3.5 h-3.5" />,
              },
            ]}
          />
        </SettingRow>

        <SettingRow
          title="Notification Duration"
          description="How long toast notifications remain visible before automatically dismissing (2.0s to 8.0s)."
        >
          <div className="flex items-center gap-3 flex-wrap">
            <div className="flex items-center gap-2.5 bg-deadlock-dark/90 px-3 py-1.5 rounded-lg border border-deadlock-border/70">
              <Bell className="w-3.5 h-3.5 text-deadlock-accent shrink-0" />
              <input
                type="range"
                aria-label="Notification Duration"
                min={TOAST_DURATION_BOUNDS.min}
                max={TOAST_DURATION_BOUNDS.max}
                step={TOAST_DURATION_BOUNDS.step}
                value={settings.toastDurationMs}
                onChange={(e) =>
                  updateSettings({ toastDurationMs: Number(e.target.value) })
                }
                className="w-32 accent-deadlock-accent cursor-pointer"
              />
              <span className="text-xs font-mono font-bold text-deadlock-accent w-10 text-right tabular-nums">
                {formattedSeconds}
              </span>
            </div>
            <button
              type="button"
              onClick={() => toast.info('Notification duration preview')}
              className="px-2.5 py-1.5 rounded-lg bg-deadlock-card/70 border border-deadlock-border hover:border-deadlock-brass/60 text-xs font-semibold text-deadlock-steam transition-colors cursor-pointer"
            >
              Preview
            </button>
          </div>
        </SettingRow>
      </section>

      {/* Section 2: Draft Assistant */}
      <section className="steam-glass steam-panel rounded-xl p-5 border border-deadlock-border/80 shadow-xl flex flex-col">
        <div className="flex items-center gap-2 pb-3 mb-4 border-b border-deadlock-border/70">
          <Brain className="w-4 h-4 text-deadlock-arcane" />
          <h2 className="text-xs font-bold uppercase tracking-wider text-deadlock-steam">
            Draft Assistant
          </h2>
        </div>

        <SettingRow
          title="Default Draft Mode"
          description="Choose between live OCR capture synced with Deadlock logs or a manual sandbox for theorycrafting compositions."
        >
          <SegmentedToggle<DraftMode>
            groupLabel="Default Draft Mode"
            value={settings.draftMode}
            onChange={(mode) => updateSettings({ draftMode: mode })}
            options={[
              {
                value: 'ocr',
                label: 'Auto (OCR)',
                title: 'Automatic mode using screen OCR and live game logs',
                icon: <Eye className="w-3.5 h-3.5" />,
              },
              {
                value: 'manual',
                label: 'Manual',
                title: 'Manual sandbox mode to freely test drafts and lane swaps',
                icon: <Pencil className="w-3.5 h-3.5" />,
              },
            ]}
          />
        </SettingRow>

        <SettingRow
          title="Auto-Navigate to Draft"
          description="Automatically switch to the Draft Assistant tab as soon as Deadlock enters the hero draft / lobby phase."
        >
          <button
            type="button"
            role="switch"
            aria-label="Auto-Navigate to Draft"
            aria-checked={settings.autoNavigateToDraft}
            onClick={() =>
              updateSettings({ autoNavigateToDraft: !settings.autoNavigateToDraft })
            }
            className={`relative inline-flex h-6 w-11 items-center rounded-full border transition-colors cursor-pointer ${
              settings.autoNavigateToDraft
                ? 'bg-deadlock-accent border-deadlock-brass'
                : 'bg-deadlock-dark border-deadlock-border'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full transition-transform ${
                settings.autoNavigateToDraft
                  ? 'translate-x-6 bg-black'
                  : 'translate-x-1 bg-deadlock-muted'
              }`}
            />
          </button>
        </SettingRow>
      </section>

      {/* Section 3: Game Integration */}
      <section className="steam-glass steam-panel rounded-xl p-5 border border-deadlock-border/80 shadow-xl flex flex-col gap-4">
        <div className="flex items-center gap-2 pb-3 border-b border-deadlock-border/70">
          <Terminal className="w-4 h-4 text-deadlock-accent" />
          <h2 className="text-xs font-bold uppercase tracking-wider text-deadlock-steam">
            Game Integration
          </h2>
        </div>

        <div className="flex flex-col gap-3">
          <div>
            <label
              htmlFor="deadlock-log-path-input"
              className="text-sm font-semibold text-deadlock-steam block"
            >
              Deadlock Console Log Path
            </label>
            <p className="text-xs text-deadlock-muted mt-0.5 leading-relaxed">
              Override the path to Deadlock&apos;s <code className="text-deadlock-steam font-mono">console.log</code> file used for live state detection. Leave empty to use the default / auto-detected path. Requires Steam launch option{' '}
              <code className="text-deadlock-accent font-mono">-condebug</code>.
            </p>
          </div>

          <div className="flex flex-col lg:flex-row gap-2.5">
            <input
              id="deadlock-log-path-input"
              type="text"
              value={logPathInput}
              onChange={(e) => setLogPathInput(e.target.value)}
              placeholder={DEFAULT_DEADLOCK_LOG_PATH}
              className="flex-1 bg-deadlock-dark/90 border border-deadlock-border rounded-lg px-3 py-2 text-xs font-mono text-deadlock-steam placeholder:text-deadlock-muted/60 focus:outline-none focus:border-deadlock-accent"
            />

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              <button
                type="button"
                onClick={handleSaveLogPath}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-deadlock-accent text-black hover:bg-yellow-400 text-xs font-bold transition-colors cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save Path</span>
              </button>

              <button
                type="button"
                onClick={handleAutoDetectLogPath}
                disabled={isDetectingPath}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-deadlock-card/80 border border-deadlock-border hover:border-deadlock-brass/70 text-xs font-semibold text-deadlock-steam transition-colors cursor-pointer disabled:opacity-60"
              >
                <Search className="w-3.5 h-3.5 text-deadlock-accent" />
                <span>{isDetectingPath ? 'Detecting...' : 'Auto-Detect'}</span>
              </button>

              <button
                type="button"
                onClick={handleClearLogPath}
                disabled={!logPathInput && !settings.customLogPath}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-deadlock-dark/80 border border-deadlock-border hover:border-red-500/50 text-xs font-semibold text-deadlock-muted hover:text-red-300 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Section 4: Data & Backup */}
      <section className="steam-glass steam-panel rounded-xl p-5 border border-deadlock-border/80 shadow-xl flex flex-col">
        <div className="flex items-center gap-2 pb-3 mb-4 border-b border-deadlock-border/70">
          <Database className="w-4 h-4 text-deadlock-accent" />
          <h2 className="text-xs font-bold uppercase tracking-wider text-deadlock-steam">
            Data &amp; Backup
          </h2>
        </div>

        <SettingRow
          title="Export Matches (JSON)"
          description="Download your saved match history as a portable JSON backup file."
        >
          <button
            type="button"
            onClick={onExport}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-deadlock-card/80 border border-deadlock-border hover:border-deadlock-brass/70 text-xs font-semibold text-deadlock-steam transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-deadlock-hidden-king" />
            <span>Export Matches (JSON)</span>
          </button>
        </SettingRow>

        <SettingRow
          title="Import Matches (JSON)"
          description="Restore or merge previously exported matches from a JSON backup file."
        >
          <button
            type="button"
            onClick={onTriggerImportFile}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-deadlock-card/80 border border-deadlock-border hover:border-deadlock-brass/70 text-xs font-semibold text-deadlock-steam transition-colors cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-deadlock-archmother" />
            <span>Import Matches (JSON)</span>
          </button>
        </SettingRow>
      </section>
    </div>
  );
};
