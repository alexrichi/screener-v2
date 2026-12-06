import { useEffect, useMemo, useRef, useState } from 'react';
import { Bell } from 'lucide-react';
import type {
  AlertFrequency,
  AlertNotificationPrefs,
  ChartAlertRule,
} from '../types';
import { addAlertRule, defaultNotifyPrefs, updateAlertRule } from '../lib/alerts';
import { alertDraftFromRule, type AlertDraft } from '../lib/alertSites';
import { spotSymbol } from '../lib/binance';
import { fetchTelegramStatus, telegramConfigured } from '../lib/telegram';
import { timeframeLabel } from '../lib/timeframe';
import { Modal } from '../ui/overlays';
import { Button, Segmented, Select } from '../ui/primitives';

const CONDITION_PREFIX = 'condition:';
const ANY_ALERT = 'alert';

function choiceValue(site: string): string {
  return `${CONDITION_PREFIX}${site}`;
}

function choiceLabel(choice: string): string {
  return choice === ANY_ALERT ? 'Any alert' : choice.slice(CONDITION_PREFIX.length);
}

function defaultName(symbol: string, choice: string): string {
  return `${spotSymbol(symbol)} ${choiceLabel(choice)}`;
}

function newId(): string {
  return `alert-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

const checkboxClass = 'size-3.5 shrink-0 accent-primary';

export function CreateAlertDialog({
  draft,
  editRule,
  onClose,
}: {
  draft: AlertDraft | null;
  editRule?: ChartAlertRule | null;
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  const [nameTouched, setNameTouched] = useState(false);
  const [choice, setChoice] = useState('');
  const [frequency, setFrequency] = useState<AlertFrequency>('once-per-bar-close');
  const [notify, setNotify] = useState<AlertNotificationPrefs>(() =>
    defaultNotifyPrefs(telegramConfigured()),
  );
  const [error, setError] = useState<string | null>(null);
  const [lastDraft, setLastDraft] = useState<AlertDraft | null>(null);
  const telegramTouched = useRef(false);

  const edit = editRule ?? null;
  const editDraft = useMemo(() => (edit ? alertDraftFromRule(edit) : null), [edit]);
  const active = editDraft ?? draft;

  // The dialog is remounted by key when a new draft arrives; seed once.
  if (active !== lastDraft) {
    setLastDraft(active);
    telegramTouched.current = false;
    if (edit) {
      setName(edit.name);
      setNameTouched(true);
      setChoice(
        edit.includeAlert
          ? ANY_ALERT
          : edit.sites[0]
            ? choiceValue(edit.sites[0])
            : active && active.sites[0]
              ? choiceValue(active.sites[0])
              : '',
      );
      setFrequency(edit.frequency);
      setNotify({ ...edit.notify });
    } else {
      const initial = active
        ? active.sites.length > 0
          ? choiceValue(active.sites[0]!)
          : active.hasAlert
            ? ANY_ALERT
            : ''
        : '';
      setName(active && initial ? defaultName(active.symbol, initial) : '');
      setNameTouched(false);
      setChoice(initial);
      setFrequency('once-per-bar-close');
      setNotify(defaultNotifyPrefs(telegramConfigured()));
    }
    setError(null);
  }

  // The status can arrive after the dialog opened; only fill the box while the
  // user has not made a choice of their own.
  useEffect(() => {
    if (!draft || editRule) return;
    let cancelled = false;
    void fetchTelegramStatus()
      .then((status) => {
        if (cancelled || telegramTouched.current) return;
        setNotify((current) =>
          current.telegram === status.configured
            ? current
            : { ...current, telegram: status.configured },
        );
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [draft, editRule]);

  const pick = (value: string) => {
    setChoice(value);
    if (!nameTouched && active) setName(defaultName(active.symbol, value));
  };

  const submit = () => {
    if (!active) return;
    if (!choice) {
      setError('This script has no selectable alert condition.');
      return;
    }
    const includeAlert = choice === ANY_ALERT;
    const sites = includeAlert ? [] : [choice.slice(CONDITION_PREFIX.length)];
    const ruleName = name.trim() || defaultName(active.symbol, choice);
    if (edit) {
      const updated = updateAlertRule(edit.id, {
        name: ruleName,
        sites,
        includeAlert,
        frequency,
        notify,
      });
      if (!updated) {
        setError('The alert could not be saved. Remove an old alert and try again.');
        return;
      }
      onClose();
      return;
    }
    const rule = addAlertRule({
      version: 1,
      id: newId(),
      kind: 'chart',
      name: ruleName,
      target: {
        kind: 'instrument',
        venue: active.venue,
        velaSymbol: active.velaSymbol,
        symbol: active.symbol,
      },
      timeframe: active.timeframe,
      script: active.source,
      inputs: active.inputs,
      sites,
      includeAlert,
      frequency,
      notify,
      indicatorTitle: active.indicatorTitle,
      enabled: true,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      lastFiredAt: null,
      fireCount: 0,
    });
    if (!rule) {
      setError('The alert could not be saved. Remove an old alert and try again.');
      return;
    }
    onClose();
  };

  return (
    <Modal
      open={active !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={edit ? 'Edit alert' : active ? `Alert on ${active.indicatorTitle}` : 'Create alert'}
      description={
        active
          ? `${active.velaSymbol} · ${timeframeLabel(active.timeframe)} · runs without the chart`
          : undefined
      }
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit}>
            <Bell className="size-3.5" />
            {edit ? 'Save changes' : 'Create alert'}
          </Button>
        </>
      }
    >
      {active ? (
        <div className="flex flex-col gap-4 text-[12px]">
          <p className="text-[11px] text-muted-foreground">
            On <span className="font-mono text-foreground">{active.velaSymbol}</span> ·{' '}
            {timeframeLabel(active.timeframe)}
          </p>

          <div className="flex flex-col gap-1">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-muted-foreground">Watch</span>
              {active.sites.length > 0 || active.hasAlert ? (
                <Select value={choice} onChange={(event) => pick(event.target.value)}>
                  {active.sites.map((site) => (
                    <option key={site} value={choiceValue(site)}>
                      {site}
                    </option>
                  ))}
                  {active.hasAlert ? <option value={ANY_ALERT}>Any alert() call</option> : null}
                </Select>
              ) : (
                <p className="text-[11px] text-negative">
                  This script has no alertcondition or alert() calls.
                </p>
              )}
            </label>
            <p className="text-[11px] text-muted-foreground">
              Fires whenever the script&apos;s own condition is met, as its author wrote it.
            </p>
            {active.untitled > 0 ? (
              <p className="text-[11px] text-muted-foreground">
                {active.untitled} alertcondition call
                {active.untitled === 1 ? '' : 's'} without a static title cannot be selected.
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-1">
            <span className="text-[11px] text-muted-foreground">When</span>
            <Segmented
              value={frequency}
              onChange={setFrequency}
              options={[
                { value: 'once', label: 'Only once' },
                { value: 'once-per-bar-close', label: 'Once per bar close' },
              ]}
            />
            <p className="text-[11px] text-muted-foreground">
              Fires when a bar closes with the condition met.
            </p>
          </div>

          <label className="flex flex-col gap-1">
            <span className="text-[11px] text-muted-foreground">Name</span>
            <input
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setNameTouched(true);
              }}
              placeholder={choice ? defaultName(active.symbol, choice) : ''}
              className="h-8 rounded-md border border-border bg-background px-2 text-[12px] text-foreground outline-none focus:border-primary"
            />
          </label>

          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] text-muted-foreground">Notify</span>
            {(
              [
                ['toast', 'In-app toast'],
                ['sound', 'Sound'],
                ['system', 'System notification'],
                ['telegram', 'Telegram'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 text-foreground">
                <input
                  type="checkbox"
                  checked={notify[key]}
                  onChange={(event) => {
                    if (key === 'telegram') telegramTouched.current = true;
                    setNotify((current) => ({ ...current, [key]: event.target.checked }));
                  }}
                  className={checkboxClass}
                />
                <span>{label}</span>
              </label>
            ))}
          </div>

          {error ? <p className="text-[11px] text-negative">{error}</p> : null}
        </div>
      ) : null}
    </Modal>
  );
}
