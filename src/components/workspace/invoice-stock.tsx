'use client';
// R4h (the owner's choice, 2026-12-10): on a confirmed invoice, managers and the owner add what
// arrived to stock. Amounts are filled in from the lines in whole buying units; the person checks
// them, unticks what didn't arrive, and adds. Products recorded that day or counted since are
// shown but not offered, so nothing is counted twice.
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { StatusBadge } from '@/components/ui/status-badge';
import {
  INVOICE_STOCK_MAX_PACKAGES,
  type InvoiceDetail,
  type InvoiceStockItem,
  type InvoiceStockOffer,
} from '@/lib/supplier-invoice-contract';
import { plural } from '@/lib/unit-preferences';

/** A calendar day ("2026-12-10") as "Dec 10", the same day in any time zone. */
const day = (value: string) =>
  new Date(`${value}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const amount = (item: Pick<InvoiceStockItem, 'packages' | 'unitLabel'>) =>
  item.packages === null ? '' : `${item.packages} ${plural(item.unitLabel, item.packages)}`;
const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

const NOTE: Record<Exclude<InvoiceStockItem['status'], 'ready'>, string> = {
  added: 'Added',
  recorded: 'Already recorded that day',
  counted: 'Counted since: already in stock',
  unit: 'Units unclear: add it in Stock',
};

export default function InvoiceStock({
  companyId,
  invoiceId,
  offer,
  onAdded,
  onStale,
}: {
  companyId: string;
  invoiceId: string;
  offer: InvoiceStockOffer;
  onAdded: (next: InvoiceDetail) => void;
  /** Stock changed since the list loaded: load it again (anything added shows as added). */
  onStale: () => void;
}) {
  const ready = offer.items.filter((item) => item.status === 'ready');
  const [unticked, setUnticked] = useState<Set<string>>(new Set());
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const count = (item: InvoiceStockItem) => counts[item.productId] ?? String(item.packages ?? '');
  const chosen = ready.filter((item) => !unticked.has(item.productId));
  const valid = (text: string) =>
    /^[1-9]\d*$/.test(text.trim()) && Number(text) <= INVOICE_STOCK_MAX_PACKAGES;
  const allAdded = offer.items.every((item) => item.status !== 'ready');

  async function add() {
    if (!chosen.length) return;
    if (chosen.some((item) => !valid(count(item)))) {
      setProblem(`Enter whole numbers from 1 to ${INVOICE_STOCK_MAX_PACKAGES.toLocaleString()}.`);
      return;
    }
    setBusy(true);
    setProblem('');
    try {
      const response = await fetch('/api/invoices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          companyId,
          action: 'stock',
          invoiceId,
          items: chosen.map((item) => ({
            productId: item.productId,
            packages: Number(count(item)),
          })),
          timeZone: timeZone(),
        }),
      });
      const answer = (await response.json().catch(() => ({}))) as InvoiceDetail & {
        error?: string;
      };
      if (!response.ok) {
        setProblem(answer.error ?? 'Stock wasn’t added. Try again.');
        if (response.status === 409) onStale();
        return;
      }
      setUnticked(new Set());
      setCounts({});
      onAdded(answer);
    } catch {
      setProblem('No connection. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="invoice-stock" role="group" aria-label="Add to stock">
      <div className="invoice-stock-head">
        <strong>{allAdded ? 'Stock' : 'Add to stock'}</strong>
        <small>
          {allAdded
            ? `Delivered ${day(offer.deliveredOn)}`
            : `Delivered ${day(offer.deliveredOn)}. Check the amounts.`}
        </small>
      </div>
      <ul>
        {offer.items.map((item) =>
          item.status === 'ready' ? (
            <li key={item.productId} className="invoice-stock-ready">
              <label>
                <input
                  type="checkbox"
                  checked={!unticked.has(item.productId)}
                  disabled={busy}
                  onChange={(event) => {
                    const next = new Set(unticked);
                    if (event.target.checked) next.delete(item.productId);
                    else next.add(item.productId);
                    setUnticked(next);
                  }}
                />
                <span>{item.productName}</span>
              </label>
              <span className="invoice-stock-amount">
                <Input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={INVOICE_STOCK_MAX_PACKAGES}
                  step={1}
                  value={count(item)}
                  disabled={busy || unticked.has(item.productId)}
                  aria-label={`${item.productName}: ${plural(item.unitLabel, 2)}`}
                  onChange={(event) =>
                    setCounts({ ...counts, [item.productId]: event.target.value })
                  }
                />
                <small>{plural(item.unitLabel, Number(count(item)) || 2)}</small>
              </span>
              {item.useBy && <small className="invoice-stock-note">Use by {day(item.useBy)}</small>}
            </li>
          ) : (
            <li key={item.productId}>
              <span>{item.productName}</span>
              {item.status === 'added' ? (
                <StatusBadge tone="good">
                  {item.packages === null ? NOTE.added : `${NOTE.added} · ${amount(item)}`}
                </StatusBadge>
              ) : (
                <small>{NOTE[item.status]}</small>
              )}
            </li>
          ),
        )}
      </ul>
      {ready.length > 0 && (
        <Button type="button" disabled={busy || !chosen.length} onClick={() => void add()}>
          {busy
            ? 'Adding…'
            : chosen.length === 1
              ? 'Add 1 to stock'
              : `Add ${chosen.length} to stock`}
        </Button>
      )}
      {problem && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}
