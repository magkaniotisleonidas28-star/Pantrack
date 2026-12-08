'use client';
import { useEffect, useState } from 'react';
import { ArrowRight, Bell, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { StatusBadge, type StatusTone } from '@/components/ui/status-badge';
import {
  alertHint,
  alertKindLabel,
  alertLine,
  type AlertKind,
  type StockAlertsView,
} from '@/lib/stock-alerts';
import './stock-alerts.css';

/**
 * R2b (decision 0015): the café's stock alerts for managers and the owner. `refreshKey` reloads
 * them after stock changes; nothing is fetched for other levels.
 */
export function useStockAlerts(companyId: string, enabled: boolean, refreshKey: unknown = 0) {
  const [view, setView] = useState<StockAlertsView | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    fetch('/api/inventory/alerts?companyId=' + encodeURIComponent(companyId), {
      cache: 'no-store',
    })
      .then(async (response) => (response.ok ? ((await response.json()) as StockAlertsView) : null))
      .then((body) => {
        if (live) setView(body);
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

/** Home's Alerts list: each alert with one short line and a link to act. */
export function StockAlertsCard({
  view,
  productName,
  onNavigate,
}: {
  view: StockAlertsView;
  productName: (productId: string) => string;
  onNavigate: (tab: string) => void;
}) {
  const [now] = useState(() => new Date());
  const [showAll, setShowAll] = useState(false);
  const { alerts, notEnoughToSay } = view;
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
          {shown.map((alert) => (
            <li key={alert.productId} data-kind={alert.kind}>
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
          ))}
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
