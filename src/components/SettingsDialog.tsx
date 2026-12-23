import { lazy, Suspense, useEffect, useState } from 'react';
import { toast } from 'sonner';
import type { AlertSoundId, Settings, ThemeMode, VenueId } from '../types';
import { clearAiConfig, saveAiConfig, type AiStatus } from '../lib/ai/model';
import { AI_PROVIDERS, presetById, providerIdFor } from '../lib/ai/providers';
import { AI_SKILLS, parseSkillsDocument } from '../lib/ai/skills';
import { ALERT_SOUNDS, playAlertSound } from '../lib/alertSound';
import {
  getReleaseNotesEnabled,
  setReleaseNotesEnabled,
} from '../lib/releaseNotes';
import {
  clearTelegramConfig,
  fetchTelegramStatus,
  saveTelegramConfig,
  testTelegram,
  type TelegramStatus,
} from '../lib/telegram';
import {
  checkForUpdates,
  installUpdate,
  setUpdatePrefs,
  updateAction,
  useUpdatePrefs,
  useUpdateStatus,
} from '../lib/updates';
import { defaultMinVolume, VENUE_CATALOG } from '../venues/catalog';
import { VenueIcon } from '../venues/venueIcons';
import { cn } from '../ui/cn';
import { Badge, Button, Input, Segmented, Select } from '../ui/primitives';
import { Modal } from '../ui/overlays';

const SkillsEditorDialog = lazy(() =>
  import('./SkillsEditorDialog').then((module) => ({ default: module.SkillsEditorDialog })),
);

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  settings: Settings;
  onSave: (settings: Settings) => void;
  aiStatus: AiStatus | null;
  onAiChange: (status: AiStatus) => void;
  /** Which tab opens; the AI sidebar jumps straight to the creds. */
  initialTab?: 'screener' | 'ai' | 'alerts';
  skillsDocument: string;
  onSkillsDocumentChange: (document: string) => void;
  theme: ThemeMode;
}

const LAYOUTS = [
  { value: '1', label: '1 chart' },
  { value: '2h', label: '2 charts · side by side' },
  { value: '2v', label: '2 charts · stacked' },
  { value: '4', label: '4 charts · 2×2' },
  { value: '8', label: '8 charts · 4×2' },
];

const SCAN_TIMEFRAMES = [
  { value: '5', label: '5m' },
  { value: '15', label: '15m' },
  { value: '60', label: '1h' },
  { value: '240', label: '4h' },
  { value: 'D', label: '1D' },
];

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="grid gap-1">
      <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </span>
      {children}
      {hint ? <span className="text-[10px] text-muted-foreground/70">{hint}</span> : null}
    </label>
  );
}

function UpdatesRow({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4 px-3 py-2.5">
      <div className="min-w-0">
        <div className="text-[12px] font-medium text-foreground">{title}</div>
        <p className="mt-0.5 text-[10px] leading-4 text-muted-foreground">{description}</p>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function Switch({
  label,
  checked,
  onCheckedChange,
  disabled = false,
}: {
  label: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors outline-none',
        'focus-visible:ring-2 focus-visible:ring-ring/40 disabled:pointer-events-none disabled:opacity-45',
        checked ? 'border-primary bg-primary' : 'border-border bg-muted',
      )}
    >
      <span
        className={cn(
          'size-3.5 rounded-full bg-white shadow-sm ring-1 ring-black/10 transition-transform',
          checked ? 'translate-x-[18px]' : 'translate-x-0.5',
        )}
      />
    </button>
  );
}

