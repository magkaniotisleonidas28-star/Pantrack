'use client';
// "Keeps for N days" in a product's panel (expiry, R3b, decision 0016). Optional: products
// without it have no dates. Managers and the owner set or clear it; others only see it.
import { useState } from 'react';
import type { FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { KEEPS_FOR_MAX_DAYS, validKeepsFor } from '@/lib/delivery-dates';
import type { Product } from '@/lib/pantry';

const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`;

export default function KeepsForLine({
  product,
  canManage,
  onSave,
}: {
  product: Product;
  canManage: boolean;
  onSave?: (product: Product) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false),
    [value, setValue] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const keeps = validKeepsFor(product.keepsForDays) ? product.keepsForDays : null;
  const canEdit = canManage && !!onSave;

  async function store(next: number | null) {
    if (!onSave) return;
    setBusy(true);
    setError('');
    try {
      const { keepsForDays: _old, ...rest } = product;
      await onSave(next === null ? rest : { ...rest, keepsForDays: next });
      setEditing(false);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function save(event: FormEvent) {
    event.preventDefault();
    const n = Number(value.trim());
    if (!/^\d+$/.test(value.trim()) || !validKeepsFor(n)) {
      setError(`Enter whole days, 1 to ${KEEPS_FOR_MAX_DAYS}.`);
      return;
    }
    void store(n);
  }

  if (editing)
    return (
      <form className="cost-ask" onSubmit={save}>
        <label>
          Days it keeps after delivery
          <span>
            <Input
              inputMode="numeric"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              aria-label="Days it keeps"
              autoFocus
            />
            <span>days</span>
          </span>
        </label>
        <small className="keeps-for-hint">Dates start with the next delivery.</small>
        <div className="product-panel-actions">
          <Button size="sm" type="submit" disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </Button>
          {keeps !== null && (
            <Button
              size="sm"
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={() => void store(null)}
            >
              Stop tracking
            </Button>
          )}
          <Button
            size="sm"
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={() => {
              setEditing(false);
              setError('');
            }}
          >
            Cancel
          </Button>
        </div>
        {error && (
          <small className="error" role="alert">
            {error}
          </small>
        )}
      </form>
    );
  return (
    <span className={keeps !== null ? 'cost-value' : 'cost-missing'}>
      {keeps !== null ? days(keeps) + ' after delivery' : 'Not tracked'}
      {canEdit && (
        <button
          type="button"
          className="cost-change"
          onClick={() => {
            setValue(keeps !== null ? String(keeps) : '');
            setError('');
            setEditing(true);
          }}
        >
          {keeps !== null ? 'Change' : 'Set'}
        </button>
      )}
    </span>
  );
}
