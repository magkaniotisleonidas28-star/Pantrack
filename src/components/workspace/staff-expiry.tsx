'use client';
import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/ui/status-badge';
import { localDay, reminderHint, reminderLine, type ExpiryReminder } from '@/lib/expiry-reminders';

export type LoadedReminders = {
  reminders: ExpiryReminder[];
  /** The day they were worked out for and the server's clock at the time. */
  today: string;
  calibration: { at: number; received: number };
};

/** R3d (decision 0016): the café's expiry reminders for this device's day, any level. */
export function useExpiryReminders(companyId: string, refreshKey: unknown) {
  const [view, setView] = useState<LoadedReminders | null>(null);
  useEffect(() => {
    let live = true;
    const today = localDay();
    fetch('/api/inventory/expiry?' + new URLSearchParams({ companyId, today }).toString(), {
      cache: 'no-store',
    })
      .then(async (response) =>
        response.ok
          ? ((await response.json()) as { reminders: ExpiryReminder[]; serverNow?: string })
          : null,
      )
      .then((body) => {
        if (!live) return;
        const at = Date.parse(body?.serverNow ?? '');
        setView(
          body && {
            reminders: body.reminders ?? [],
            today,
            calibration: { at: Number.isNaN(at) ? Date.now() : at, received: performance.now() },
          },
        );
      })
      .catch(() => {
        if (live) setView(null);
      });
    return () => {
      live = false;
    };
  }, [companyId, refreshKey]);
  return view;
}

/** The tablet shows the most pressing few; the rest open on request so the tiles stay in view. */
const SHOWN = 4;

/**
 * R3d: "Use first / Throw out" on the Staff tablet, above the tiles, only when something is due.
 * Expired deliveries have a Throw out button; those within 2 days say Use first.
 */
export function StaffExpiryList({
  view,
  productName,
  onThrowOut,
}: {
  view: LoadedReminders;
  productName: (productId: string) => string;
  onThrowOut: (reminder: ExpiryReminder) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const { reminders } = view;
  const hidden = reminders.length - SHOWN;
  const shown = showAll || hidden <= 0 ? reminders : reminders.slice(0, SHOWN);
  return (
    <section className="staff-expiry" aria-labelledby="staff-expiry-title">
      <h2 id="staff-expiry-title">Use first / Throw out</h2>
      <ul>
        {shown.map((reminder) => {
          const expired = reminder.kind === 'expired';
          const name = productName(reminder.productId);
          return (
            <li key={reminder.eventId} data-kind={reminder.kind}>
              <div>
                <span className="staff-expiry-title">
                  <strong>{name}</strong>
                  <StatusBadge tone={expired ? 'bad' : 'warn'}>
                    {expired ? 'Expired' : 'Use first'}
                  </StatusBadge>
                </span>
                <span>{reminderLine(reminder, view.today)}</span>
                <small>{reminderHint(reminder)}</small>
              </div>
              {expired && (
                <Button
                  type="button"
                  size="lg"
                  variant="outline"
                  aria-label={`Throw out ${name}`}
                  onClick={() => onThrowOut(reminder)}
                >
                  <Trash2 size={18} aria-hidden="true" /> Throw out
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {hidden > 0 && (
        <button
          type="button"
          className="staff-expiry-more"
          aria-expanded={showAll}
          onClick={() => setShowAll((value) => !value)}
        >
          {showAll ? 'Show fewer' : `Show all ${reminders.length}`}
        </button>
      )}
    </section>
  );
}
