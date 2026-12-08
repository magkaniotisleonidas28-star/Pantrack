'use client';
import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/ui/status-badge';
import { reminderHint, reminderLine, type ExpiryReminder } from '@/lib/expiry-reminders';
import { sendSaveRequest, wasteEffectiveAt } from '@/lib/waste-client';
import type { WasteSubmission } from '@/lib/waste-contract';

const AMOUNT = /^(?:0|[1-9]\d*)(?:\.\d{1,6})?$/;

/**
 * R3c (decision 0016): one expiry reminder in the Alerts list. What's left of the delivery can be
 * recorded as waste ("Spoiled / expired") with the amount filled in; the amount can be changed.
 * Saving clears the delivery, so its reminder goes away.
 */
export function ExpiryReminderItem({
  companyId,
  reminder,
  name,
  today,
  calibration,
  onChanged,
}: {
  companyId: string;
  reminder: ExpiryReminder;
  name: string;
  today: string;
  calibration: { at: number; received: number };
  onChanged: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(reminder.waste.amount);
  // An entry whose save could not be confirmed is retried exactly as sent.
  const [pending, setPending] = useState<WasteSubmission | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const expired = reminder.kind === 'expired';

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
      setOpen(false);
      onChanged();
    } else if (outcome.kind === 'uncertain') {
      setPending(request);
      setMessage(outcome.message);
    } else {
      setPending(null);
      setMessage(outcome.message);
      if (outcome.refresh) onChanged();
    }
  }

  return (
    <li data-kind={reminder.kind}>
      <div>
        <span className="stock-alerts-title">
          <strong>{name}</strong>
          <StatusBadge tone={expired ? 'bad' : 'warn'}>
            {expired ? 'Expired' : 'Use soon'}
          </StatusBadge>
        </span>
        <span>{reminderLine(reminder, today)}</span>
        <small>{reminderHint(reminder)}</small>
      </div>
      {!open && (
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            // What's left now, if the reminders reloaded since this row appeared.
            setAmount(reminder.waste.amount);
            setOpen(true);
          }}
        >
          <Trash2 size={14} /> Record waste
        </Button>
      )}
      {open && (
        <form className="expiry-waste" onSubmit={save}>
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
            <Button type="submit" size="sm" disabled={busy}>
              {busy ? 'Saving…' : pending ? 'Retry' : 'Save'}
            </Button>
            {!pending && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => {
                  setOpen(false);
                  setAmount(reminder.waste.amount);
                  setMessage('');
                }}
              >
                Cancel
              </Button>
            )}
          </div>
        </form>
      )}
    </li>
  );
}
