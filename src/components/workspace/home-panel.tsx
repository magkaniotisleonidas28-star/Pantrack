'use client';
import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  PackageX,
  PauseCircle,
  Settings2,
  ShoppingBag,
  TrendingDown,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { StatusBadge, type StatusTone } from '@/components/ui/status-badge';
import { money, type Order, type Product } from '@/lib/pantry';
import { stockState, type StockState } from '@/lib/stock-status';
import { timeAgo, unlinkedHeadline, type UnlinkedCloverSummary } from '@/lib/clover-unlinked';
import { CountFlagsCard } from './count-review';
import { StockAlertsCard, type LoadedAlerts } from './stock-alerts';
import { useLevelTargets } from './use-level-targets';
import type { UnitDimension } from '@/lib/inventory-consumption-contract';
import { dollars, stockValue, wasteCost } from '@/lib/stock-money';
import './home-stock.css';

type StockRecord = {
  productId: string;
  version: number;
  dimension: UnitDimension;
  onHand: { minor: string };
  latestCountEffectiveAt: string | null;
};
type Wasted = { productId: string; dimension: UnitDimension; minor: string };
type Clover = {
  connected: boolean;
  syncEnabled: boolean;
  sync?: { lastSuccess?: string | null; heldCount?: number } | null;
  unlinked?: UnlinkedCloverSummary | null;
  accessRemoved?: { reason: 'app_removed' | 'access_refused'; at: string } | null;
};

async function getJson<T>(url: string): Promise<T | null> {
  try {
    const response = await fetch(url, { cache: 'no-store' });
    return response.ok ? ((await response.json()) as T) : null;
  } catch {
    return null;
  }
}

function greeting(now: Date) {
  const hour = now.getHours();
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
}

