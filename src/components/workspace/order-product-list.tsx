'use client';
import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, Minus, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { money, type Product } from '@/lib/pantry';
import type { InventoryRecord } from '@/lib/inventory';
import type { ManagedInventoryRecord } from '@/lib/inventory-management-contract';
import { STOCK_STATE_LABEL, stockState, type StockState } from '@/lib/stock-status';
import {
  DEFAULT_MEASUREMENT_SYSTEM,
  formatEveryday,
  friendlyContainers,
  type MeasurementSystem,
} from '@/lib/unit-preferences';
import { groupOrderProducts } from './order-product-groups';
import {
  levelSuggestions,
  orderSuggestions,
  suggestedAmount,
  withSuggestions,
} from './order-suggestions-model';
import { useLevelTargets } from './use-level-targets';
import './order-product-list.css';

const MANY_PRODUCTS = 20;
const storageKey = (companyId: string) => 'pantrack-order-groups:' + companyId;

function readOpen(companyId: string): Record<string, boolean> {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(companyId)) || '{}');
    return saved && typeof saved === 'object' ? saved : {};
  } catch {
    return {};
  }
}

/**
 * What's on the shelf for each product, so ordering shows what's needed (2026-12-07). Uses
 * the same status rule as Stock and Home; empty when exact stock isn't on. Also returns the
 * purchasing plan's stock records, for the suggestions (2026-12-10).
 */
function useStockOnHand(companyId: string) {
  const [stock, setStock] = useState<{
    records: ManagedInventoryRecord[];
    system: MeasurementSystem;
  }>({ records: [], system: DEFAULT_MEASUREMENT_SYSTEM });
  const [planning, setPlanning] = useState<InventoryRecord[]>([]);
  const [now] = useState(() => Date.now());
  useEffect(() => {
    let live = true;
    fetch('/api/inventory?companyId=' + encodeURIComponent(companyId), { cache: 'no-store' })
      .then(async (response) =>
        response.ok
          ? ((await response.json()) as {
              records?: InventoryRecord[];
              exact?: {
                records: ManagedInventoryRecord[];
                measurementSystem?: MeasurementSystem;
              } | null;
            })
          : null,
      )
      .then(
        (body) => {
          if (live && body?.records) setPlanning(body.records);
          if (live && body?.exact)
            setStock({
              records: body.exact.records,
              system: body.exact.measurementSystem ?? DEFAULT_MEASUREMENT_SYSTEM,
            });
        },
        () => {},
      );
    return () => {
      live = false;
    };
  }, [companyId]);
  const targets = useLevelTargets(
    companyId,
    stock.records.map((r) => r.productId + ':' + r.version).join(','),
  );
  const onHand = (productId: string): { state: StockState; amount: string } | null => {
    const record = stock.records.find((r) => r.productId === productId);
    if (!record) return null;
    return {
      state: stockState(record, targets[productId], now),
      amount: record.purchase
        ? friendlyContainers(record.onHand, record.purchase.quantity, record.purchase.label)
        : formatEveryday(record.onHand, stock.system),
    };
  };
  return { onHand, planning, exact: stock.records, targets, now };
}

