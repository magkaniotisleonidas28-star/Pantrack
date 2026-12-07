'use client';
// Café account screens (decision 0013, step S3): setting up the café's PINs and this
// device, the PIN pad, the level and Lock control with the idle lock, and the owner's
// Devices & PINs page. The server decides every level; these screens only ask and show.
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  Delete,
  KeyRound,
  Laptop,
  Lock,
  ShieldAlert,
  Smartphone,
  Tablet,
  Unlock,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import AuthShell from '@/app/auth/auth-shell';
import { PIN_LENGTH, pinProblem, type PinLevel } from '@/lib/pin-rules';
import './cafe-access.css';

export type CafeSession = {
  device: null | {
    name: string;
    kind: 'tablet' | 'personal';
    level: 'staff' | 'manager' | 'owner';
    lockAt: number | null;
    idleMs: number;
  };
  freshPassword: boolean;
  /** Set for a sign-in made by an Owner PIN reset email, until it runs out or is used. */
  pinResetUntil?: number | null;
};

const LEVEL_NAME = { staff: 'Staff', manager: 'Manager', owner: 'Owner' } as const;

async function devices(body: Record<string, unknown>) {
  const response = await fetch('/api/devices', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown> & {
    error?: string;
  };
  return { ok: response.ok, status: response.status, data };
}

function minutesFrom(until: number) {
  const minutes = Math.max(1, Math.ceil((until - Date.now()) / 60_000));
  return minutes === 1 ? '1 minute' : `${minutes} minutes`;
}

/** A PIN field: digits only, hidden as typed, with the right keyboard on phones. */
function PinInput({
  label,
  value,
  onChange,
  max,
  autoFocus,
  id,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  max: number;
  autoFocus?: boolean;
  id: string;
}) {
  return (
    <label className="pin-field" htmlFor={id}>
      {label}
      <Input
        id={id}
        type="password"
        inputMode="numeric"
        autoComplete="off"
        autoFocus={autoFocus}
        maxLength={max}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, max))}
      />
    </label>
  );
}

/**
 * "Forgot the Owner PIN?": emails a one-time link to the café's owner account. Only that
 * inbox can reset the Owner PIN; the password can't.
 */
function ForgotOwnerPin({ companyId }: { companyId: string }) {
  const [state, setState] = useState<{ busy: boolean; text: string }>({ busy: false, text: '' });
  async function send() {
    setState({ busy: true, text: '' });
    try {
      const { ok, data } = await devices({ action: 'requestOwnerPinReset', companyId });
      const sentTo = (data.sentTo as string[] | undefined)?.join(' and ');
      setState({
        busy: false,
        text: ok
          ? `We emailed a link to ${sentTo}. Open it within 15 minutes to choose a new Owner PIN.`
          : data.error || 'Couldn’t send the email. Try again in a few minutes.',
      });
    } catch {
      setState({
        busy: false,
        text: 'Couldn’t reach Pantrack. Check the connection and try again.',
      });
    }
  }
  return (
    <div className="forgot-owner-pin">
      {state.text ? (
        <p role="status">{state.text}</p>
      ) : (
        <button
          type="button"
          className="forgot-owner-pin-link"
          disabled={state.busy}
          onClick={send}
        >
          {state.busy ? 'Sending…' : 'Forgot the Owner PIN?'}
        </button>
      )}
    </div>
  );
}

