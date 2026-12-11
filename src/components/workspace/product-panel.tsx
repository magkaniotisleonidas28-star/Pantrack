'use client';
// One product, everything about it in one place (Products and Stock combined, 2026-12-07):
// how much is on hand with Count and Receive, how it's bought, and Remove. Opened by tapping a
// product in the Stock list.
import { useState } from 'react';
import { ExternalLink, PackageCheck, PackagePlus, Pencil, Settings2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/ui/status-badge';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import type { ManagedInventoryRecord } from '@/lib/inventory-management-contract';
import { money, type Product } from '@/lib/pantry';
import { STOCK_STATE_LABEL, STOCK_STATE_TONE, type StockState } from '@/lib/stock-status';
import { formatEveryday, friendlyContainers, type MeasurementSystem } from '@/lib/unit-preferences';
import { relativeDay } from './use-level-targets';
import IngredientCostLine from './ingredient-cost-line';
import KeepsForLine from './keeps-for-line';
import { validKeepsFor } from '@/lib/delivery-dates';
import { amountValue, dollars } from '@/lib/stock-money';
import './product-panel.css';

export type StockTask = 'count' | 'receive' | 'setup' | 'configure';

/** "Northline Dairy · 4 × 1 gallon / case · $24.00", for the list and the panel. */
export function buyingLine(product: Product, showPrice: boolean) {
  return [
    product.supplier,
    product.pack && `${product.pack}${product.unit ? ' / ' + product.unit : ''}`,
    showPrice && product.priceKnown !== false && product.price ? money(product.price) : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

export default function ProductPanel({
  product,
  record,
  state,
  system,
  now,
  canManage,
  onTask,
  onEdit,
  onRemove,
  onSave,
  onClose,
}: {
  product: Product | null;
  record?: ManagedInventoryRecord;
  state: StockState;
  system: MeasurementSystem;
  now: number;
  canManage: boolean;
  onTask: (task: StockTask) => void;
  onEdit?: (product: Product) => void;
  /** Rejects with a readable message, for example when a recipe still uses it. */
  onRemove?: (product: Product) => Promise<void>;
  /** Saves the product's buying details, such as how much one case holds. */
  onSave?: (product: Product) => Promise<void>;
  onClose: () => void;
}) {
  const [confirming, setConfirming] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  async function remove() {
    if (!product || !onRemove) return;
    setBusy(true);
    setError('');
    try {
      await onRemove(product);
      onClose();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const onHand = record
    ? record.purchase
      ? friendlyContainers(record.onHand, record.purchase.quantity, record.purchase.label)
      : formatEveryday(record.onHand, system)
    : null;
  const incoming =
    record && BigInt(record.incoming.minor) > BigInt(0)
      ? record.purchase
        ? friendlyContainers(record.incoming, record.purchase.quantity, record.purchase.label)
        : formatEveryday(record.incoming, system)
      : null;
  const details: Array<[string, string]> = product
    ? [
        ['Supplier', product.supplier],
        ['Supplier SKU', product.sku || 'Not set'],
        ['Pack', [product.pack, product.unit && 'per ' + product.unit].filter(Boolean).join(' ')],
        [
          'Estimated price',
          product.priceKnown === false || !product.price
            ? 'Not set'
            : `${money(product.price)}${product.unit ? ' per ' + product.unit : ''}`,
        ],
        ['Category', product.category],
      ]
    : [];
  return (
    <Sheet
      open={!!product}
      onOpenChange={(open) => {
        if (!open && !busy) {
          setConfirming(false);
          setError('');
          onClose();
        }
      }}
    >
      <SheetContent className="product-sheet">
        {product && (
          <>
            <SheetHeader>
              <SheetTitle>{product.name}</SheetTitle>
              <SheetDescription>
                <StatusBadge tone={STOCK_STATE_TONE[state]}>{STOCK_STATE_LABEL[state]}</StatusBadge>
                {product.sample && <span className="product-panel-sample">Sample</span>}
              </SheetDescription>
            </SheetHeader>

            <section className="product-panel-block" aria-labelledby="panel-stock">
              <h3 id="panel-stock">On hand</h3>
              {record ? (
                <>
                  <p className="product-panel-amount">
                    {onHand}
                    {record.purchase && <small>{formatEveryday(record.onHand, system)}</small>}
                  </p>
                  <p className="product-panel-meta">
                    {record.latestCountEffectiveAt
                      ? 'Counted ' + relativeDay(record.latestCountEffectiveAt, now)
                      : 'Not counted yet'}
                    {incoming ? ` · ${incoming} on the way` : ''}
                  </p>
                  {canManage &&
                    (() => {
                      // What this stock is worth at its cost per unit (costs, C2).
                      const worth = amountValue(product, {
                        dimension: record.dimension,
                        minor: record.onHand.minor,
                      });
                      return worth !== null ? (
                        <p className="product-panel-meta">Worth {dollars(worth)}</p>
                      ) : null;
                    })()}
                  {canManage && (
                    <div className="product-panel-actions">
                      <Button onClick={() => onTask('count')}>
                        <PackageCheck size={16} aria-hidden="true" /> Count
                      </Button>
                      <Button variant="outline" onClick={() => onTask('receive')}>
                        <PackagePlus size={16} aria-hidden="true" /> Receive
                      </Button>
                      <Button variant="ghost" onClick={() => onTask('configure')}>
                        <Settings2 size={16} aria-hidden="true" /> How it comes
                      </Button>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <p className="product-panel-meta">
                    Not set up yet: say how it comes, then count it.
                  </p>
                  {canManage && (
                    <div className="product-panel-actions">
                      <Button onClick={() => onTask('setup')}>Set up stock</Button>
                    </div>
                  )}
                </>
              )}
              {(canManage || validKeepsFor(product.keepsForDays)) && (
                <dl className="product-panel-details product-panel-keeps">
                  <div>
                    <dt>Keeps for</dt>
                    <dd>
                      <KeepsForLine
                        key={product.id + ':' + (product.keepsForDays ?? '')}
                        product={product}
                        canManage={canManage}
                        onSave={onSave}
                      />
                    </dd>
                  </div>
                </dl>
              )}
            </section>

            <section className="product-panel-block" aria-labelledby="panel-buying">
              <div className="product-panel-head">
                <h3 id="panel-buying">Buying</h3>
                {canManage && onEdit && (
                  <Button size="sm" variant="ghost" onClick={() => onEdit(product)}>
                    <Pencil size={14} aria-hidden="true" /> Edit
                  </Button>
                )}
              </div>
              <dl className="product-panel-details">
                {details.map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value || '—'}</dd>
                  </div>
                ))}
                {canManage && (
                  <div>
                    <dt>Cost</dt>
                    <dd>
                      <IngredientCostLine
                        key={product.id + JSON.stringify(product.contents ?? null)}
                        product={product}
                        dimension={record?.dimension}
                        system={system}
                        canManage={canManage}
                        onSave={onSave}
                      />
                    </dd>
                  </div>
                )}
              </dl>
              {product.url && (
                <a
                  href={product.url}
                  target="_blank"
                  rel="noreferrer"
                  className="product-panel-link"
                >
                  Open at the supplier <ExternalLink size={13} aria-hidden="true" />
                </a>
              )}
            </section>

            {canManage && onRemove && (
              <section className="product-panel-block product-panel-remove">
                {confirming ? (
                  <div role="group" aria-label={'Remove ' + product.name + '?'}>
                    <p>
                      Remove {product.name}? It’s hidden everywhere; past records keep it, and you
                      can restore it.
                    </p>
                    <div className="product-panel-actions">
                      <Button variant="destructive" disabled={busy} onClick={() => void remove()}>
                        {busy ? 'Removing…' : 'Remove'}
                      </Button>
                      <Button variant="ghost" disabled={busy} onClick={() => setConfirming(false)}>
                        Keep
                      </Button>
                    </div>
                  </div>
                ) : (
                  <Button variant="ghost" onClick={() => setConfirming(true)}>
                    Remove product
                  </Button>
                )}
                {error && (
                  <p role="alert" className="error">
                    {error}
                  </p>
                )}
              </section>
            )}
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