export function SettingsDialog({
  open,
  onOpenChange,
  settings,
  onSave,
  aiStatus,
  onAiChange,
  initialTab = 'screener',
  skillsDocument,
  onSkillsDocumentChange,
  theme,
}: Props) {
  const [tab, setTab] = useState<'screener' | 'ai' | 'alerts' | 'updates'>('screener');
  const [draft, setDraft] = useState<Settings>(settings);
  const [aiBase, setAiBase] = useState('');
  const [aiModel, setAiModel] = useState('');
  const [aiTranscribe, setAiTranscribe] = useState('');
  const [aiKey, setAiKey] = useState('');
  const [aiProvider, setAiProvider] = useState('custom');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiNote, setAiNote] = useState<string | null>(null);
  const [tgStatus, setTgStatus] = useState<TelegramStatus | null>(null);
  const [tgToken, setTgToken] = useState('');
  const [tgChatId, setTgChatId] = useState('');
  const [tgBusy, setTgBusy] = useState(false);
  const [tgError, setTgError] = useState<string | null>(null);
  const [tgNote, setTgNote] = useState<string | null>(null);
  const [releaseNotes, setReleaseNotes] = useState(() => getReleaseNotesEnabled());
  const [skillsEditorOpen, setSkillsEditorOpen] = useState(false);
  const updateStatus = useUpdateStatus();
  const updatePrefs = useUpdatePrefs();
  const update = updateAction(updateStatus);

  useEffect(() => {
    if (!open) setSkillsEditorOpen(false);
  }, [open]);

  useEffect(() => {
    if (open) setDraft(settings);
  }, [open, settings]);

  // The What's New dialog can turn release notes off before Settings opens.
  useEffect(() => {
    if (open) setReleaseNotes(getReleaseNotesEnabled());
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    setAiKey('');
    setAiError(null);
    setAiNote(null);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setAiBase(aiStatus?.baseUrl ?? '');
    setAiModel(aiStatus?.model ?? '');
    setAiTranscribe(aiStatus?.transcriptionModel ?? '');
    setAiProvider(providerIdFor(aiStatus?.baseUrl));
  }, [
    open,
    aiStatus?.baseUrl,
    aiStatus?.model,
    aiStatus?.transcriptionModel,
    aiStatus?.source,
  ]);

  // Telegram is sidecar-owned and separate from the Settings draft: fetching on
  // tab open keeps the token field honest about what the sidecar already has.
  useEffect(() => {
    if (!open || tab !== 'alerts') return;
    let cancelled = false;
    setTgToken('');
    setTgError(null);
    setTgNote(null);
    fetchTelegramStatus()
      .then((status) => {
        if (cancelled) return;
        setTgStatus(status);
        setTgChatId(status.chatId ?? '');
      })
      .catch((cause: unknown) => {
        if (!cancelled) setTgError(cause instanceof Error ? cause.message : String(cause));
      });
    return () => {
      cancelled = true;
    };
  }, [open, tab]);

  const patch = (patch: Partial<Settings>) => setDraft((prev) => ({ ...prev, ...patch }));

  /** An empty field restores this venue's own default. */
  const setVenueVolume = (venue: VenueId, raw: string) => {
    const next = { ...(draft.minVolumeByVenue ?? {}) };
    next[venue] =
      raw.trim() === ''
        ? defaultMinVolume(venue)
        : Math.max(0, Number(raw) || 0);
    patch({ minVolumeByVenue: next });
  };

  const aiFromEnv = aiStatus?.source === 'env';
  const customCount = parseSkillsDocument(skillsDocument).skills.length;
  const aiDirty =
    aiBase.trim() !== (aiStatus?.baseUrl ?? '') ||
    aiModel.trim() !== (aiStatus?.model ?? '') ||
    aiTranscribe.trim() !== (aiStatus?.transcriptionModel ?? '') ||
    aiKey.trim().length > 0;

  const saveAi = async (): Promise<boolean> => {
    setAiBusy(true);
    setAiError(null);
    setAiNote(null);
    try {
      const status = await saveAiConfig({
        baseUrl: aiBase,
        model: aiModel,
        transcriptionModel: aiTranscribe,
        apiKey: aiKey.trim() ? aiKey.trim() : undefined,
        replaceKey: aiKey.trim() ? true : undefined,
      });
      onAiChange(status);
      setAiKey('');
      setAiNote(
        status.keySet
          ? 'Saved. The key stays in the sidecar, outside the app bundle.'
          : 'Saved without a key. Local servers usually do not need one.',
      );
      return true;
    } catch (cause) {
      setAiError(cause instanceof Error ? cause.message : String(cause));
      return false;
    } finally {
      setAiBusy(false);
    }
  };

  /** The footer saves everything: app settings plus a dirty AI or Telegram form. */
  const commit = async () => {
    if (aiDirty && !aiFromEnv) {
      const ok = await saveAi();
      if (!ok) return;
    }
    if (tgDirty && !tgFromEnv) {
      const ok = await saveTelegram();
      if (!ok) {
        setTab('alerts');
        return;
      }
    }
    onSave(draft);
    onOpenChange(false);
  };

  const clearAi = async () => {
    setAiBusy(true);
    setAiError(null);
    setAiNote(null);
    try {
      const status = await clearAiConfig();
      onAiChange(status);
      setAiBase('');
      setAiModel('');
      setAiTranscribe('');
      setAiKey('');
      setAiNote('Cleared.');
    } catch (cause) {
      setAiError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setAiBusy(false);
    }
  };

  const tgFromEnv = tgStatus?.source === 'env';
  /** The footer Save mirrors the Telegram group's Save when its fields moved. */
  const tgDirty =
    tgToken.trim().length > 0 ||
    (tgStatus !== null && tgChatId.trim() !== (tgStatus.chatId ?? ''));

  const saveTelegram = async (): Promise<boolean> => {
    setTgBusy(true);
    setTgError(null);
    setTgNote(null);
    try {
      const token = tgToken.trim();
      const status = await saveTelegramConfig({
        ...(token ? { token, replaceKey: true } : {}),
        chatId: tgChatId.trim(),
      });
      setTgStatus(status);
      setTgToken('');
      setTgNote(
        status.configured
          ? 'Saved. New alerts with Telegram enabled will be delivered.'
          : 'Saved, but Telegram still needs a token and chat id.',
      );
      return true;
    } catch (cause) {
      setTgError(cause instanceof Error ? cause.message : String(cause));
      return false;
    } finally {
      setTgBusy(false);
    }
  };

  const sendTelegramTest = async () => {
    setTgBusy(true);
    setTgError(null);
    setTgNote(null);
    try {
      await testTelegram();
      setTgNote('Test message sent.');
    } catch (cause) {
      setTgError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setTgBusy(false);
    }
  };

  const clearTelegram = async () => {
    setTgBusy(true);
    setTgError(null);
    setTgNote(null);
    try {
      const status = await clearTelegramConfig();
      setTgStatus(status);
      setTgChatId('');
      setTgToken('');
      setTgNote('Cleared.');
    } catch (cause) {
      setTgError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setTgBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Settings"
      description="Screener universe, scan defaults, AI, alerts and updates"
      footer={
        tab === 'updates' ? (
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        ) : (
          <>
            {aiError ? (
              <span className="mr-auto max-w-[60%] text-[11px] leading-tight text-negative">
                {aiError}
              </span>
            ) : null}
            <Button
              variant="ghost"
              onClick={() => onOpenChange(false)}
              disabled={aiBusy || tgBusy}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              loading={aiBusy || tgBusy}
              onClick={() => void commit()}
            >
              Save
            </Button>
          </>
        )
      }
    >
      <div className="mb-4">
        <Segmented
          value={tab}
          options={[
            { value: 'screener', label: 'Screener' },
            { value: 'ai', label: 'AI' },
            { value: 'alerts', label: 'Alerts' },
            { value: 'updates', label: 'Updates' },
          ]}
          onChange={setTab}
        />
      </div>

      {tab === 'screener' ? (
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Metrics timeframe" hint="Technical TF for RSI, VWAP, Range and RVOL">
          <Select
            value={draft.metricsTimeframe ?? '15'}
            onChange={(event) => patch({ metricsTimeframe: event.target.value })}
          >
            <option value="15">15m</option>
            <option value="30">30m</option>
            <option value="60">1h</option>
          </Select>
        </Field>
        <Field label="RVOL days" hint="Previous 24h windows in the average">
          <Input
            type="number"
            min={1}
            max={30}
            step={1}
            value={draft.rvolDays ?? 7}
            onChange={(event) =>
              patch({ rvolDays: Math.max(1, Math.min(30, Number(event.target.value) || 7)) })
            }
          />
        </Field>
        <Field label="RSI period" hint="Wilder RSI period">
          <Input
            type="number"
            min={2}
            max={50}
            step={1}
            value={draft.rsiPeriod ?? 14}
            onChange={(event) =>
              patch({ rsiPeriod: Math.max(2, Math.min(50, Number(event.target.value) || 14)) })
            }
          />
        </Field>
        <Field label="Default layout" hint="New workspaces start here">
          <Select
            value={draft.defaultLayout}
            onChange={(event) => patch({ defaultLayout: event.target.value })}
          >
            {LAYOUTS.map((layout) => (
              <option key={layout.value} value={layout.value}>
                {layout.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Scan timeframe" hint="Used by the Pine scanner">
          <Select
            value={draft.scanTimeframe}
            onChange={(event) => patch({ scanTimeframe: event.target.value })}
          >
            {SCAN_TIMEFRAMES.map((timeframe) => (
              <option key={timeframe.value} value={timeframe.value}>
                {timeframe.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Scan bars" hint="Closed candles per symbol">
          <Input
            type="number"
            min={60}
            max={1500}
            step={50}
            value={draft.scanBars}
            onChange={(event) =>
              patch({
                scanBars: Math.max(60, Math.min(1500, Number(event.target.value) || 500)),
              })
            }
          />
        </Field>
        <div className="sm:col-span-2">
          <div className="text-[11px] font-medium text-foreground">Per-venue watch threshold</div>
          <p className="mt-0.5 text-[10px] leading-4 text-muted-foreground">
            Each venue has its own minimum 24h quote volume. Changing one venue does
            not affect the others.
          </p>
          <div className="mt-2 grid gap-1">
            {VENUE_CATALOG.map((venue) => (
              <label key={venue.id} className="flex items-center gap-2">
                <VenueIcon venue={venue.id} size={14} />
                <span className="min-w-0 flex-1 truncate text-[12px] text-foreground">
                  {venue.label}
                </span>
                <Input
                  type="number"
                  min={0}
                  step={100_000}
                  value={draft.minVolumeByVenue?.[venue.id] ?? defaultMinVolume(venue.id)}
                  onChange={(event) => setVenueVolume(venue.id, event.target.value)}
                  className="h-6 w-32 text-right font-mono tabular-nums"
                />
              </label>
            ))}
          </div>
        </div>
      </div>
      ) : tab === 'ai' ? (
      <div>
        <div className="mb-3 flex items-center gap-2">
          <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
            AI assistant
          </span>
          {aiStatus?.configured ? (
            <Badge tone="positive">configured</Badge>
          ) : (
            <Badge tone="neutral">off</Badge>
          )}
          {aiStatus?.keySet ? (
            <Badge tone="primary">key saved</Badge>
          ) : aiStatus ? (
            <Badge tone="neutral">no key</Badge>
          ) : null}
          {aiFromEnv ? <Badge tone="neutral">env</Badge> : null}
        </div>
        {aiStatus?.configFile ? (
          <p className="mb-3 break-all text-[10px] leading-4 text-muted-foreground">
            Settings file: {aiStatus.configFile}
          </p>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field
              label="Provider"
              hint="Any OpenAI-compatible endpoint. Anthropic needs native support, so it is not listed."
            >
              <Select
                value={aiProvider}
                onChange={(event) => {
                  const id = event.target.value;
                  setAiProvider(id);
                  const preset = presetById(id);
                  if (preset) setAiBase(preset.baseUrl);
                }}
                disabled={aiFromEnv}
              >
                {AI_PROVIDERS.map((provider) => (
                  <option key={provider.id} value={provider.id}>
                    {provider.label}
                  </option>
                ))}
                <option value="custom">Custom endpoint…</option>
              </Select>
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field
              label="Base URL"
              hint="Usually ends in /v1; local servers need no key"
            >
              <Input
                value={aiBase}
                onChange={(event) => {
                  setAiBase(event.target.value);
                  setAiProvider(providerIdFor(event.target.value));
                }}
                placeholder="https://api.openai.com/v1"
                spellCheck={false}
                disabled={aiFromEnv}
              />
            </Field>
          </div>
          <Field label="Model" hint="Must support tool calling; vision is optional">
            <Input
              value={aiModel}
              onChange={(event) => setAiModel(event.target.value)}
              placeholder="google/gemini-2.5-flash"
              spellCheck={false}
              disabled={aiFromEnv}
            />
          </Field>
          <Field
            label="API key"
            hint={
              aiStatus?.keySet
                ? 'A key is saved; leave this blank to keep it'
                : 'Optional for local servers'
            }
          >
            <div className="flex items-center gap-2">
              <Input
                className="min-w-0 flex-1"
                type="password"
                value={aiKey}
                onChange={(event) => setAiKey(event.target.value)}
                placeholder={aiStatus?.keySet ? '••••••••' : 'sk-…'}
                autoComplete="off"
                disabled={aiFromEnv}
              />
              {aiStatus ? (
                aiStatus.keySet ? (
                  <Badge tone="primary">saved</Badge>
                ) : (
                  <Badge tone="neutral">not set</Badge>
                )
              ) : null}
            </div>
          </Field>
          <div className="sm:col-span-2">
            <Field
              label="Transcription model"
              hint="Whisper-compatible model on the same base URL; blank hides the mic"
            >
              <Input
                value={aiTranscribe}
                onChange={(event) => setAiTranscribe(event.target.value)}
                placeholder="whisper-1"
                spellCheck={false}
                disabled={aiFromEnv}
              />
            </Field>
          </div>
        </div>

        <p className="mt-2 text-[10px] text-muted-foreground/70">
          The sidecar stores these in your user profile, outside the app bundle, and never
          sends the key back to the window.{' '}
          {aiFromEnv
            ? 'AI_BASE_URL is set in the environment and overrides these fields.'
            : 'Saving applies immediately, no restart.'}
        </p>

        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Button
            variant="ghost"
            onClick={() => void clearAi()}
            disabled={aiBusy || aiFromEnv || !aiStatus?.configured}
          >
            Clear
          </Button>
          {aiNote ? <span className="text-[11px] text-positive">{aiNote}</span> : null}
          {aiError ? <span className="text-[11px] text-negative">{aiError}</span> : null}
        </div>

        <div className="mt-4 border-t border-border pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
              Skills
            </span>
            <Badge tone="neutral">{AI_SKILLS.length} built-in</Badge>
            {customCount > 0 ? (
              <Badge tone="primary">{customCount} custom</Badge>
            ) : null}
            <Button variant="ghost" onClick={() => setSkillsEditorOpen(true)}>
              Load skills…
            </Button>
          </div>
          <p className="mt-1.5 text-[10px] leading-4 text-muted-foreground/70">
            Edit custom skills as one Markdown document with YAML frontmatter
            blocks. Custom skills are listed in &lt;available_skills&gt; and load on
            demand via load_skill; changes apply immediately.
          </p>
          <p className="mt-1 text-[10px] text-muted-foreground/70">
            Built-in: {AI_SKILLS.map((skill) => skill.id).join(', ')}
          </p>
        </div>
      </div>
      ) : tab === 'alerts' ? (
      <div>
        <div className="mb-3 flex items-center gap-2">
          <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
            Alert channels
          </span>
          {tgStatus?.configured ? (
            <Badge tone="positive">Telegram on</Badge>
          ) : (
            <Badge tone="neutral">Telegram off</Badge>
          )}
          {tgStatus?.keySet ? <Badge tone="neutral">token saved</Badge> : null}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field
              label="Sound"
              hint="Played by every alert whose Sound channel is on; Save applies it"
            >
              <div className="flex items-center gap-2">
                <Select
                  className="min-w-0 flex-1"
                  value={draft.alertSound ?? 'beep'}
                  onChange={(event) =>
                    patch({ alertSound: event.target.value as AlertSoundId })
                  }
                >
                  {ALERT_SOUNDS.map((sound) => (
                    <option key={sound.value} value={sound.value}>
                      {sound.label}
                    </option>
                  ))}
                </Select>
                <Button
                  variant="ghost"
                  onClick={() => playAlertSound(draft.alertSound ?? 'beep')}
                >
                  Test
                </Button>
              </div>
            </Field>
          </div>
        </div>

        <p className="mt-2 text-[10px] text-muted-foreground/70">
          One tone for every alert; each rule&apos;s Sound toggle decides whether it
          plays. Toast and system notifications stay per rule.
        </p>

        <div className="mt-5 border-t border-border pt-4">
          <div className="mb-3 flex items-center gap-2">
            <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
              Telegram
            </span>
            {tgStatus?.configured ? (
              <Badge tone="positive">configured</Badge>
            ) : (
              <Badge tone="neutral">not set</Badge>
            )}
            {tgStatus?.chatId ? (
              <span className="truncate text-[10px] text-muted-foreground">
                chat {tgStatus.chatId}
              </span>
            ) : null}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label="Bot token"
              hint={
                tgStatus?.keySet
                  ? 'A token is saved; leave this blank to keep it'
                  : 'From @BotFather'
              }
            >
              <Input
                type="password"
                value={tgToken}
                onChange={(event) => setTgToken(event.target.value)}
                placeholder={tgStatus?.keySet ? '••••••••' : '123456:ABC…'}
                autoComplete="off"
                spellCheck={false}
                disabled={tgBusy || tgFromEnv}
              />
            </Field>
            <Field label="Chat ID" hint="Numeric id of the chat or channel">
              <Input
                value={tgChatId}
                onChange={(event) => setTgChatId(event.target.value)}
                placeholder="-100…"
                spellCheck={false}
                disabled={tgBusy || tgFromEnv}
              />
            </Field>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Button onClick={() => void saveTelegram()} disabled={tgBusy || tgFromEnv}>
              Save
            </Button>
            <Button
              variant="ghost"
              onClick={() => void sendTelegramTest()}
              disabled={tgBusy || !tgStatus?.configured}
            >
              Test message
            </Button>
            <Button
              variant="ghost"
              onClick={() => void clearTelegram()}
              disabled={tgBusy || tgFromEnv || !tgStatus?.configured}
            >
              Clear
            </Button>
            {tgNote ? <span className="text-[11px] text-positive">{tgNote}</span> : null}
            {tgError ? <span className="text-[11px] text-negative">{tgError}</span> : null}
          </div>

          <p className="mt-2 text-[10px] text-muted-foreground/70">
            {tgFromEnv
              ? 'TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID are set in the environment and override these fields.'
              : 'The sidecar stores the token in your user profile and never sends it back to the window. Saving applies immediately.'}
          </p>
        </div>
      </div>
      ) : (
      <div className="grid gap-3">
        <div className="divide-y divide-border overflow-hidden rounded-lg border border-border">
          <UpdatesRow
            title="Release notes"
            description="Show What's New popups after updates"
          >
            <Switch
              label="Release notes"
              checked={releaseNotes}
              onCheckedChange={(next) => {
                setReleaseNotes(next);
                setReleaseNotesEnabled(next);
              }}
            />
          </UpdatesRow>
          <UpdatesRow
            title="Check for updates automatically"
            description="Check when Screener starts and every 10 minutes while it runs"
          >
            <Switch
              label="Check for updates automatically"
              checked={updatePrefs.autoCheck}
              disabled={!updateStatus.available}
              onCheckedChange={(next) => void setUpdatePrefs({ autoCheck: next })}
            />
          </UpdatesRow>
          <UpdatesRow
            title="Install updates on quit"
            description="Automatically install downloaded updates when you quit Screener"
          >
            <Switch
              label="Install updates on quit"
              checked={updatePrefs.installOnQuit}
              disabled={!updateStatus.available}
              onCheckedChange={(next) => void setUpdatePrefs({ installOnQuit: next })}
            />
          </UpdatesRow>
          <UpdatesRow
            title="Check for updates"
            description={
              update.description ?? 'Manually check for updates and install if available'
            }
          >
            <Button
              variant="secondary"
              onClick={() => {
                if (update.run === 'install') {
                  installUpdate();
                  return;
                }
                void checkForUpdates().then((result) => {
                  if (!result.available) {
                    toast.error('Update checks are available in the desktop build.');
                  } else if (result.state === 'error') {
                    toast.error(result.message || 'Update check failed.');
                  } else if (result.state === 'idle') {
                    toast.success("You're running the latest version of Screener.");
                  } else if (result.state === 'available' || result.state === 'downloading') {
                    toast.info(
                      result.version
                        ? `Screener ${result.version} is downloading…`
                        : 'Downloading the update…',
                    );
                  } else if (result.state === 'downloaded') {
                    toast.success(
                      result.version
                        ? `Screener ${result.version} is ready to install.`
                        : 'The update is ready to install.',
                    );
                  }
                });
              }}
            >
              {update.label}
            </Button>
          </UpdatesRow>
        </div>
        <p className="text-[10px] text-muted-foreground/70">
          These settings apply immediately.
        </p>
      </div>
      )}
      {skillsEditorOpen ? (
        <Suspense fallback={null}>
          <SkillsEditorDialog
            open={skillsEditorOpen}
            onOpenChange={setSkillsEditorOpen}
            initialDocument={skillsDocument}
            theme={theme}
            onApply={onSkillsDocumentChange}
          />
        </Suspense>
      ) : null}
    </Modal>
  );
}