/** The order page's products, grouped by supplier into lists that open and close. */
export default function OrderProductList({
  companyId,
  products,
  totalCount,
  qty,
  onQuantity,
  onQuantities,
  orderable,
  searching,
}: {
  companyId: string;
  products: Product[];
  totalCount: number;
  qty: Record<string, number>;
  onQuantity: (id: string, n: number) => void;
  /** Sets the whole order at once ("Add all"). */
  onQuantities: (next: Record<string, number>) => void;
  /** Every product that can be ordered, for the suggestions. */
  orderable: Product[];
  searching: boolean;
}) {
  // Only rendered after the products load in the browser, so storage is available here.
  const [open, setOpen] = useState<Record<string, boolean>>(() => readOpen(companyId));
  const groups = useMemo(() => groupOrderProducts(products, qty), [products, qty]);
  const { onHand, planning, exact, targets, now } = useStockOnHand(companyId);
  const suggestions = useMemo(
    () =>
      exact.length
        ? levelSuggestions(exact, targets, orderable, now)
        : orderSuggestions(planning, orderable, now),
    [exact, targets, planning, orderable, now],
  );
  const toAdd = suggestions.filter((s) => (qty[s.productId] ?? 0) < s.packs);
  const defaultOpen = totalCount <= MANY_PRODUCTS;
  const isOpen = (supplier: string) => searching || (open[supplier] ?? defaultOpen);

  function remember(next: Record<string, boolean>) {
    setOpen(next);
    try {
      localStorage.setItem(storageKey(companyId), JSON.stringify(next));
    } catch {
      /* Remembering open lists is a convenience only. */
    }
  }
  const toggle = (supplier: string) => remember({ ...open, [supplier]: !isOpen(supplier) });
  const setAll = (value: boolean) =>
    remember(Object.fromEntries(groups.map(({ supplier }) => [supplier, value])));
  const allOpen = groups.every(({ supplier }) => isOpen(supplier));

  return (
    <div className="order-groups">
      {suggestions.length > 0 && !searching && (
        <section className="order-group order-suggested" aria-labelledby="order-suggested-title">
          <div className="order-group-header order-suggested-header">
            <span className="order-group-name">
              <span id="order-suggested-title">Suggested</span>
              <small>From your stock levels. Change any amount below.</small>
            </span>
            <Button
              type="button"
              size="sm"
              disabled={!toAdd.length}
              onClick={() => onQuantities(withSuggestions(qty, toAdd))}
            >
              {toAdd.length ? `Add all (${toAdd.length})` : 'All added'}
            </Button>
          </div>
          <ul className="order-group-rows">
            {suggestions.map((s) => {
              const stock = onHand(s.productId),
                added = (qty[s.productId] ?? 0) >= s.packs;
              return (
                <li key={s.productId} data-selected={added}>
                  <div className="order-row-product">
                    <strong>{s.name}</strong>
                    <small>{s.supplier}</small>
                    {stock && (
                      <span className="order-row-stock" data-state={stock.state}>
                        {STOCK_STATE_LABEL[stock.state]} · {stock.amount} on hand
                      </span>
                    )}
                    {s.limited && <small>Less, to fit storage or shelf life</small>}
                  </div>
                  <div className="order-row-price">
                    {suggestedAmount(s)}
                    <small>suggested</small>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={added}
                    aria-label={
                      added
                        ? `${s.name} is in your order`
                        : `Add ${suggestedAmount(s)} of ${s.name}`
                    }
                    onClick={() => onQuantities(withSuggestions(qty, [s]))}
                  >
                    {added ? 'Added' : 'Add'}
                  </Button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {groups.length > 1 && !searching && (
        <div className="order-groups-tools">
          <button type="button" onClick={() => setAll(!allOpen)}>
            {allOpen ? 'Collapse all' : 'Expand all'}
          </button>
        </div>
      )}
      {groups.map(({ supplier, products: list, chosenCount, subtotal, minimum }) => {
        const expanded = isOpen(supplier),
          panelId = 'order-group-' + supplier.replace(/[^a-z0-9]+/gi, '-');
        return (
          <section className="order-group" key={supplier} data-open={expanded}>
            <h2>
              <button
                type="button"
                className="order-group-header"
                aria-expanded={expanded}
                aria-controls={panelId}
                onClick={() => toggle(supplier)}
                disabled={searching}
              >
                <ChevronDown size={18} aria-hidden="true" className="order-group-chevron" />
                <span className="order-group-name">
                  {supplier}
                  <small>
                    {list.length} {list.length === 1 ? 'product' : 'products'}
                  </small>
                </span>
                <span className="order-group-status">
                  {chosenCount > 0 ? (
                    <>
                      <strong>
                        {chosenCount} in order · {money(subtotal)}
                      </strong>
                      {minimum !== undefined && (
                        <small data-met={subtotal >= minimum}>
                          {subtotal >= minimum
                            ? 'Minimum met'
                            : `${money(minimum - subtotal)} to the ${money(minimum)} minimum`}
                        </small>
                      )}
                    </>
                  ) : (
                    <small>Nothing added yet</small>
                  )}
                </span>
              </button>
            </h2>
            {expanded && (
              <ul id={panelId} className="order-group-rows">
                {list.map((p) => (
                  <li key={p.id} data-selected={qty[p.id] > 0}>
                    <div className="order-row-product">
                      <strong>{p.name}</strong>
                      <small>
                        {p.pack} / {p.unit} · {p.sku}
                      </small>
                      {(() => {
                        const stock = onHand(p.id);
                        return stock ? (
                          <span className="order-row-stock" data-state={stock.state}>
                            {STOCK_STATE_LABEL[stock.state]} · {stock.amount} on hand
                          </span>
                        ) : null;
                      })()}
                    </div>
                    <div className="order-row-price">
                      {money(p.price)}
                      <small>per {p.unit}</small>
                    </div>
                    <div className="stepper">
                      <button
                        type="button"
                        aria-label={'Decrease ' + p.name}
                        disabled={!qty[p.id]}
                        onClick={() => onQuantity(p.id, (qty[p.id] || 0) - 1)}
                      >
                        <Minus size={14} />
                      </button>
                      <input
                        aria-label={'Quantity of ' + p.name + ' in ' + p.unit + 's'}
                        type="number"
                        min="0"
                        max="999"
                        step="1"
                        value={qty[p.id] || 0}
                        onChange={(e) => onQuantity(p.id, Number(e.target.value))}
                      />
                      <button
                        type="button"
                        aria-label={'Increase ' + p.name}
                        disabled={qty[p.id] === 999}
                        onClick={() => onQuantity(p.id, (qty[p.id] || 0) + 1)}
                      >
                        <Plus size={14} />
                      </button>
                    </div>
                    <div className="order-row-subtotal">
                      {qty[p.id] ? money(p.price * qty[p.id]) : <span className="muted">—</span>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
