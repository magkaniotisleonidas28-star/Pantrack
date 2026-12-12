'use client';
// The Sales page with exact stock on: what needs a manager first, then recent sales in plain
// words, with entering sales by hand behind a button. Each paused sale says why and what to
// do next. Nothing here changes how sales are applied; the actions are the same as before.
import { useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { ChevronDown, ChevronUp, CircleCheck, PenLine } from 'lucide-react';
import { useClock } from '@/hooks/use-clock';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { StatusBadge } from '@/components/ui/status-badge';
import type { RecipeVersionView, ModifierVersionView } from '@/lib/inventory-management-contract';
import { curatedUnit, formatCanonical, toCanonical } from '@/lib/inventory-quantities';
import {
  canTryAgain,
  holdReasonText,
  nextStepText,
  saleResult,
  saleSource,
} from '@/lib/sales-hold-labels';
import type { MeasurementSystem } from '@/lib/unit-preferences';
import { SaleDetails, saleTitle, type SaleDetail } from './sale-details';
import './sales-review.css';

export type SaleEvent = {
  eventKey: string;
  state: string;
  sourceKind?: string;
  provider?: string;
  externalReference?: string;
  eventType?: string;
  occurredAt: string;
  receivedAt?: string;
  timeQuality?: string;
  revision?: number;
  lastReason?: string | null;
  leaseExpiresAt?: string | null;
};
type Correction = {
  correctionId: string;
  eventKey: string;
  status: string;
  reason: string;
  items: Array<{
    productId: string;
    dimension: string;
    suggestedMinor: string;
    approvedMinor: string;
  }>;
};
type Data = {
  enabled: boolean;
  events: SaleEvent[];
  conflicts: Array<{
    conflictId: string;
    eventKey: string;
    receivedAt: string;
    reason: string;
    resolved: boolean;
  }>;
  corrections: Correction[];
  details?: Record<string, SaleDetail>;
  measurementSystem?: MeasurementSystem;
};
type Line = { id: string; recipeId: string; quantity: number; modifiers: Record<string, number> };

const REVIEWED = 'Reviewed by manager';
const UNIT: Record<string, string> = { count: 'each', mass: 'g', volume: 'mL' };
const localNow = () =>
  new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
/** An amount kept in minor units (millionths of a g or mL), shown in g, mL or each. */
const shown = (dimension: string, minor: string) => {
  try {
    return formatCanonical({ dimension: dimension as 'count', minor });
  } catch {
    return minor;
  }
};
const toMinor = (
  dimension: string,
  value: string,
  scope: { companyId: string; productId: string },
) => toCanonical(value.trim(), curatedUnit(UNIT[dimension] ?? 'each'), scope).minor;

/** A sale's subtitle: when, its order or reference, and where it came from. */
const saleLine = (event: SaleEvent, titled: boolean) => {
  const source = saleSource(event);
  if (!titled) return `${source.from} · ${when(event.occurredAt)}`;
  return `${when(event.occurredAt)} · ${source.name}${source.from === 'Clover' ? '' : ` · ${source.from}`}`;
};

/** One sale in a list: what was in it, when, its result, and its details. */
export function SaleRow({
  event,
  detail,
  system,
  children,
}: {
  event: SaleEvent;
  detail?: SaleDetail;
  system?: MeasurementSystem;
  children?: ReactNode;
}) {
  const result = saleResult(event.state, event.lastReason),
    title = saleTitle(detail);
  return (
    <li className="sale-row">
      <div>
        <strong>{title ?? saleSource(event).name}</strong>
        <small>{saleLine(event, !!title)}</small>
      </div>
      <StatusBadge tone={result.tone}>{result.text}</StatusBadge>
      {children}
      <SaleDetails detail={detail} system={system} />
    </li>
  );
}

export default function SalesExceptions({
  companyId,
  role,
  recipes,
  productName,
  onInventoryReload,
}: {
  companyId: string;
  role: string;
  recipes: Array<RecipeVersionView & { modifiers: ModifierVersionView[] }>;
  productName: (productId: string) => string;
  onInventoryReload: () => Promise<void>;
}) {
  const now = useClock();
  const canManage = role === 'owner' || role === 'manager';
  const [data, setData] = useState<Data | null>(null),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false),
    [confirmedAt, setConfirmedAt] = useState<Record<string, string>>({}),
    [entering, setEntering] = useState(false),
    [showAll, setShowAll] = useState(false),
    [reference, setReference] = useState(''),
    [occurredAt, setOccurredAt] = useState(localNow),
    [manual, setManual] = useState<Line[]>([]),
    [quantities, setQuantities] = useState<Record<string, number>>({}),
    [source, setSource] = useState<'manual' | 'recipe_csv'>('manual'),
    [amounts, setAmounts] = useState<Record<string, string>>({});

  const take = (next: Data) => {
    setData(next);
    // A reload after another action keeps any amount already typed in.
    setAmounts((typed) =>
      Object.fromEntries(
        next.corrections.flatMap((c) =>
          c.items.map((item) => {
            const key = c.correctionId + ':' + item.productId;
            return [key, typed[key] ?? shown(item.dimension, item.approvedMinor)];
          }),
        ),
      ),
    );
  };
  async function load() {
    try {
      const response = await fetch('/api/sales/events?companyId=' + encodeURIComponent(companyId)),
        next = (await response.json()) as Data & { error?: string };
      if (!response.ok) throw new Error(next.error || 'Couldn’t load sales.');
      take(next);
    } catch (cause) {
      setError((cause as Error).message);
    }
  }
  useEffect(() => {
    let live = true;
    fetch('/api/sales/events?companyId=' + encodeURIComponent(companyId))
      .then(async (response) => {
        const next = (await response.json()) as Data & { error?: string };
        if (!response.ok) throw new Error(next.error || 'Couldn’t load sales.');
        if (live) take(next);
      })
      .catch((cause: Error) => {
        if (live) setError(cause.message);
      });
    return () => {
      live = false;
    };
  }, [companyId]);

  async function act(body: Record<string, unknown>) {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/sales/events', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ companyId, reason: REVIEWED, ...body }),
        }),
        result = (await response.json()) as { error?: string; recovery?: string };
      if (!response.ok) throw new Error(result.error || 'That didn’t work. Try again.');
      setNotice(
        result.recovery === 'applied'
          ? 'Already taken off stock. Nothing was taken twice.'
          : result.recovery === 'not_applied'
            ? 'Not taken off stock yet. Try again.'
            : result.recovery === 'already_complete'
              ? 'This sale was already done.'
              : 'Saved.',
      );
      await Promise.all([load(), onInventoryReload()]);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function enterSales(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const lines =
        source === 'manual'
          ? manual.map((line) => ({
              recipeId: line.recipeId,
              quantity: line.quantity,
              modifiers: Object.entries(line.modifiers)
                .filter(([, n]) => n > 0)
                .map(([modifierId, perItem]) => ({ modifierId, perItem })),
            }))
          : recipes
              .filter((recipe) => (quantities[recipe.recipeId] || 0) > 0)
              .map((recipe) => ({
                recipeId: recipe.recipeId,
                quantity: quantities[recipe.recipeId],
              }));
      const response = await fetch('/api/sales', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            companyId,
            action: 'import',
            source,
            reference,
            occurredAt: new Date(occurredAt).toISOString(),
            lines,
          }),
        }),
        result = (await response.json()) as { error?: string; state?: string; replayed?: boolean };
      if (!response.ok) throw new Error(result.error || 'Couldn’t save the sales. Try again.');
      setNotice(
        result.replayed
          ? 'These sales were already saved under that name, so nothing changed.'
          : `Saved. ${saleResult(result.state ?? '', null).text}.`,
      );
      setReference('');
      setQuantities({});
      setManual([]);
      setSource('manual');
      setEntering(false);
      await Promise.all([load(), onInventoryReload()]);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function loadCsv(text: string) {
    try {
      const rows = text.trim().split(/\r?\n/);
      if (rows.shift()?.trim().toLowerCase() !== 'recipe_id,quantity')
        throw new Error('The file’s first line must be recipe_id,quantity.');
      const next: Record<string, number> = {};
      for (const row of rows) {
        const [recipeId, value, ...rest] = row.split(',').map((part) => part.trim()),
          quantity = Number(value);
        if (
          rest.length ||
          !recipes.some((recipe) => recipe.recipeId === recipeId) ||
          !Number.isInteger(quantity) ||
          quantity < 1 ||
          quantity > 10000
        )
          throw new Error('Each line needs a current recipe and a number from 1 to 10,000.');
        next[recipeId] = (next[recipeId] || 0) + quantity;
      }
      setQuantities(next);
      setSource('recipe_csv');
      setNotice('File loaded. Check when they were sold, then save.');
    } catch (cause) {
      setError((cause as Error).message);
    }
  }

  // A replaced copy never took stock; its newer copy is the sale.
  const events = (data?.events ?? []).filter((e) => e.state !== 'superseded'),
    details = data?.details ?? {},
    system = data?.measurementSystem;
  const stalled = (e: SaleEvent) =>
    (e.state === 'processing' && !!e.leaseExpiresAt && Date.parse(e.leaseExpiresAt) <= now) ||
    (e.state === 'failed' && e.lastReason === 'interrupted');
  const attention = events.filter((e) => e.state === 'held' || e.state === 'failed' || stalled(e)),
    conflicts = (data?.conflicts ?? []).filter((c) => !c.resolved),
    corrections = (data?.corrections ?? []).filter((c) => c.status === 'pending'),
    dismissed = events.filter((e) => e.state === 'dismissed'),
    // Sales listed under "Needs your attention" aren't repeated below.
    settled = events.filter((e) => !attention.includes(e)),
    recent = showAll ? settled : settled.slice(0, 10),
    waiting = attention.length + conflicts.length + corrections.length;

  return (
    <section className="sales-entry sales-review">
      <p className="sales-intro">
        Each sale takes its recipe’s ingredients off stock. Paused sales take nothing until they’re
        sorted out.
      </p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="notice">
          {notice}
        </p>
      )}

      {canManage && (
        <section className="sales-block" aria-labelledby="sales-attention">
          <div className="sales-block-head">
            <h2 id="sales-attention">Needs your attention</h2>
            {waiting > 0 && <span className="count">{waiting}</span>}
          </div>
          {!data ? (
            <p className="muted">Loading…</p>
          ) : !waiting ? (
            <p className="sales-clear">
              <CircleCheck size={18} aria-hidden="true" /> Nothing to sort out.
            </p>
          ) : (
            <ul className="sales-attention">
              {attention.map((item) => (
                <li key={item.eventKey} className="sales-attention-item">
                  <div className="sales-attention-text">
                    <strong>{saleTitle(details[item.eventKey]) ?? saleSource(item).name}</strong>
                    <small>{saleLine(item, !!saleTitle(details[item.eventKey]))}</small>
                    <span className="sales-why">
                      {item.state === 'held'
                        ? holdReasonText(item.lastReason)
                        : stalled(item)
                          ? 'Stopped part way'
                          : 'Didn’t finish'}
                    </span>
                    <span className="sales-next">
                      {item.state === 'held'
                        ? nextStepText(item.lastReason)
                        : stalled(item)
                          ? 'Check whether it was taken off stock.'
                          : 'Nothing was taken. Try again.'}
                    </span>
                    <SaleDetails detail={details[item.eventKey]} system={system} />
                  </div>
                  <div className="sales-actions">
                    {stalled(item) && (
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() => void act({ action: 'recover', eventKey: item.eventKey })}
                      >
                        Check
                      </Button>
                    )}
                    {item.state === 'failed' && item.lastReason !== 'interrupted' && (
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() => void act({ action: 'retry', eventKey: item.eventKey })}
                      >
                        Try again
                      </Button>
                    )}
                    {item.state === 'held' &&
                      item.lastReason?.includes('ambiguous_occurrence_time') && (
                        <label className="sales-time">
                          When it was sold
                          <Input
                            type="datetime-local"
                            value={confirmedAt[item.eventKey] ?? ''}
                            onChange={(e) =>
                              setConfirmedAt({ ...confirmedAt, [item.eventKey]: e.target.value })
                            }
                          />
                          <Button
                            size="sm"
                            disabled={busy || !confirmedAt[item.eventKey]}
                            onClick={() =>
                              void act({
                                action: 'confirmOccurrence',
                                eventKey: item.eventKey,
                                occurredAt: new Date(confirmedAt[item.eventKey]).toISOString(),
                              })
                            }
                          >
                            Confirm time
                          </Button>
                        </label>
                      )}
                    {item.state === 'held' && (
                      <>
                        {canTryAgain(item.lastReason) && (
                          <Button
                            size="sm"
                            disabled={busy}
                            onClick={() => void act({ action: 'replay', eventKey: item.eventKey })}
                          >
                            Try again
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => void act({ action: 'dismiss', eventKey: item.eventKey })}
                        >
                          Dismiss
                        </Button>
                      </>
                    )}
                  </div>
                </li>
              ))}
              {conflicts.map((conflict) => (
                <li key={conflict.conflictId} className="sales-attention-item">
                  <div className="sales-attention-text">
                    <strong>
                      {saleSource(events.find((e) => e.eventKey === conflict.eventKey) ?? {}).name}
                    </strong>
                    <small>{when(conflict.receivedAt)}</small>
                    <span className="sales-why">Arrived twice with different details</span>
                    <span className="sales-next">
                      Only the first was used. Dismiss once checked.
                    </span>
                  </div>
                  <div className="sales-actions">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() =>
                        void act({ action: 'dismissConflict', conflictId: conflict.conflictId })
                      }
                    >
                      Dismiss
                    </Button>
                  </div>
                </li>
              ))}
              {corrections.map((correction) => (
                <li key={correction.correctionId} className="sales-attention-item">
                  <div className="sales-attention-text">
                    <strong>
                      {
                        saleSource(events.find((e) => e.eventKey === correction.eventKey) ?? {})
                          .name
                      }
                    </strong>
                    <span className="sales-why">Put back on stock</span>
                    <span className="sales-next">
                      {correction.reason && correction.reason !== REVIEWED
                        ? correction.reason + '. '
                        : ''}
                      Check the amounts, then confirm.
                    </span>
                    <div className="sales-correction">
                      {correction.items.map((item) => (
                        <label key={item.productId}>
                          {productName(item.productId)}
                          <span className="sales-correction-input">
                            <Input
                              inputMode="decimal"
                              value={amounts[correction.correctionId + ':' + item.productId] ?? ''}
                              onChange={(e) =>
                                setAmounts({
                                  ...amounts,
                                  [correction.correctionId + ':' + item.productId]: e.target.value,
                                })
                              }
                            />
                            {UNIT[item.dimension] ?? ''}
                          </span>
                          <small>
                            Suggested {shown(item.dimension, item.suggestedMinor)}{' '}
                            {UNIT[item.dimension] ?? ''}
                          </small>
                        </label>
                      ))}
                    </div>
                  </div>
                  <div className="sales-actions">
                    <Button
                      size="sm"
                      disabled={busy}
                      onClick={() => {
                        let items;
                        try {
                          items = correction.items.map((item) => ({
                            productId: item.productId,
                            minor: toMinor(
                              item.dimension,
                              amounts[correction.correctionId + ':' + item.productId] ?? '',
                              { companyId, productId: item.productId },
                            ),
                          }));
                        } catch {
                          setError('Enter each amount as a number, such as 250 or 1.5.');
                          return;
                        }
                        void act({
                          action: 'applyCorrection',
                          correctionId: correction.correctionId,
                          items,
                        });
                      }}
                    >
                      Confirm correction
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section className="sales-block" aria-labelledby="sales-recent">
        <div className="sales-block-head">
          <h2 id="sales-recent">Recent sales</h2>
          {canManage && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setEntering((open) => !open)}
              aria-expanded={entering}
            >
              <PenLine size={14} aria-hidden="true" /> Enter sales by hand
            </Button>
          )}
        </div>

        {canManage && entering && (
          <form className="sales-hand" onSubmit={enterSales}>
            <p className="muted">For sales not in Clover.</p>
            <div className="sales-hand-row">
              <label>
                A name for these sales
                <Input
                  required
                  maxLength={100}
                  placeholder="Such as Monday market stall"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                />
                <small>Use a new name each time.</small>
              </label>
              <label>
                When they were sold
                <Input
                  required
                  type="datetime-local"
                  value={occurredAt}
                  onChange={(e) => setOccurredAt(e.target.value)}
                />
              </label>
            </div>
            {source === 'recipe_csv' ? (
              <>
                <p>From the file:</p>
                <ul className="sales-file">
                  {recipes
                    .filter((r) => quantities[r.recipeId])
                    .map((r) => (
                      <li key={r.recipeId}>
                        {r.name}: {quantities[r.recipeId]}
                      </li>
                    ))}
                </ul>
                <Button type="button" variant="outline" onClick={() => setSource('manual')}>
                  Enter items instead
                </Button>
              </>
            ) : (
              <>
                {manual.map((line) => {
                  const recipe = recipes.find((r) => r.recipeId === line.recipeId),
                    grouped = new Set(recipe?.choices?.flatMap((g) => g.modifierIds) ?? []);
                  const update = (change: Partial<Line>) =>
                    setManual((old) =>
                      old.map((l) => (l.id === line.id ? { ...l, ...change } : l)),
                    );
                  return (
                    <div className="builder-row" key={line.id}>
                      <label>
                        Item
                        <select
                          required
                          value={line.recipeId}
                          onChange={(e) => update({ recipeId: e.target.value, modifiers: {} })}
                        >
                          <option value="">Choose an item</option>
                          {recipes.map((r) => (
                            <option value={r.recipeId} key={r.recipeId}>
                              {r.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        How many
                        <Input
                          required
                          type="number"
                          min="1"
                          max="10000"
                          value={line.quantity}
                          onChange={(e) => update({ quantity: Number(e.target.value) })}
                        />
                      </label>
                      {recipe?.choices?.map((g) => (
                        <label key={g.id}>
                          {g.name}
                          <select
                            required
                            value={g.modifierIds.find((id) => line.modifiers[id]) ?? ''}
                            onChange={(e) =>
                              update({
                                modifiers: {
                                  ...Object.fromEntries(
                                    Object.entries(line.modifiers).filter(
                                      ([id]) => !g.modifierIds.includes(id),
                                    ),
                                  ),
                                  [e.target.value]: 1,
                                },
                              })
                            }
                          >
                            <option value="">Choose one</option>
                            {recipe.modifiers
                              .filter((m) => g.modifierIds.includes(m.modifierId))
                              .map((m) => (
                                <option value={m.modifierId} key={m.modifierId}>
                                  {m.name}
                                </option>
                              ))}
                          </select>
                        </label>
                      ))}
                      {recipe?.modifiers
                        .filter((m) => !grouped.has(m.modifierId))
                        .map((m) => (
                          <label key={m.modifierId}>
                            {m.name}
                            <select
                              value={line.modifiers[m.modifierId] ?? 0}
                              onChange={(e) =>
                                update({
                                  modifiers: {
                                    ...line.modifiers,
                                    [m.modifierId]: Number(e.target.value),
                                  },
                                })
                              }
                            >
                              {[0, 1, 2, 3, 4, 5].map((n) => (
                                <option value={n} key={n}>
                                  {n === 0 ? 'None' : `${n} per item`}
                                </option>
                              ))}
                            </select>
                          </label>
                        ))}
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => setManual((old) => old.filter((l) => l.id !== line.id))}
                      >
                        Remove
                      </Button>
                    </div>
                  );
                })}
                <p className="muted">One line per milk or other choice.</p>
                <div className="sales-hand-buttons">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() =>
                      setManual((old) => [
                        ...old,
                        { id: crypto.randomUUID(), recipeId: '', quantity: 1, modifiers: {} },
                      ])
                    }
                  >
                    Add an item
                  </Button>
                  <label className="sales-file-picker">
                    Or load a register file
                    <Input
                      type="file"
                      accept=".csv,text/csv"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (file) loadCsv(await file.text());
                      }}
                    />
                    <small>Columns recipe_id and quantity.</small>
                  </label>
                </div>
              </>
            )}
            <div className="sales-hand-buttons">
              <Button
                disabled={
                  busy ||
                  !reference.trim() ||
                  (source === 'manual'
                    ? !manual.length
                    : !Object.values(quantities).some((value) => value > 0))
                }
              >
                {busy ? 'Saving…' : 'Save sales'}
              </Button>
              <Button type="button" variant="ghost" onClick={() => setEntering(false)}>
                Cancel
              </Button>
            </div>
          </form>
        )}

        {!data ? (
          <p className="muted">Loading…</p>
        ) : events.length ? (
          <>
            <ul className="sales-list">
              {recent.map((item) => (
                <SaleRow
                  event={item}
                  detail={details[item.eventKey]}
                  system={system}
                  key={item.eventKey}
                >
                  {canManage && item.state === 'applied' && (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() =>
                        void act({ action: 'requestCorrection', eventKey: item.eventKey })
                      }
                    >
                      Correct stock
                    </Button>
                  )}
                </SaleRow>
              ))}
            </ul>
            {settled.length > 10 && (
              <Button variant="ghost" size="sm" onClick={() => setShowAll((all) => !all)}>
                {showAll ? (
                  <>
                    <ChevronUp size={14} aria-hidden="true" /> Show fewer
                  </>
                ) : (
                  <>
                    <ChevronDown size={14} aria-hidden="true" /> Show all {settled.length}
                  </>
                )}
              </Button>
            )}
          </>
        ) : (
          <p className="muted">No sales yet.</p>
        )}
      </section>

      {role === 'owner' && dismissed.length > 0 && (
        <details className="sales-block sales-dismissed">
          <summary>Dismissed sales ({dismissed.length})</summary>
          <p className="muted">
            Nothing was taken for these. Check one before taking it off stock.
          </p>
          <ul className="sales-list">
            {dismissed.map((item) => (
              <SaleRow
                event={item}
                detail={details[item.eventKey]}
                system={system}
                key={item.eventKey}
              >
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void act({ action: 'replay', eventKey: item.eventKey })}
                >
                  Take off stock
                </Button>
              </SaleRow>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
