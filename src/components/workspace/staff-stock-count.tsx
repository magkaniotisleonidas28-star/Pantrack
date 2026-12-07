'use client';
// Counting one product from the staff Stock list (decision 0013, step S5a). Staff count without
// approval; a count far from what Pantrack expects asks "Are you sure?" before it saves. A
// product bought in packs is counted as full packs plus loose units.
import { useState } from 'react';
import type { FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { ManagedInventoryRecord } from '@/lib/inventory-management-contract';
import { formatInUnit } from '@/lib/stock-pack-quantities';
import { staffTaskHeaders } from '@/lib/staff-task';

const NUMBER = /^(?:0|[1-9]\d{0,8})(?:\.\d{1,3})?$/;

/** The amount on hand in the product's stock unit, for showing. */
export function stockAmount(record: ManagedInventoryRecord) {
  return record.measurementUnit
    ? `${formatInUnit(record.onHand, record.measurementUnit)} ${record.stockUnitLabel}`
    : null;
}

export default function StaffStockCount({
  companyId,
  name,
  record,
  onSaved,
  onCancel,
  onStale,
}: {
  companyId: string;
  name: string;
  record: ManagedInventoryRecord;
  onSaved: (message: string) => void;
  onCancel: () => void;
  /** Stock changed since the list loaded (a sale or another count): reload it. */
  onStale: () => void;
}) {
  const pack =
    record.purchase && record.measurementUnit && record.purchase.quantity.minor !== '0'
      ? {
          label: record.purchase.label,
          size: formatInUnit(record.purchase.quantity, record.measurementUnit),
        }
      : null;
  const unit = record.stockUnitLabel;
  const [packs, setPacks] = useState(''),
    [loose, setLoose] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [farOff, setFarOff] = useState('');

  async function save(confirmFarOff: boolean) {
    const packCount = packs.trim() || '0',
      looseCount = loose.trim() || '0';
    if (!NUMBER.test(looseCount) || (pack && !/^(?:0|[1-9]\d{0,6})$/.test(packCount))) {
      setError(pack ? 'Enter whole packs and a number of loose ones.' : 'Enter a number.');
      return;
    }
    if (!packs.trim() && !loose.trim()) {
      setError('Enter what you counted. Enter 0 if there is none.');
      return;
    }
    setBusy(true);
    setError('');
    const common = {
      companyId,
      productId: record.productId,
      operationId: crypto.randomUUID(),
      expectedVersion: record.version,
      effectiveAt: new Date().toISOString(),
      note: '',
      ...(confirmFarOff ? { confirmFarOff: true } : {}),
    };
    const body = pack
      ? {
          ...common,
          action: 'packageStockExact',
          configId: record.configId,
          movement: 'count',
          quantity: {
            packages: packCount,
            remainder: looseCount,
            remainderUnitId: record.stockUnitId,
          },
        }
      : { ...common, action: 'countExact', amount: looseCount, unitId: record.stockUnitId };
    try {
      const response = await fetch('/api/inventory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...staffTaskHeaders() },
        body: JSON.stringify(body),
      });
      const result = (await response.json().catch(() => ({}))) as { error?: string; code?: string };
      if (response.ok) {
        onSaved(`${name} saved.`);
        return;
      }
      if (result.code === 'far_off')
        setFarOff(result.error || 'This count is far from what we expected.');
      else if (response.status === 409 || result.code === 'invalid_time') {
        // The list reloads underneath; what was typed stays, and the next save uses the new stock.
        onStale();
        setError('Stock changed while you were counting. Check your numbers and save again.');
      } else setError(result.error || 'Couldn’t save. Try again.');
    } catch {
      setError('Couldn’t save. Check the connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void save(false);
  }

  if (farOff)
    return (
      <div className="staff-count" role="alertdialog" aria-labelledby="staff-count-sure">
        <h3 id="staff-count-sure">Are you sure?</h3>
        <p>{farOff}</p>
        <div className="staff-count-actions">
          <Button type="button" variant="outline" onClick={() => setFarOff('')} disabled={busy}>
            Count again
          </Button>
          <Button type="button" onClick={() => void save(true)} disabled={busy}>
            {busy ? 'Saving…' : 'Save anyway'}
          </Button>
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </div>
    );

  return (
    <form className="staff-count" onSubmit={submit} aria-label={`Count ${name}`}>
      <div className="staff-count-fields">
        {pack && (
          <label>
            <span>
              Full {pack.label}
              <small>
                {' '}
                (holds {pack.size} {unit})
              </small>
            </span>
            <Input
              inputMode="numeric"
              autoComplete="off"
              value={packs}
              onChange={(e) => setPacks(e.target.value)}
              autoFocus
            />
          </label>
        )}
        <label>
          <span>{pack ? `Loose ${unit}` : `How many ${unit}`}</span>
          <Input
            inputMode="decimal"
            autoComplete="off"
            value={loose}
            onChange={(e) => setLoose(e.target.value)}
            autoFocus={!pack}
          />
        </label>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="staff-count-actions">
        <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy}>
          {busy ? 'Saving…' : 'Save count'}
        </Button>
      </div>
    </form>
  );
}