/** The number pad that opens Manager or Owner on this device. */
export function PinPad({
  companyId,
  open,
  onOpenChange,
  onUnlocked,
}: {
  companyId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUnlocked: (level: PinLevel) => void;
}) {
  const [pin, setPin] = useState(''),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false),
    [pausedUntil, setPausedUntil] = useState(0);
  // Closing clears what was typed and said.
  const setOpen = (next: boolean) => {
    if (!next) {
      setPin('');
      setMessage('');
    }
    onOpenChange(next);
  };
  // A pause ends on its own; the pad opens again then.
  useEffect(() => {
    if (!pausedUntil) return;
    const timer = setTimeout(
      () => {
        setPausedUntil(0);
        setMessage('');
      },
      Math.max(0, pausedUntil - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [pausedUntil]);
  const paused = pausedUntil > 0;
  async function submit(event?: FormEvent) {
    event?.preventDefault();
    if (busy || paused || pin.length < PIN_LENGTH.manager.min) return;
    setBusy(true);
    setMessage('');
    try {
      const { ok, data } = await devices({ action: 'unlock', companyId, pin });
      setPin('');
      if (ok) {
        onUnlocked(data.level as PinLevel);
        setOpen(false);
      } else if (data.status === 'wrong') {
        const left = Number(data.triesLeft);
        setMessage(
          left > 0
            ? `That PIN isn’t right. ${left} ${left === 1 ? 'try' : 'tries'} left before a pause.`
            : 'That PIN isn’t right.',
        );
      } else if (data.status === 'paused') {
        setPausedUntil(Number(data.until));
        setMessage(
          data.cafe
            ? `Too many wrong PINs at this café. Try again in ${minutesFrom(Number(data.until))}. The owner can see this.`
            : `Too many wrong PINs on this device. Try again in ${minutesFrom(Number(data.until))}.`,
        );
      } else setMessage(data.error || 'Couldn’t check the PIN. Try again.');
    } catch {
      setMessage('Couldn’t reach Pantrack. Check the connection and try again.');
    } finally {
      setBusy(false);
    }
  }
  const press = (digit: string) => {
    setMessage((m) => (paused ? m : ''));
    setPin((p) => (p.length < 8 ? p + digit : p));
  };
  return (
    <Dialog open={open} onOpenChange={(next) => !busy && setOpen(next)}>
      <DialogContent className="pin-pad-dialog">
        <DialogTitle>Enter a PIN</DialogTitle>
        <DialogDescription>
          The Manager PIN opens Manager; the Owner PIN opens Owner. This device locks again when
          it’s left alone.
        </DialogDescription>
        <form className="pin-pad" onSubmit={submit}>
          <input
            className="pin-pad-entry"
            aria-label="PIN"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            autoFocus
            maxLength={8}
            value={pin}
            disabled={paused}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
          />
          <div className="pin-pad-dots" aria-hidden="true">
            {Array.from({ length: Math.max(4, pin.length) }, (_, i) => (
              <span key={i} className={i < pin.length ? 'filled' : ''} />
            ))}
          </div>
          <p className="pin-pad-message" role="status" aria-live="polite">
            {message}
          </p>
          <div className="pin-pad-keys">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
              <button
                type="button"
                key={digit}
                disabled={busy || paused}
                onClick={() => press(digit)}
              >
                {digit}
              </button>
            ))}
            <button
              type="button"
              className="pin-pad-clear"
              disabled={busy || paused || !pin}
              onClick={() => setPin('')}
            >
              Clear
            </button>
            <button type="button" disabled={busy || paused} onClick={() => press('0')}>
              0
            </button>
            <button
              type="button"
              aria-label="Delete last digit"
              disabled={busy || paused || !pin}
              onClick={() => setPin((p) => p.slice(0, -1))}
            >
              <Delete size={20} aria-hidden="true" />
            </button>
          </div>
          <Button
            type="submit"
            className="pin-pad-submit"
            disabled={busy || paused || pin.length < 4}
          >
            {busy ? 'Checking…' : 'Unlock'}
          </Button>
          <ForgotOwnerPin companyId={companyId} />
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Shows this device's level with Unlock or Lock. While unlocked it reports use (at most once
 * a minute) and goes back to Staff on screen when the idle lock passes, as the server does.
 */
