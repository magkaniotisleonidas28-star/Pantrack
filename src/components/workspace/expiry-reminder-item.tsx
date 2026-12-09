'use client';
import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/ui/status-badge';
import { reminderHint, reminderLine, type ExpiryReminder } from '@/lib/expiry-reminders';
import { ExpiryWasteForm } from './expiry-waste-form';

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
  const expired = reminder.kind === 'expired';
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
      {open ? (
        // A new form each time it opens, filled in with what's left now.
        <ExpiryWasteForm
          companyId={companyId}
          reminder={reminder}
          name={name}
          calibration={calibration}
          onSaved={() => {
            setOpen(false);
            onChanged();
          }}
          onCancel={() => setOpen(false)}
          onRefresh={onChanged}
        />
      ) : (
        <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
          <Trash2 size={14} /> Record waste
        </Button>
      )}
    </li>
  );
}
