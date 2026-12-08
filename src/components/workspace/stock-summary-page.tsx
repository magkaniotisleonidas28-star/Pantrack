'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { StockSummaryOutcome, StockSummaryStatus } from '@/lib/stock-summary-contract';
import './purchase-order-drafts.css';

const labels: Record<StockSummaryOutcome, string> = {
  pending: 'Check in progress',
  no_alerts: 'No alerts',
  accepted: 'Accepted by mail provider',
  failed: 'Failed',
  held: 'Held for review',
  skipped: 'Skipped',
};

export default function StockSummaryPage({ companyId }: { companyId: string }) {
  const [view, setView] = useState<StockSummaryStatus | null>(null);
  const [zone, setZone] = useState('');
  const [password, setPassword] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const zones = [...new Set(['UTC', ...Intl.supportedValuesOf('timeZone')])];

  useEffect(() => {
    const abort = new AbortController();
    void fetch(`/api/stock-summary?${new URLSearchParams({ companyId })}`, {
      cache: 'no-store',
      signal: abort.signal,
    })
      .then(async (response) => {
        const data = (await response.json()) as StockSummaryStatus & { error?: string };
        if (!response.ok) throw new Error(data.error);
        setView(data);
        setZone(data.timeZone?.name ?? '');
      })
      .catch((failure: unknown) => {
        if (!abort.signal.aborted)
          setError(
            failure instanceof Error ? failure.message : 'Could not load stock summary settings.',
          );
      });
    return () => abort.abort();
  }, [companyId]);

  async function save(body: Record<string, unknown>, success: string) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/stock-summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...body, companyId }),
      });
      const data = (await response.json()) as StockSummaryStatus & { error?: string };
      if (!response.ok) throw new Error(data.error);
      setView(data);
      if (body.action === 'set_time_zone') setZone(data.timeZone?.name ?? '');
      setNotice(success);
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : 'Could not save stock summary settings.',
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  function changeZone(event: FormEvent) {
    event.preventDefault();
    if (!view || lock.current) return;
    void save(
      {
        action: 'set_time_zone',
        expectedVersion: view.timeZone?.version ?? 0,
        timeZone: zone.trim(),
        password,
      },
      'Café time zone saved.',
    );
    setPassword('');
  }

  function changeConsent(enabled: boolean) {
    if (!view) return;
    void save(
      {
        action: 'set_consent',
        expectedVersion: view.version,
        enabled,
        ...(enabled && {
          expectedEmail: view.ownerEmail,
          expectedZoneVersion: view.timeZone?.version,
        }),
      },
      enabled
        ? 'Stock summary is on.'
        : 'Stock summary is off. A message already handed off may still arrive.',
    );
  }

  return (
    <section className="po-preview" aria-labelledby="stock-summary-title">
      <div className="po-heading">
        <div>
          <h1 id="stock-summary-title">Stock summary</h1>
          <p>Email the owner a morning summary when there are stock alerts.</p>
        </div>
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="notice">
          {notice}
        </p>
      )}
      {!view && !error && <p role="status">Loading stock summary settings…</p>}
      {view && (
        <>
          <section className="po-section" aria-label="Daily email">
            <h2>Daily email</h2>
            <dl className="po-fields">
              <div>
                <dt>Verified owner inbox</dt>
                <dd>{view.ownerEmail ?? 'No single verified owner inbox'}</dd>
              </div>
              <div>
                <dt>Last check</dt>
                <dd>
                  {view.lastCheck
                    ? `${labels[view.lastCheck.outcome]} · ${view.lastCheck.date}`
                    : 'No checks yet'}
                </dd>
                {view.lastCheck && <small>Receipt {view.lastCheck.reference}</small>}
              </div>
            </dl>
            {!view.sendingAvailable && <p>Sending is paused on this site or for this café.</p>}
            {view.needsConfirmation && <p>Confirm the verified inbox to resume sending.</p>}
            {!view.timeZone && <p>Set the café time zone before turning on the email.</p>}
            <div className="inventory-actions">
              <Button
                type="button"
                role="switch"
                aria-label="Daily stock summary"
                aria-checked={view.enabled}
                disabled={busy || (!view.enabled && (!view.timeZone || !view.ownerEmail))}
                onClick={() => changeConsent(!view.enabled)}
              >
                {view.enabled ? 'On' : 'Off'}
              </Button>
              {view.needsConfirmation && (
                <Button
                  variant="outline"
                  disabled={busy || !view.ownerEmail || !view.timeZone}
                  onClick={() => changeConsent(true)}
                >
                  Confirm inbox
                </Button>
              )}
            </div>
          </section>
          <form className="po-section" onSubmit={changeZone}>
            <fieldset disabled={busy || !view.ownerEmail}>
              <legend>Café time zone</legend>
              <p>
                Shared across Pantrack. The summary uses this time zone starting the following local
                morning.
              </p>
              <label className="po-source">
                Time zone
                <Input
                  list="stock-summary-zones"
                  required
                  maxLength={64}
                  value={zone}
                  placeholder="America/New_York"
                  onChange={(event) => setZone(event.target.value)}
                />
              </label>
              <datalist id="stock-summary-zones">
                {zones.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
              <label className="po-source">
                Current password
                <Input
                  type="password"
                  autoComplete="current-password"
                  required
                  maxLength={1024}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </label>
              <div className="inventory-actions">
                <Button
                  type="submit"
                  disabled={!password || !zone.trim() || zone.trim() === view.timeZone?.name}
                >
                  Save time zone
                </Button>
              </div>
            </fieldset>
          </form>
        </>
      )}
    </section>
  );
}