export function DeviceLevelControl({
  companyId,
  session,
  onChanged,
}: {
  companyId: string;
  session: CafeSession;
  onChanged: () => void;
}) {
  const device = session.device;
  const [padOpen, setPadOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [reportedLockAt, setReportedLockAt] = useState(0);
  const lastReport = useRef(0);
  // The server's lock time, or a later one once use was reported.
  const lockAt = device?.lockAt ? Math.max(device.lockAt, reportedLockAt) : null;
  const unlocked = !!device && device.level !== 'staff';
  useEffect(() => {
    if (!unlocked || !device) return;
    const used = () => {
      if (Date.now() - lastReport.current < 60_000) return;
      lastReport.current = Date.now();
      void devices({ action: 'active', companyId }).then(({ ok }) => {
        if (ok) setReportedLockAt(Date.now() + device.idleMs);
      });
    };
    const events = ['pointerdown', 'keydown', 'touchstart'] as const;
    for (const name of events) window.addEventListener(name, used, { passive: true });
    return () => {
      for (const name of events) window.removeEventListener(name, used);
    };
  }, [unlocked, device, companyId]);
  useEffect(() => {
    if (!unlocked || !lockAt) return;
    const timer = setTimeout(onChanged, Math.max(0, lockAt - Date.now()) + 500);
    const back = () => {
      if (document.visibilityState === 'visible' && Date.now() >= lockAt) onChanged();
    };
    document.addEventListener('visibilitychange', back);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', back);
    };
  }, [unlocked, lockAt, onChanged]);
  if (!device) return null;
  async function lock() {
    setBusy(true);
    try {
      await devices({ action: 'lock', companyId });
    } finally {
      setBusy(false);
      onChanged();
    }
  }
  return (
    <div className="device-level" data-level={device.level}>
      <span className="device-level-name" title={device.name}>
        {LEVEL_NAME[device.level]}
      </span>
      {unlocked ? (
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={lock}>
          <Lock size={15} aria-hidden="true" />
          Lock
        </Button>
      ) : (
        <Button type="button" variant="outline" size="sm" onClick={() => setPadOpen(true)}>
          <Unlock size={15} aria-hidden="true" />
          Unlock
        </Button>
      )}
      <PinPad
        companyId={companyId}
        open={padOpen}
        onOpenChange={setPadOpen}
        onUnlocked={() => {
          lastReport.current = Date.now();
          onChanged();
        }}
      />
    </div>
  );
}

/**
 * Opened from the Owner PIN reset email: choose a new Owner PIN. Only this sign-in can, once,
 * within 15 minutes of opening the link.
 */
