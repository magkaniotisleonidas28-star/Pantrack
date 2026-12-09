'use client';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import type { ExpiryReminder } from '@/lib/expiry-reminders';
import { sendSaveRequest, wasteEffectiveAt } from '@/lib/waste-client';
import type { WasteSubmission } from '@/lib/waste-contract';
import './expiry-waste-form.css';

const AMOUNT = /^(?:0|[1-9]\d*)(?:\.\d{1,6})?$/;

/**
 * R3c/R3d (decision 0016): records what's left of a dated delivery as waste ("Spoiled / expired"),
 * with the amount filled in and editable. The normal waste entry, which also clears the delivery,
 * so its reminder goes away. Used in Home's Alerts and on the Staff tablet; a tapped staff name
 * goes with the entry as with any waste.
 */
export function ExpiryWasteForm({
  companyId,
  reminder,
  name,
  calibration,
  large = false,
  onSaved,
  onCancel,
  onRefresh,
}: {
  companyId: string;
  reminder: ExpiryReminder;
  name: string;
  calibration: { at: number; received: number };
  /** Tablet-sized buttons. */
  large?: boolean;
  onSaved: () => void;
  onCancel: () => void;
  /** The stock moved on since the reminder loaded: reload it. */
  onRefresh: () => void;
}) {
  const [amount, setAmount] = useState(reminder.waste.amount);
  // An entry whose save could not be confirmed is retried exactly as sent.
  const [pending, setPending] = useState<WasteSubmission | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    const value = amount.trim();
    if (!pending && (!AMOUNT.test(value) || !(Number(value) > 0))) {
      setMessage('Enter an amount above 0, like 2 or 1.5.');
      return;
    }
    const request: WasteSubmission = pending ?? {
      companyId,
      productId: reminder.productId,
      operationId: crypto.randomUUID(),
      expectedVersion: reminder.waste.expectedVersion,
      amount: value,
      unitId: reminder.waste.unitId,
      effectiveAt: wasteEffectiveAt(calibration),
      reason: 'spoiled',
      note: '',
      clears: reminder.eventId,
    };
    setBusy(true);
    setMessage('');
    const outcome = await sendSaveRequest('/api/waste', request, fetch, !!pending);
    setBusy(false);
    if (outcome.kind === 'saved') {
      setPending(null);
      onSaved();
    } else if (outcome.kind === 'uncertain') {
      setPending(request);
      setMessage(outcome.message);
    } else {
      setPending(null);
      setMessage(outcome.message);
      if (outcome.refresh) onRefresh();
    }
  }

  const size = large ? 'lg' : 'sm';
  return (
    <form className="expiry-waste" data-large={large || undefined} onSubmit={save}>
      <label>
        <span>Amount thrown out</span>
        <span className="expiry-waste-amount">
          <input
            inputMode="decimal"
            aria-label={`Amount of ${name} thrown out`}
            value={amount}
            disabled={!!pending || busy}
            onChange={(e) => {
              setAmount(e.target.value);
              setMessage('');
            }}
          />
          {reminder.waste.unitLabel}
        </span>
      </label>
      <small>Reason: Spoiled / expired</small>
      {message && (
        <p className="expiry-waste-message" role="alert">
          {message}
        </p>
      )}
      <div className="expiry-waste-actions">
        <Button type="submit" size={size} disabled={busy}>
          {busy ? 'Saving…' : pending ? 'Retry' : 'Save'}
        </Button>
        {!pending && (
          <Button type="button" size={size} variant="ghost" disabled={busy} onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}