/** a home page with today's key figures and a to-do list. */
export default function HomePanel({
  companyId,
  companyName,
  email,
  role,
  alerts = null,
  products,
  orders,
  draftCount,
  refreshKey,
  invoicesToCheck = 0,
  onNavigate,
  onStockChanged = () => {},
}: {
  companyId: string;
  companyName: string;
  email: string;
  role: string;
  /** Stock alerts and expiry reminders for managers and the owner (R2b, R3c); null when not available. */
  alerts?: LoadedAlerts | null;
  products: Product[];
  orders: Order[];
  draftCount: number;
  refreshKey: number;
  /** Supplier invoices waiting for a manager or the owner to check and confirm (R4c). */
  invoicesToCheck?: number;
  onNavigate: (tab: string) => void;
  /** Stock changed from Home (waste from an expiry reminder). */
  onStockChanged?: () => void;
}) {
  const [records, setRecords] = useState<StockRecord[] | null>(null);
  const [runOuts, setRunOuts] = useState(0);
  const [paused, setPaused] = useState<number | null>(null);
  const [clover, setClover] = useState<Clover | null>(null);
  const [wasted, setWasted] = useState<Wasted[] | null>(null);
  const [now] = useState(() => Date.now());
  const [countsChanged, setCountsChanged] = useState(0);
  const canManage = role === 'owner' || role === 'manager';
  const id = encodeURIComponent(companyId);
  useEffect(() => {
    let live = true;
    void Promise.all([
      getJson<{ exact?: { records: StockRecord[] } | null }>('/api/inventory?companyId=' + id),
      getJson<{ open: unknown[] }>('/api/inventory/run-out?companyId=' + id),
      canManage
        ? getJson<{ events: Array<{ state: string }> }>('/api/sales/events?companyId=' + id)
        : null,
      role === 'owner' ? getJson<Clover>('/api/clover?companyId=' + id) : null,
      canManage
        ? getJson<{ products: Wasted[] }>('/api/inventory/waste-totals?companyId=' + id)
        : null,
    ]).then(([inventory, reports, sales, connection, waste]) => {
      if (!live) return;
      setRecords(inventory?.exact?.records ?? []);
      setRunOuts(reports?.open.length ?? 0);
      setPaused(sales ? sales.events.filter((event) => event.state === 'held').length : null);
      setClover(connection);
      setWasted(waste?.products ?? null);
    });
    return () => {
      live = false;
    };
  }, [id, canManage, role, refreshKey, countsChanged]);
  const targets = useLevelTargets(companyId, refreshKey);
  const counts = useMemo(() => {
    const result: Record<StockState, number> = { setup: 0, out: 0, low: 0, count_due: 0, ok: 0 };
    if (!records) return result;
    for (const product of products) {
      const record = records.find((value) => value.productId === product.id);
      result[stockState(record, targets[product.id], now)]++;
    }
    return result;
  }, [records, products, targets, now]);
  const loading = records === null;
  // Stock & waste (costs, C2): what's on the shelf is worth and what waste cost, for managers and owner.
  const cash = useMemo(
    () =>
      canManage && records
        ? {
            stock: stockValue(products, records),
            waste: wasted ? wasteCost(products, wasted) : null,
          }
        : null,
    [canManage, records, wasted, products],
  );
  const unpricedCount = cash
    ? new Set([...cash.stock.unpriced, ...(cash.waste?.unpriced ?? [])]).size
    : 0;
  const figures: Array<{
    label: string;
    value: number | null;
    tone: StatusTone;
    icon: typeof PackageX;
    tab: string;
    hint: string;
  }> = [
    {
      label: 'Out of stock',
      value: counts.out,
      tone: 'bad',
      icon: PackageX,
      tab: 'inventory',
      hint: 'products at zero',
    },
    {
      label: 'Running low',
      value: counts.low,
      tone: 'warn',
      icon: TrendingDown,
      tab: 'inventory',
      hint: 'under 30% of their level',
    },
    {
      label: 'Counts due',
      value: counts.count_due,
      tone: 'warn',
      icon: ClipboardList,
      tab: 'inventory',
      hint: 'not counted in 7 days',
    },
    {
      label: 'Paused sales',
      value: paused,
      tone: 'warn',
      icon: PauseCircle,
      tab: 'sales',
      hint: 'waiting for review',
    },
    {
      label: 'Run-out reports',
      value: runOuts,
      tone: 'bad',
      icon: AlertTriangle,
      tab: 'inventory',
      hint: 'from your team',
    },
  ];
  const todo = [
    // With alerts, run-out reports are listed there instead (decision 0015).
    runOuts > 0 &&
      !alerts && {
        key: 'runout',
        title: `Review ${runOuts} run-out report${runOuts === 1 ? '' : 's'}`,
        detail: 'Confirm none is left, or dismiss.',
        time: '1 min',
        tab: 'inventory',
        action: 'Review',
      },
    counts.out > 0 && {
      key: 'out',
      title: `${counts.out} product${counts.out === 1 ? ' is' : 's are'} out`,
      detail: 'Add them to your next order.',
      time: '2 min',
      tab: 'order',
      action: 'Order',
    },
    counts.count_due > 0 && {
      key: 'count',
      title: `Count ${counts.count_due} product${counts.count_due === 1 ? '' : 's'}`,
      detail: 'Not counted in the last 7 days.',
      time: `${Math.max(2, counts.count_due)} min`,
      tab: 'inventory',
      action: 'Count',
    },
    !!clover?.unlinked?.entries.length && {
      key: 'clover-links',
      title: unlinkedHeadline(clover.unlinked.entries),
      detail: `Link them so ${clover.unlinked.waitingSales} paused sale${clover.unlinked.waitingSales === 1 ? '' : 's'} can come off stock.`,
      time: `${Math.max(2, clover.unlinked.entries.length)} min`,
      tab: 'sales',
      action: 'Link',
    },
    paused &&
      paused > 0 && {
        key: 'paused',
        title: `Review ${paused} paused sale${paused === 1 ? '' : 's'}`,
        detail: 'Nothing was taken from stock yet.',
        time: '3 min',
        tab: 'sales',
        action: 'Review',
      },
    counts.setup > 0 &&
      canManage && {
        key: 'setup',
        title: `Set up ${counts.setup} product${counts.setup === 1 ? '' : 's'}`,
        detail: 'How it comes, then how much you have.',
        time: `${counts.setup} min`,
        tab: 'inventory',
        action: 'Set up',
      },
    canManage &&
      invoicesToCheck > 0 && {
        key: 'invoices',
        title: `Check ${invoicesToCheck} invoice${invoicesToCheck === 1 ? '' : 's'}`,
        detail: 'Match the lines, then confirm.',
        time: `${Math.max(2, 2 * invoicesToCheck)} min`,
        tab: 'invoices',
        action: 'Check',
      },
    draftCount > 0 && {
      key: 'draft',
      title: `Finish your order`,
      detail: `${draftCount} product${draftCount === 1 ? '' : 's'} in your draft.`,
      time: '2 min',
      tab: 'order',
      action: 'Open',
    },
  ].filter(Boolean) as Array<{
    key: string;
    title: string;
    detail: string;
    time: string;
    tab: string;
    action: string;
  }>;
  const today = new Date(now);
  const name = email.split('@')[0];
  return (
    <section className="home-panel" aria-labelledby="home-title">
      <header className="home-greeting">
        <span className="eyebrow">
          {today.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}
        </span>
        <h1 id="home-title">
          {greeting(today)}, {name}
        </h1>
      </header>
      <div className="home-figures" role="list">
        {figures.map(({ label, value, tone, icon: Icon, tab, hint }) => (
          <button
            type="button"
            role="listitem"
            key={label}
            className="home-figure"
            data-tone={value ? tone : 'neutral'}
            onClick={() => onNavigate(tab)}
          >
            <span className="home-figure-label">
              <Icon size={15} aria-hidden="true" />
              {label}
            </span>
            <strong>{loading || value === null ? '—' : value}</strong>
            <small>{hint}</small>
          </button>
        ))}
      </div>
      <div className="home-columns">
        <div className="home-main">
          {alerts && (
            <StockAlertsCard
              companyId={companyId}
              view={alerts}
              productName={(productId) =>
                products.find((p) => p.id === productId)?.name ?? 'A product'
              }
              onNavigate={onNavigate}
              onChanged={onStockChanged}
            />
          )}
          {canManage && (
            <CountFlagsCard
              companyId={companyId}
              productName={(productId) =>
                products.find((p) => p.id === productId)?.name ?? 'A product'
              }
              refreshKey={refreshKey}
              onChanged={() => setCountsChanged((n) => n + 1)}
            />
          )}
          <section className="home-card" aria-labelledby="home-todo">
            <div className="home-card-head">
              <h2 id="home-todo">To do</h2>
              <span className="count">{todo.length}</span>
            </div>
            {loading ? (
              <p className="muted">Loading…</p>
            ) : todo.length ? (
              <ul className="home-todo">
                {todo.map((item) => (
                  <li key={item.key}>
                    <div>
                      <strong>{item.title}</strong>
                      <small>{item.detail}</small>
                    </div>
                    <span className="home-time">{item.time}</span>
                    <Button size="sm" variant="outline" onClick={() => onNavigate(item.tab)}>
                      {item.action} <ArrowRight size={14} />
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="home-empty">
                <CheckCircle2 size={30} aria-hidden="true" />
                <strong>All caught up</strong>
                <span>Nothing needs you right now.</span>
              </div>
            )}
          </section>
        </div>
        <aside className="home-side">
          {cash && (
            <section className="home-card home-money" aria-labelledby="home-money">
              <div className="home-card-head">
                <h2 id="home-money">Stock &amp; waste</h2>
              </div>
              <dl>
                <div>
                  <dt>Stock on hand</dt>
                  <dd>{dollars(cash.stock.cents)}</dd>
                </div>
                <div>
                  <dt>Waste, last 7 days</dt>
                  <dd>{cash.waste ? dollars(cash.waste.cents) : '—'}</dd>
                </div>
              </dl>
              {unpricedCount > 0 && (
                <p className="home-small">
                  {unpricedCount} product{unpricedCount === 1 ? ' has' : 's have'} no cost yet, so
                  {unpricedCount === 1 ? ' it isn’t' : ' they aren’t'} counted.{' '}
                  <button
                    type="button"
                    className="home-link"
                    onClick={() => onNavigate('inventory')}
                  >
                    Stock
                  </button>
                </p>
              )}
            </section>
          )}
          {role === 'owner' && (
            <section className="home-card" aria-labelledby="home-pos">
              <div className="home-card-head">
                <h2 id="home-pos">Clover</h2>
                {clover?.accessRemoved ? (
                  <StatusBadge tone="bad">Access removed</StatusBadge>
                ) : clover ? (
                  clover.connected ? (
                    <StatusBadge tone={clover.syncEnabled ? 'good' : 'neutral'}>
                      {clover.syncEnabled ? 'Connected' : 'Connected · sync off'}
                    </StatusBadge>
                  ) : (
                    <StatusBadge tone="neutral">Not connected</StatusBadge>
                  )
                ) : (
                  <StatusBadge tone="neutral">Unknown</StatusBadge>
                )}
              </div>
              <p className="home-small">
                {clover?.accessRemoved
                  ? clover.accessRemoved.reason === 'app_removed'
                    ? 'Pantrack was removed in Clover, so sales aren’t being read. Reconnect to continue.'
                    : 'Clover refused Pantrack’s access, so sales aren’t being read. Reconnect to continue.'
                  : clover?.connected
                    ? clover.sync?.lastSuccess
                      ? `Last checked ${timeAgo(clover.sync.lastSuccess, now) ?? new Date(clover.sync.lastSuccess).toLocaleString()}`
                      : 'No sync yet.'
                    : 'Connect Clover so sales take ingredients off your stock.'}
              </p>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  onNavigate(clover?.connected && !clover.accessRemoved ? 'sales' : 'setup')
                }
              >
                <Settings2 size={14} />{' '}
                {clover?.accessRemoved ? 'Reconnect' : clover?.connected ? 'Sales' : 'Set up'}
              </Button>
            </section>
          )}
          <section className="home-card" aria-labelledby="home-orders">
            <div className="home-card-head">
              <h2 id="home-orders">Recent orders</h2>
              <Button size="sm" variant="ghost" onClick={() => onNavigate('history')}>
                All
              </Button>
            </div>
            {orders.length ? (
              <ul className="home-orders">
                {orders.slice(0, 3).map((order) => (
                  <li key={order.id}>
                    <div>
                      <strong>Order {order.id.slice(0, 6).toUpperCase()}</strong>
                      <small>
                        {new Date(order.created).toLocaleDateString()} · {order.items.length}{' '}
                        products
                      </small>
                    </div>
                    <span className="home-order-total">{money(order.total)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="home-empty compact">
                <ShoppingBag size={24} aria-hidden="true" />
                <span>No orders yet.</span>
                <Button size="sm" onClick={() => onNavigate('order')}>
                  Start an order
                </Button>
              </div>
            )}
          </section>
        </aside>
      </div>
    </section>
  );
}
