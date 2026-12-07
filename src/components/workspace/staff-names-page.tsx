'use client';
// Staff names (decision 0013, step S4b): managers and the owner keep the list the café
// tablet shows as "Who's this?"; the owner can switch names off. Also shows who made recent
// waste entries, run-out reports and delivery counts.
import { useEffect, useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import './staff-names-page.css';

type Entry = {
  operationId: string;
  kind: 'waste' | 'run_out' | 'delivery_count' | 'count';
  name: string | null;
  skipped: boolean;
  device: string | null;
  level: string;
  at: number;
};
type View = { enabled: boolean; names: { id: string; name: string }[]; entries?: Entry[] };

const KIND = {
  waste: 'Waste',
  run_out: 'Ran out',
  delivery_count: 'Delivery count',
  count: 'Stock count',
} as const;
const LEVEL: Record<string, string> = { staff: 'Staff', manager: 'Manager', owner: 'Owner' };

async function send(body: Record<string, unknown>) {
  const response = await fetch('/api/staff-names', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await response.json().catch(() => ({}))) as { error?: string };
  if (!response.ok) throw new Error(data.error || 'Couldn’t save. Try again.');
}

export default function StaffNamesPage({ companyId, role }: { companyId: string; role: string }) {
  const [view, setView] = useState<View | null>(null),
    [round, setRound] = useState(0),
    [name, setName] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    fetch('/api/staff-names?companyId=' + encodeURIComponent(companyId))
      .then(async (response) => {
        const body = (await response.json()) as View & { error?: string };
        if (!response.ok) throw new Error(body.error || 'Couldn’t load the names.');
        if (current) setView(body);
      })
      .catch((e: Error) => {
        if (current) setError(e.message);
      });
    return () => {
      current = false;
    };
  }, [companyId, round]);
  async function act(body: Record<string, unknown>, after?: () => void) {
    setBusy(true);
    setError('');
    try {
      await send({ companyId, ...body });
      after?.();
      setRound((n) => n + 1);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function add(event: FormEvent) {
    event.preventDefault();
    if (name.trim()) void act({ action: 'add', name }, () => setName(''));
  }
  return (
    <section className="staff-names-page">
      <div className="page-heading">
        <div>
          <h1>Staff names</h1>
        </div>
      </div>
      <p className="staff-names-intro">
        On the café tablet, staff tap their name before recording waste, a run-out or a delivery
        count, or tap Skip. A name is a note of who said they did it, not proof.
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {view && (
        <>
          <div className="staff-names-setting">
            <div>
              <strong>Ask staff for their name</strong>
              <span>
                {view.enabled
                  ? 'On: the tablet asks “Who’s this?” as each task starts.'
                  : 'Off: the tablet doesn’t ask, and entries show only the device.'}
              </span>
            </div>
            {role === 'owner' ? (
              <Switch
                aria-label="Ask staff for their name"
                checked={view.enabled}
                disabled={busy}
                onCheckedChange={(enabled) => void act({ action: 'setEnabled', enabled })}
              />
            ) : (
              <span className="staff-names-owner-only">Only the owner can change this.</span>
            )}
          </div>
          <section className="staff-names-section">
            <h2>Names on the tablet</h2>
            <form className="staff-names-add" onSubmit={add}>
              <label className="sr-only" htmlFor="staff-name">
                Name
              </label>
              <Input
                id="staff-name"
                placeholder="Add a name, such as Maria"
                maxLength={40}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <Button type="submit" disabled={busy || !name.trim()}>
                <Plus size={16} aria-hidden="true" />
                Add
              </Button>
            </form>
            {view.names.length === 0 ? (
              <p className="staff-names-empty">
                No names yet. With no names, the tablet doesn’t ask.
              </p>
            ) : (
              <ul className="staff-names-list">
                {view.names.map((n) => (
                  <li key={n.id}>
                    <span>{n.name}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      aria-label={'Remove ' + n.name}
                      disabled={busy}
                      onClick={() => void act({ action: 'remove', id: n.id })}
                    >
                      Remove
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="staff-names-section">
            <h2>Recent staff entries</h2>
            {!view.entries?.length ? (
              <p className="staff-names-empty">Nothing recorded yet.</p>
            ) : (
              <div className="staff-entries">
                <table>
                  <thead>
                    <tr>
                      <th>When</th>
                      <th>What</th>
                      <th>Who</th>
                      <th>Device</th>
                      <th>Level</th>
                    </tr>
                  </thead>
                  <tbody>
                    {view.entries.map((entry) => (
                      <tr key={entry.operationId}>
                        <td>{new Date(entry.at).toLocaleString()}</td>
                        <td>{KIND[entry.kind]}</td>
                        <td>
                          {entry.name ?? (
                            <span className="staff-entry-none">
                              {entry.skipped ? 'Skipped' : 'No name'}
                            </span>
                          )}
                        </td>
                        <td>{entry.device ?? 'Signed in with the password'}</td>
                        <td>{LEVEL[entry.level] ?? entry.level}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </section>
  );
}