export function OwnerPinReset({
  companyId,
  companyName,
  onDone,
}: {
  companyId: string;
  companyName: string;
  onDone: () => void;
}) {
  const [pin, setPin] = useState(''),
    [again, setAgain] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [done, setDone] = useState(false);
  const problem =
    (pin && pinProblem(pin, 'owner')) ||
    (again && pin !== again ? 'The two PINs don’t match.' : '');
  async function save(event: FormEvent) {
    event.preventDefault();
    if (problem || !pin || pin !== again) return;
    setBusy(true);
    setError('');
    try {
      const { ok, data } = await devices({ action: 'resetOwnerPin', companyId, pin });
      if (!ok) throw new Error(data.error || 'Couldn’t change the Owner PIN.');
      setPin('');
      setAgain('');
      setDone(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <AuthShell>
      <div className="cafe-setup">
        {done ? (
          <div className="cafe-setup-form" role="status">
            <h1>Owner PIN changed</h1>
            <p>
              Devices that were open as Owner are back to Staff. Next, set up this browser as a café
              tablet or your own device.
            </p>
            <Button type="button" className="auth-submit" onClick={onDone}>
              Continue
            </Button>
          </div>
        ) : (
          <form className="cafe-setup-form" onSubmit={save}>
            <h1>Choose a new Owner PIN</h1>
            <p>
              For {companyName}. It must be 6 to 8 digits and different from the Manager PIN. Only
              this browser can do this, for 15 minutes after opening the email.
            </p>
            <div className="cafe-setup-pins">
              <PinInput
                id="reset-owner-pin"
                label="New Owner PIN (6 to 8 digits)"
                value={pin}
                onChange={setPin}
                max={8}
                autoFocus
              />
              <PinInput
                id="reset-owner-pin-again"
                label="New Owner PIN again"
                value={again}
                onChange={setAgain}
                max={8}
              />
            </div>
            <p className="cafe-setup-hint" role="status" aria-live="polite">
              {problem || 'Avoid easy ones such as 123456 or a birthday.'}
            </p>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <Button
              type="submit"
              className="auth-submit"
              disabled={busy || !!problem || !pin || pin !== again}
            >
              {busy ? 'Saving…' : 'Save new Owner PIN'}
            </Button>
          </form>
        )}
        <div className="cafe-setup-footer">
          <a href="/auth/signout" target="_top">
            Sign out
          </a>
        </div>
      </div>
    </AuthShell>
  );
}

type SetupStep = 'password' | 'pins' | 'device';

/**
 * Sets up the café's PINs (the first time) and this browser as a café tablet or someone's
 * own device. Needs the café's owner account with its password entered in the last 5 minutes.
 */
export function CafeSetup({
  companyId,
  companyName,
  hasPins,
  freshPassword,
  email,
  onCancel,
}: {
  companyId: string;
  companyName: string;
  hasPins: boolean;
  freshPassword: boolean;
  email: string;
  onCancel?: () => void;
}) {
  const [step, setStep] = useState<SetupStep>(
    !freshPassword ? 'password' : hasPins ? 'device' : 'pins',
  );
  const [password, setPassword] = useState(''),
    [manager, setManager] = useState(''),
    [managerAgain, setManagerAgain] = useState(''),
    [owner, setOwner] = useState(''),
    [ownerAgain, setOwnerAgain] = useState(''),
    [kind, setKind] = useState<'tablet' | 'personal' | null>(null),
    [name, setName] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const afterPassword: SetupStep = hasPins ? 'device' : 'pins';
  async function confirmPassword(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reauthenticate', password }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(data.error || 'That password didn’t work.');
      setPassword('');
      setStep(afterPassword);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const pinError =
    (manager && pinProblem(manager, 'manager')) ||
    (managerAgain && manager !== managerAgain ? 'The two Manager PINs don’t match.' : '') ||
    (owner && pinProblem(owner, 'owner')) ||
    (ownerAgain && owner !== ownerAgain ? 'The two Owner PINs don’t match.' : '') ||
    (manager && owner && manager === owner ? 'The Manager and Owner PINs must be different.' : '');
  const pinsReady =
    !pinError && manager && owner && manager === managerAgain && owner === ownerAgain;
  async function savePins(event: FormEvent) {
    event.preventDefault();
    if (!pinsReady) return;
    setBusy(true);
    setError('');
    try {
      const { ok, status, data } = await devices({
        action: 'setPins',
        companyId,
        managerPin: manager,
        ownerPin: owner,
      });
      if (!ok && status === 403 && /password/i.test(data.error ?? '')) {
        setStep('password');
        throw new Error('Enter the café password again first.');
      }
      if (!ok) throw new Error(data.error || 'Couldn’t save the PINs.');
      setManager('');
      setManagerAgain('');
      setOwner('');
      setOwnerAgain('');
      setStep('device');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function register(event: FormEvent) {
    event.preventDefault();
    if (!kind || !name.trim()) return;
    setBusy(true);
    setError('');
    try {
      const { ok, status, data } = await devices({
        action: 'register',
        companyId,
        kind,
        name: name.trim(),
      });
      if (!ok && status === 403 && /password/i.test(data.error ?? '')) {
        setStep('password');
        throw new Error('Enter the café password again first.');
      }
      if (!ok) throw new Error(data.error || 'Couldn’t set up this device.');
      // The browser now holds this device's own sign-in; start again with it.
      location.reload();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  const choose = (value: 'tablet' | 'personal') => {
    setKind(value);
    setName((current) =>
      current && current !== 'Café tablet' && current !== 'My phone or laptop'
        ? current
        : value === 'tablet'
          ? 'Café tablet'
          : 'My phone or laptop',
    );
  };
  let body: ReactNode;
  if (step === 'password')
    body = (
      <form className="cafe-setup-form" onSubmit={confirmPassword}>
        <h1>Confirm the café password</h1>
        <p>Setting up PINs and devices needs the password for {email}.</p>
        <label className="pin-field">
          Password
          <Input
            type="password"
            autoComplete="current-password"
            autoFocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <Button type="submit" className="auth-submit" disabled={busy || !password}>
          {busy ? 'Checking…' : 'Continue'}
        </Button>
      </form>
    );
  else if (step === 'pins')
    body = (
      <form className="cafe-setup-form" onSubmit={savePins}>
        <p className="cafe-setup-step">Step 1 of 2</p>
        <h1>Create the café PINs</h1>
        <p>
          Staff use {companyName} without a PIN. The <strong>Manager PIN</strong> opens orders,
          suppliers, products, recipes and costs; managers share it. The <strong>Owner PIN</strong>{' '}
          also opens spending limits, PINs and devices; keep it to yourself.
        </p>
        <div className="cafe-setup-pins">
          <PinInput
            id="manager-pin"
            label="Manager PIN (4 to 8 digits)"
            value={manager}
            onChange={setManager}
            max={8}
            autoFocus
          />
          <PinInput
            id="manager-pin-again"
            label="Manager PIN again"
            value={managerAgain}
            onChange={setManagerAgain}
            max={8}
          />
          <PinInput
            id="owner-pin"
            label="Owner PIN (6 to 8 digits)"
            value={owner}
            onChange={setOwner}
            max={8}
          />
          <PinInput
            id="owner-pin-again"
            label="Owner PIN again"
            value={ownerAgain}
            onChange={setOwnerAgain}
            max={8}
          />
        </div>
        <p className="cafe-setup-hint" role="status" aria-live="polite">
          {pinError || 'Avoid easy ones such as 1234 or a birthday.'}
        </p>
        <Button type="submit" className="auth-submit" disabled={busy || !pinsReady}>
          {busy ? 'Saving…' : 'Save PINs'}
        </Button>
      </form>
    );
  else
    body = (
      <form className="cafe-setup-form" onSubmit={register}>
        {!hasPins && <p className="cafe-setup-step">Step 2 of 2</p>}
        <h1>Where is Pantrack being used?</h1>
        <p>This browser stays signed in to {companyName}. You can disconnect it at any time.</p>
        <div className="cafe-setup-choices" role="radiogroup" aria-label="This device">
          <button
            type="button"
            role="radio"
            aria-checked={kind === 'tablet'}
            className={kind === 'tablet' ? 'selected' : ''}
            onClick={() => choose('tablet')}
          >
            <Tablet size={24} aria-hidden="true" />
            <strong>Café tablet</strong>
            <span>
              Shared at the counter. Opens at Staff; a PIN opens more for 5 minutes at a time.
            </span>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={kind === 'personal'}
            className={kind === 'personal' ? 'selected' : ''}
            onClick={() => choose('personal')}
          >
            <span className="cafe-setup-icons" aria-hidden="true">
              <Smartphone size={22} />
              <Laptop size={22} />
            </span>
            <strong>My own phone or laptop</strong>
            <span>Yours alone. Asks for your PIN after 15 minutes unused.</span>
          </button>
        </div>
        {kind && (
          <label className="pin-field">
            Name for this device
            <Input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
          </label>
        )}
        <Button type="submit" className="auth-submit" disabled={busy || !kind || !name.trim()}>
          {busy ? 'Setting up…' : 'Set up this device'}
        </Button>
      </form>
    );
  return (
    <AuthShell>
      <div className="cafe-setup">
        {body}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="cafe-setup-footer">
          {onCancel && !busy && (
            <Button type="button" variant="ghost" onClick={onCancel}>
              Not now
            </Button>
          )}
          <a href="/auth/signout" target="_top">
            Sign out
          </a>
        </div>
      </div>
    </AuthShell>
  );
}

type DeviceRow = {
  id: string;
  kind: 'tablet' | 'personal';
  name: string;
  createdAt: number;
  lastSeenAt: number;
  current: boolean;
};
type Pause = { at: number; cafe: boolean; device: string | null };
type DevicesView = {
  devices: DeviceRow[];
  pins: { manager: boolean; owner: boolean };
  pauses: Pause[];
};

function when(at: number) {
  const minutes = Math.round((Date.now() - at) / 60_000);
  if (minutes < 2) return 'just now';
  if (minutes < 60) return `${minutes} minutes ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return hours === 1 ? '1 hour ago' : `${hours} hours ago`;
  return new Date(at).toLocaleDateString();
}

export function pauseText(pause: Pause) {
  return pause.cafe
    ? `PIN entry paused on every device after 20 wrong PINs in an hour, ${when(pause.at)}.`
    : `PIN entry paused on ${pause.device ?? 'a device'} after 5 wrong PINs, ${when(pause.at)}.`;
}

function useDevices(companyId: string) {
  const [data, setData] = useState<DevicesView | null>(null);
  const [error, setError] = useState('');
  const [round, setRound] = useState(0);
  useEffect(() => {
    // An answer for a café or round the screen has left is ignored.
    let current = true;
    fetch('/api/devices?companyId=' + encodeURIComponent(companyId))
      .then(async (response) => {
        const body = (await response.json()) as DevicesView & { error?: string };
        if (!response.ok) throw new Error(body.error || 'Couldn’t load devices.');
        if (!current) return;
        setData(body);
        setError('');
      })
      .catch((e: Error) => {
        if (current) setError(e.message);
      });
    return () => {
      current = false;
    };
  }, [companyId, round]);
  const load = useCallback(async () => setRound((n) => n + 1), []);
  return { data, error, load };
}

/** For the owner on Home: wrong-PIN pauses in the last week. */
export function PinPauseNotice({ companyId, onOpen }: { companyId: string; onOpen: () => void }) {
  const { data } = useDevices(companyId);
  if (!data?.pauses.length) return null;
  return (
    <div className="pin-pause-notice" role="status">
      <ShieldAlert size={18} aria-hidden="true" />
      <div>
        <strong>
          Wrong PINs paused PIN entry{' '}
          {data.pauses.length === 1 ? 'once' : `${data.pauses.length} times`} this week
        </strong>
        <span>{pauseText(data.pauses[0])}</span>
      </div>
      <Button type="button" variant="outline" size="sm" onClick={onOpen}>
        Devices & PINs
      </Button>
    </div>
  );
}

function ChangePin({
  companyId,
  level,
  onDone,
}: {
  companyId: string;
  level: PinLevel;
  onDone: (message: string) => void;
}) {
  const [current, setCurrent] = useState(''),
    [pin, setPin] = useState(''),
    [again, setAgain] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const problem =
    (pin && pinProblem(pin, level)) || (again && pin !== again ? 'The two PINs don’t match.' : '');
  async function save(event: FormEvent) {
    event.preventDefault();
    if (problem || !pin || pin !== again) return;
    setBusy(true);
    setError('');
    try {
      const { ok, data } = await devices({
        action: 'changePin',
        companyId,
        level,
        pin,
        ...(level === 'owner' ? { currentOwnerPin: current } : {}),
      });
      if (!ok)
        throw new Error(
          data.status === 'wrong'
            ? 'The current Owner PIN isn’t right.'
            : data.error || 'Couldn’t change the PIN.',
        );
      setCurrent('');
      setPin('');
      setAgain('');
      onDone(
        level === 'owner'
          ? 'Owner PIN changed. Devices opened with the old one are back to Staff.'
          : 'Manager PIN changed. Devices opened with the old one are back to Staff.',
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const { min, max } = PIN_LENGTH[level];
  return (
    <form className="change-pin" onSubmit={save}>
      <h3>{level === 'owner' ? 'Change the Owner PIN' : 'Change the Manager PIN'}</h3>
      <p>
        {level === 'owner'
          ? 'You’ll need the current Owner PIN.'
          : 'Do this when a manager leaves. Tell the other managers the new one.'}
      </p>
      {level === 'owner' && <ForgotOwnerPin companyId={companyId} />}
      {level === 'owner' && (
        <PinInput
          id="owner-pin-current"
          label="Current Owner PIN"
          value={current}
          onChange={setCurrent}
          max={8}
        />
      )}
      <PinInput
        id={level + '-pin-new'}
        label={`New ${level === 'owner' ? 'Owner' : 'Manager'} PIN (${min} to ${max} digits)`}
        value={pin}
        onChange={setPin}
        max={max}
      />
      <PinInput
        id={level + '-pin-new-again'}
        label="New PIN again"
        value={again}
        onChange={setAgain}
        max={max}
      />
      {(problem || error) && (
        <p className="error" role="alert">
          {problem || error}
        </p>
      )}
      <Button
        type="submit"
        variant="outline"
        disabled={
          busy || !!problem || !pin || pin !== again || (level === 'owner' && current.length < 6)
        }
      >
        {busy ? 'Saving…' : 'Change PIN'}
      </Button>
    </form>
  );
}

/** The owner's page: devices, PINs and wrong-PIN pauses. */
export function DevicesPage({
  companyId,
  session,
  onSetUp,
  onChanged,
}: {
  companyId: string;
  session: CafeSession;
  onSetUp?: () => void;
  onChanged: () => void;
}) {
  const { data, error, load } = useDevices(companyId);
  const [removing, setRemoving] = useState<DeviceRow | null>(null),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false),
    [failure, setFailure] = useState('');
  async function disconnect() {
    if (!removing) return;
    setBusy(true);
    setFailure('');
    try {
      const { ok, data: body } = await devices({
        action: 'disconnect',
        companyId,
        id: removing.id,
      });
      if (!ok) throw new Error(body.error || 'Couldn’t disconnect it.');
      if (removing.current) {
        location.reload();
        return;
      }
      setNotice(`${removing.name} disconnected. It will need the café password to sign in again.`);
      setRemoving(null);
      await load();
    } catch (e) {
      setFailure((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="devices-page">
      <div className="page-heading">
        <div>
          <h1>Devices & PINs</h1>
        </div>
      </div>
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {(error || failure) && (
        <p className="error" role="alert">
          {error || failure}
        </p>
      )}
      {data && !data.pins.owner && (
        <div className="cafe-setup-callout">
          <KeyRound size={20} aria-hidden="true" />
          <div>
            <strong>Set up café PINs</strong>
            <span>
              Use one shared tablet for the team, with a Manager PIN and an Owner PIN for the rest.
              After this, the password alone only opens Staff.
            </span>
          </div>
          {onSetUp && !session.device && <Button onClick={onSetUp}>Set up PINs</Button>}
        </div>
      )}
      {data && data.pauses.length > 0 && (
        <section className="devices-section">
          <h2>Wrong-PIN pauses this week</h2>
          <ul className="devices-pauses">
            {data.pauses.map((pause) => (
              <li key={pause.at + String(pause.device)}>{pauseText(pause)}</li>
            ))}
          </ul>
        </section>
      )}
      <section className="devices-section">
        <h2>Signed-in devices</h2>
        {!data ? (
          <p role="status">Loading…</p>
        ) : data.devices.length === 0 ? (
          <p className="devices-empty">No devices yet.</p>
        ) : (
          <ul className="devices-list">
            {data.devices.map((device) => (
              <li key={device.id}>
                {device.kind === 'tablet' ? (
                  <Tablet size={20} aria-hidden="true" />
                ) : (
                  <Smartphone size={20} aria-hidden="true" />
                )}
                <div>
                  <strong>
                    {device.name}
                    {device.current && <span className="device-current">This device</span>}
                  </strong>
                  <small>
                    {device.kind === 'tablet' ? 'Café tablet' : 'Own phone or laptop'} · last used{' '}
                    {when(device.lastSeenAt)}
                  </small>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  aria-label={'Disconnect ' + device.name}
                  onClick={() => {
                    setFailure('');
                    setRemoving(device);
                  }}
                >
                  Disconnect
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
      {data?.pins.owner && session.device && (
        <section className="devices-section devices-pins">
          <h2>PINs</h2>
          <ChangePin
            companyId={companyId}
            level="manager"
            onDone={(message) => {
              setNotice(message);
              onChanged();
            }}
          />
          <ChangePin
            companyId={companyId}
            level="owner"
            onDone={(message) => {
              setNotice(message);
              onChanged();
            }}
          />
        </section>
      )}
      <AlertDialog open={!!removing} onOpenChange={(open) => !open && !busy && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogTitle>Disconnect {removing?.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            {removing?.current
              ? 'This is the device you’re using. It will be signed out now.'
              : 'It will be signed out the next time it’s used.'}{' '}
            Signing in again needs the café email and password.
          </AlertDialogDescription>
          {failure && (
            <p className="error" role="alert">
              {failure}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Keep</AlertDialogCancel>
            <Button variant="destructive" disabled={busy} onClick={disconnect}>
              {busy ? 'Disconnecting…' : 'Disconnect'}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
