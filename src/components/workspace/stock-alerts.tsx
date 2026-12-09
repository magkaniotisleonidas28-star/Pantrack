'use client';
import { useEffect, useState } from 'react';
import { ArrowRight, Bell, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { StatusBadge, type StatusTone } from '@/components/ui/status-badge';
import { localDay, type ExpiryReminder } from '@/lib/expiry-reminders';
import {
  alertHint,
  alertKindLabel,
  alertLine,
  type AlertKind,
  type StockAlert,
  type StockAlertsView,
} from '@/lib/stock-alerts';
import { ExpiryReminderItem } from './expiry-reminder-item';
import './stock-alerts.css';

/** The alerts as loaded: the day they were worked out for and the server's clock at the time. */
export type LoadedAlerts = StockAlertsView & {
  today: string;
  calibration: { at: number; received: number };
};

/** Every alert, expiry reminders included: the count beside Home. */
export const alertTotal = (view: StockAlertsView | null) =>
  (view?.alerts.length ?? 0) + (view?.expiry?.length ?? 0);

/**
 * R2b (decision 0015): the café's stock alerts for managers and the owner, with expiry reminders
 * for this device's day (R3c). `refreshKey` reloads them after stock changes; nothing is fetched
 * for other levels.
 */
export function useStockAlerts(companyId: string, enabled: boolean, refreshKey: unknown = 0) {
  const [view, setView] = useState<LoadedAlerts | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    const today = localDay();
    fetch(
      '/api/inventory/alerts?companyId=' +
        encodeURIComponent(companyId) +
        '&today=' +
        encodeURIComponent(today),
      { cache: 'no-store' },
    )
      .then(async (response) =>
        response.ok ? ((await response.json()) as StockAlertsView & { serverNow?: string }) : null,
      )
      .then((body) => {
        if (!live) return;
        const at = Date.parse(body?.serverNow ?? '');
        setView(
          body && {
            ...body,
            expiry: body.expiry ?? [],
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
  }, [companyId, enabled, refreshKey]);
  return enabled ? view : null;
}

const TONE: Readonly<Record<AlertKind, StatusTone>> = {
  ran_out: 'bad',
  urgent: 'bad',
  low: 'warn',
};

/** Home shows the most pressing few; the rest open on request so To do stays in view. */
export const ALERTS_SHOWN = 5;

// Ran out, then expired, urgent, use soon and running low.
const RANK: Readonly<Record<AlertKind | ExpiryReminder['kind'], number>> = {
  ran_out: 0,
  expired: 1,
  urgent: 2,
  use_soon: 3,
  low: 4,
};

type Row =
  | { key: string; rank: number; stock: StockAlert; expiry?: undefined }
  | { key: string; rank: number; expiry: ExpiryReminder; stock?: undefined };

/** Home's Alerts list: each alert with one short line and a link to act. */
export function StockAlertsCard({
  companyId,
  view,
  productName,
  onNavigate,
  onChanged,
}: {
  companyId: string;
  view: LoadedAlerts;
  productName: (productId: string) => string;
  onNavigate: (tab: string) => void;
  /** Stock changed here (waste recorded): reload alerts and stock. */
  onChanged: () => void;
}) {
  const [now] = useState(() => new Date());
  const [showAll, setShowAll] = useState(false);
  const { notEnoughToSay } = view;
  // Sorting is stable, so each kind keeps the server's order.
  const alerts: Row[] = [
    ...view.alerts.map((stock) => ({
      key: 'stock:' + stock.productId,
      rank: RANK[stock.kind],
      stock,
    })),
    ...view.expiry.map((expiry) => ({
      key: 'expiry:' + expiry.eventId,
      rank: RANK[expiry.kind],
      expiry,
    })),
  ].sort((a, b) => a.rank - b.rank);
  const hidden = alerts.length - ALERTS_SHOWN;
  const shown = showAll || hidden <= 0 ? alerts : alerts.slice(0, ALERTS_SHOWN);
  return (
    <section className="home-card stock-alerts" aria-labelledby="home-alerts">
      <div className="home-card-head">
        <h2 id="home-alerts">
          <Bell size={16} aria-hidden="true" /> Alerts
        </h2>
        <span className="count">{alerts.length}</span>
      </div>
      {alerts.length ? (
        <ul className="stock-alerts-list">
          {shown.map(({ key, stock: alert, expiry }) =>
            expiry ? (
              <ExpiryReminderItem
                key={key}
                companyId={companyId}
                reminder={expiry}
                name={productName(expiry.productId)}
                today={view.today}
                calibration={view.calibration}
                onChanged={onChanged}
              />
            ) : (
              <li key={key} data-kind={alert.kind}>
                <div>
                  <span className="stock-alerts-title">
                    <strong>{productName(alert.productId)}</strong>
                    <StatusBadge tone={TONE[alert.kind]}>{alertKindLabel[alert.kind]}</StatusBadge>
                  </span>
                  <span>{alertLine(alert, now)}</span>
                  <small>{alertHint(alert)}</small>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => onNavigate(alert.kind === 'ran_out' ? 'inventory' : 'order')}
                >
                  {alert.kind === 'ran_out' ? 'Review' : 'Order'} <ArrowRight size={14} />
                </Button>
              </li>
            ),
          )}
        </ul>
      ) : (
        <div className="home-empty compact">
          <CheckCircle2 size={22} aria-hidden="true" />
          <span>Nothing will run out soon.</span>
        </div>
      )}
      {hidden > 0 && (
        <button
          type="button"
          className="stock-alerts-more"
          aria-expanded={showAll}
          onClick={() => setShowAll((value) => !value)}
        >
          {showAll ? 'Show fewer' : `Show all ${alerts.length}`}
        </button>
      )}
      {notEnoughToSay > 0 && (
        <p className="home-small stock-alerts-note">
          No forecast yet for {notEnoughToSay} product{notEnoughToSay === 1 ? '' : 's'} · needs
          counts and delivery days
        </p>
      )}
    </section>
  );
}
