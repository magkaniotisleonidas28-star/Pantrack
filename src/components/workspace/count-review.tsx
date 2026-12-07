'use client';
// Reviewing stock counts (decision 0013, step S5b): the "Counts to check" card on the manager's
// Home, and the Undo button used there and in the count history. Undo asks once before it
// saves a correcting count; both counts stay in the history.
import { useEffect, useState } from 'react';
import { ClipboardCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { CountFlagView } from '@/lib/d1-count-review';

async function send(body: Record<string, string>) {
  try {
    const response = await fetch('/api/inventory/count-review', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const result = (await response.json().catch(() => ({}))) as { error?: string };
    return response.ok ? null : result.error || 'Couldn’t save. Try again.';
  } catch {
    return 'Couldn’t save. Check the connection and try again.';
  }
}

/** Undo with one confirmation step; the operation id makes a retry the same undo. */
export function CountUndoButton({
  companyId,
  countId,
  label,
  onDone,
}: {
  companyId: string;
  countId: string;
  label: string;
  onDone: () => void;
}) {
  const [asking, setAsking] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [operationId] = useState(() => crypto.randomUUID());
  async function undo() {
    setBusy(true);
    setError('');
    const problem = await send({ action: 'undo', companyId, countId, operationId });
    setBusy(false);
    if (problem) setError(problem);
    else onDone();
  }
  if (!asking)
    return (
      <Button
        type="button"
        size="sm"
        variant="outline"
        aria-label={'Undo ' + label}
        onClick={() => setAsking(true)}
      >
        Undo
      </Button>
    );
  return (
    <span className="count-undo-confirm" role="group" aria-label={'Undo ' + label + '?'}>
      <span>Undo this count? Stock goes back to before it.</span>
      <Button type="button" size="sm" onClick={() => void undo()} disabled={busy}>
        {busy ? 'Undoing…' : 'Yes, undo'}
      </Button>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        onClick={() => setAsking(false)}
        disabled={busy}
      >
        Cancel
      </Button>
      {error && (
        <small className="error" role="alert">
          {error}
        </small>
      )}
    </span>
  );
}

/** Staff counts saved after "Are you sure?", for a manager to keep or undo. */
export function CountFlagsCard({
  companyId,
  productName,
  refreshKey,
  onChanged,
}: {
  companyId: string;
  productName: (id: string) => string;
  refreshKey: number;
  onChanged: () => void;
}) {
  const [flags, setFlags] = useState<CountFlagView[]>([]),
    [reload, setReload] = useState(0),
    [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    fetch('/api/inventory/count-review?companyId=' + encodeURIComponent(companyId), {
      cache: 'no-store',
    })
      .then(
        (response) =>
          (response.ok ? response.json() : { flags: [] }) as Promise<{ flags?: CountFlagView[] }>,
      )
      .then(
        (body: { flags?: CountFlagView[] }) => {
          if (live) setFlags(body.flags ?? []);
        },
        () => {},
      );
    return () => {
      live = false;
    };
  }, [companyId, refreshKey, reload]);
  const done = () => {
    setReload((n) => n + 1);
    onChanged();
  };
  async function keep(countId: string) {
    setError('');
    const problem = await send({ action: 'keep', companyId, countId });
    if (problem) setError(problem);
    else done();
  }
  if (!flags.length) return null;
  return (
    <section className="home-card count-flags" aria-labelledby="home-count-flags">
      <div className="home-card-head">
        <h2 id="home-count-flags">
          <ClipboardCheck size={16} aria-hidden="true" /> Counts to check
        </h2>
        <span className="count">{flags.length}</span>
      </div>
      <p className="home-small">
        Your team saved these after Pantrack asked “Are you sure?”. Keep them if they look right.
      </p>
      <ul className="count-flags-list">
        {flags.map((flag) => {
          const name = productName(flag.productId);
          return (
            <li key={flag.countId}>
              <div>
                <strong>{name}</strong>
                <span>
                  Counted {flag.counted}; Pantrack expected {flag.expected}.
                </span>
                <small>
                  {[
                    flag.name ?? 'No name',
                    flag.device,
                    new Date(flag.countedAt).toLocaleString(undefined, {
                      weekday: 'short',
                      hour: 'numeric',
                      minute: '2-digit',
                    }),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </div>
              <div className="count-flags-actions">
                <Button type="button" size="sm" onClick={() => void keep(flag.countId)}>
                  Looks right
                </Button>
                {flag.canUndo ? (
                  <CountUndoButton
                    companyId={companyId}
                    countId={flag.countId}
                    label={'the count of ' + name}
                    onDone={done}
                  />
                ) : (
                  <small>A later count replaced it.</small>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
