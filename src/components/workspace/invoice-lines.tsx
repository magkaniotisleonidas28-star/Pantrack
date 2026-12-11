'use client';
// An invoice's lines (R4c, decision 0017), inside an opened invoice. Everyone sees them, prices
// included (the one place Staff see prices). Managers and the owner fill them in (from the reader,
// or typed), match each to a product or mark it "not stock", and confirm. Two flags: "Different
// item" (not matched yet) and "Doesn't add up". A reading only fills the form; nothing is kept as
// the lines until a person saves. R4d: managers and the owner also see "Price went up" and
// "Billed more than arrived", and confirming lists every price that differs, ticked, to update.
// R4e: the first time a manager or the owner opens an invoice without lines, it's read (the
// owner's choice); a reading already made fills the form instead. R4h: once confirmed, what
// arrived can be added to stock (invoice-stock.tsx).
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Plus, ScanText, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { StatusBadge } from '@/components/ui/status-badge';
import InvoiceStock from './invoice-stock';
import {
  formatCents,
  INVOICE_MAX_LINES,
  invoiceChecks,
  lineAmount,
  parseCents,
  parseQuantity,
  type InvoiceDetail,
  type InvoiceLine,
  type InvoiceLineInput,
  type InvoicePriceChange,
  type InvoiceProductCheck,
  type InvoiceProductChoice,
  type InvoiceReading,
  type InvoiceSummary,
} from '@/lib/supplier-invoice-contract';

const LEVEL = { manager: 'Manager', owner: 'Owner' } as const;
const NOT_STOCK = '__not_stock__';

type DraftLine = {
  key: string;
  description: string;
  quantity: string;
  unit: string;
  unitPrice: string;
  lineTotal: string;
  /** '' (not chosen), NOT_STOCK, or a product id. */
  match: string;
};
type Draft = {
  baseVersion: number;
  readingId: string | null;
  invoiceTotal: string;
  lines: DraftLine[];
};
type Problem = { message: string; code?: string };

const money = (cents: number | null) => (cents === null ? '' : (cents / 100).toFixed(2));
const amount = (value: number | null) => (value === null ? '' : String(value));
const newKey = () => crypto.randomUUID();
const emptyLine = (): DraftLine => ({
  key: newKey(),
  description: '',
  quantity: '',
  unit: '',
  unitPrice: '',
  lineTotal: '',
  match: '',
});
function draftLine(line: InvoiceLine): DraftLine {
  return {
    key: newKey(),
    description: line.description,
    quantity: amount(line.quantity),
    unit: line.unit ?? '',
    unitPrice: money(line.unitPrice),
    lineTotal: money(line.lineTotal),
    match: line.notStock ? NOT_STOCK : line.productId && !line.productRemoved ? line.productId : '',
  };
}
function shortDay(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
/** This device's time zone: that day's deliveries are found in it (R4d). */
const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const perUnit = (cents: number, unit: string) =>
  `${formatCents(cents)}${unit ? ` per ${unit}` : ''}`;
const priceMove = (change: Pick<InvoicePriceChange, 'from' | 'to' | 'unit'>) =>
  change.from === null
    ? `New · ${perUnit(change.to, change.unit)}`
    : `${formatCents(change.from)} → ${perUnit(change.to, change.unit)}`;
const few = (value: number) => String(Math.round(value * 100) / 100);

/** A draft line as the server takes it, or what is missing. A blank total is quantity × price. */
function parsedLine(line: DraftLine): { line: InvoiceLineInput } | { problem: string } {
  const quantity = line.quantity.trim() ? parseQuantity(line.quantity) : null;
  if (line.quantity.trim() && quantity === null) return { problem: 'Check the quantity.' };
  const unitPrice = line.unitPrice.trim() ? parseCents(line.unitPrice) : null;
  if (line.unitPrice.trim() && unitPrice === null) return { problem: 'Check the price.' };
  let lineTotal = line.lineTotal.trim() ? parseCents(line.lineTotal) : null;
  if (line.lineTotal.trim() && lineTotal === null) return { problem: 'Check the total.' };
  if (lineTotal === null && quantity !== null && unitPrice !== null)
    lineTotal = lineAmount(quantity, unitPrice);
  if (!line.description.trim()) return { problem: 'Add the item.' };
  if (lineTotal === null) return { problem: 'Add the total.' };
  const product = line.match && line.match !== NOT_STOCK ? line.match : null;
  if (product && quantity === null) return { problem: 'Add the quantity.' };
  if (product && lineTotal < 0) return { problem: 'Below zero: choose Not stock.' };
  return {
    line: {
      description: line.description.trim(),
      quantity,
      unit: line.unit.trim() || null,
      unitPrice,
      lineTotal,
      productId: product,
      notStock: line.match === NOT_STOCK,
    },
  };
}

async function send<T>(body: object): Promise<T> {
  let response: Response;
  try {
    response = await fetch('/api/invoices', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw { message: 'No connection. Try again.' } satisfies Problem;
  }
  const answer = (await response.json().catch(() => ({}))) as T & {
    error?: string;
    code?: string;
  };
  if (!response.ok)
    throw { message: answer.error || 'Not saved. Try again.', code: answer.code } satisfies Problem;
  return answer;
}

/** A product compared with the café's price and that day's deliveries (R4d). */
function ProductNotes({ check }: { check: InvoiceProductCheck }) {
  const { price, delivery } = check;
  const unitPrice = price.kind === 'unit',
    unitDelivery = delivery.kind === 'unit';
  return (
    <span className="invoice-line-checks">
      {price.kind === 'up' && (
        <span>
          <StatusBadge tone="warn">Price went up</StatusBadge>
          <small>{priceMove({ ...price, unit: check.unit })}</small>
        </span>
      )}
      {(price.kind === 'down' || price.kind === 'new') && (
        <small>
          {price.kind === 'down' ? 'Price down · ' : 'Price · '}
          {priceMove({ ...price, unit: check.unit })}
        </small>
      )}
      {price.kind === 'two_prices' && <small>Two prices for this product</small>}
      {delivery.kind === 'checked' && delivery.more && (
        <span>
          <StatusBadge tone="warn">Billed more than arrived</StatusBadge>
          <small>
            {delivery.arrived > 0
              ? `${few(delivery.arrived)} of ${few(delivery.billed)} arrived`
              : 'None recorded that day'}
          </small>
        </span>
      )}
      {delivery.kind === 'not_counted' && <small>Not counted in stock</small>}
      {(unitPrice || unitDelivery) && (
        <small>
          {unitPrice && unitDelivery
            ? 'Not checked'
            : unitPrice
              ? 'Price not checked'
              : 'Delivery not checked'}{' '}
          · unit differs
        </small>
      )}
    </span>
  );
}

/** One saved line, read-only; the first line of each product carries its comparison. */
function LineView({
  line,
  addsUp,
  check,
}: {
  line: InvoiceLine;
  addsUp: boolean | null;
  check?: InvoiceProductCheck;
}) {
  const different = !line.notStock && (line.productId === null || line.productRemoved);
  const flagged =
    check &&
    (check.price.kind === 'up' || (check.delivery.kind === 'checked' && check.delivery.more));
  return (
    <li className="invoice-line" data-flag={different || addsUp === false || flagged || undefined}>
      <span className="invoice-line-main">
        <strong>{line.description}</strong>
        {line.quantity !== null && (
          <small>
            {line.quantity}
            {line.unit ? ` ${line.unit}` : ''}
            {line.unitPrice !== null && ` × ${formatCents(line.unitPrice)}`}
          </small>
        )}
        <span className="invoice-line-match">
          {line.notStock ? (
            <small>Not stock</small>
          ) : different ? (
            <StatusBadge tone="warn">Different item</StatusBadge>
          ) : (
            <small>Product: {line.productName}</small>
          )}
          {addsUp === false && <StatusBadge tone="warn">Doesn’t add up</StatusBadge>}
        </span>
        {check && <ProductNotes check={check} />}
      </span>
      <span className="invoice-line-amount">{formatCents(line.lineTotal)}</span>
    </li>
  );
}

function ProductSelect({
  id,
  value,
  products,
  supplier,
  onChange,
}: {
  id: string;
  value: string;
  products: InvoiceProductChoice[];
  supplier: string;
  onChange: (value: string) => void;
}) {
  // The invoice's supplier first, then the others, each by name.
  const groups = new Map<string, InvoiceProductChoice[]>();
  for (const product of [...products].sort(
    (a, b) =>
      Number(b.supplier === supplier) - Number(a.supplier === supplier) ||
      a.supplier.localeCompare(b.supplier),
  )) {
    const name = product.supplier || 'Other products';
    groups.set(name, [...(groups.get(name) ?? []), product]);
  }
  return (
    <select
      id={id}
      className="invoice-select"
      value={value}
      data-empty={!value || undefined}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="">Choose…</option>
      <option value={NOT_STOCK}>Not stock (fee, tax, deposit)</option>
      {[...groups].map(([name, items]) => (
        <optgroup key={name} label={name}>
          {items.map((product) => (
            <option key={product.id} value={product.id}>
              {product.name}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

function Editor({
  draft,
  products,
  supplier,
  readBy,
  busy,
  problem,
  onChange,
  onSave,
  onCancel,
}: {
  draft: Draft;
  products: InvoiceProductChoice[];
  supplier: string;
  readBy: string | null;
  busy: boolean;
  problem: Problem | null;
  onChange: (draft: Draft) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const update = (key: string, change: Partial<DraftLine>) =>
    onChange({
      ...draft,
      lines: draft.lines.map((line) => (line.key === key ? { ...line, ...change } : line)),
    });
  const parsed = draft.lines.map(parsedLine);
  const ready = parsed.flatMap((item) => ('line' in item ? [item.line] : []));
  const total = parseCents(draft.invoiceTotal);
  const checks =
    total !== null && ready.length === parsed.length
      ? invoiceChecks({ invoiceTotal: total, lines: ready })
      : null;
  const linesTotal = ready.reduce((sum, line) => sum + line.lineTotal, 0);
  return (
    <form
      className="invoice-editor"
      onSubmit={(event) => {
        event.preventDefault();
        onSave();
      }}
    >
      {readBy && (
        <p className="invoice-read-note">
          <strong>Filled in by {readBy === 'fake' ? 'the test reader' : 'AI'}.</strong> Check each
          line against the pages.
        </p>
      )}
      <ol className="invoice-edit-lines">
        {draft.lines.map((line, index) => {
          const item = parsed[index];
          const check =
            'line' in item ? invoiceChecks({ invoiceTotal: 0, lines: [item.line] }).lines[0] : null;
          const expected =
            parseQuantity(line.quantity) !== null && parseCents(line.unitPrice) !== null
              ? lineAmount(parseQuantity(line.quantity)!, parseCents(line.unitPrice)!)
              : null;
          const id = `line-${line.key}`;
          return (
            <li key={line.key} className="invoice-edit-line">
              <label className="invoice-edit-item" htmlFor={`${id}-item`}>
                Item
                <Input
                  id={`${id}-item`}
                  value={line.description}
                  maxLength={200}
                  onChange={(event) => update(line.key, { description: event.target.value })}
                />
              </label>
              <label className="invoice-edit-product" htmlFor={`${id}-product`}>
                Product
                <ProductSelect
                  id={`${id}-product`}
                  value={line.match}
                  products={products}
                  supplier={supplier}
                  onChange={(match) => update(line.key, { match })}
                />
              </label>
              <label htmlFor={`${id}-qty`}>
                Qty
                <Input
                  id={`${id}-qty`}
                  inputMode="decimal"
                  value={line.quantity}
                  onChange={(event) => update(line.key, { quantity: event.target.value })}
                />
              </label>
              <label htmlFor={`${id}-unit`}>
                Unit
                <Input
                  id={`${id}-unit`}
                  value={line.unit}
                  maxLength={30}
                  onChange={(event) => update(line.key, { unit: event.target.value })}
                />
              </label>
              <label htmlFor={`${id}-price`}>
                Price
                <Input
                  id={`${id}-price`}
                  inputMode="decimal"
                  value={line.unitPrice}
                  onChange={(event) => update(line.key, { unitPrice: event.target.value })}
                />
              </label>
              <label htmlFor={`${id}-total`}>
                Total
                <Input
                  id={`${id}-total`}
                  inputMode="decimal"
                  value={line.lineTotal}
                  placeholder={expected === null ? '' : money(expected)}
                  onChange={(event) => update(line.key, { lineTotal: event.target.value })}
                />
              </label>
              <button
                type="button"
                className="invoice-edit-remove"
                aria-label={`Remove line ${index + 1}`}
                disabled={draft.lines.length === 1}
                onClick={() =>
                  onChange({ ...draft, lines: draft.lines.filter((l) => l.key !== line.key) })
                }
              >
                <X size={16} aria-hidden="true" />
              </button>
              <div className="invoice-edit-flags" aria-live="polite">
                {'problem' in item && (line.description || line.lineTotal || line.quantity) && (
                  <small className="invoice-edit-problem">{item.problem}</small>
                )}
                {check?.different && (
                  <span>
                    <StatusBadge tone="warn">Different item</StatusBadge>
                    <small>Choose its product, or Not stock.</small>
                  </span>
                )}
                {check?.addsUp === false && (
                  <span>
                    <StatusBadge tone="warn">Doesn’t add up</StatusBadge>
                    <small>
                      {line.quantity} × {formatCents(parseCents(line.unitPrice)!)} ={' '}
                      {formatCents(check.expected!)}
                    </small>
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      {draft.lines.length < INVOICE_MAX_LINES && (
        <Button
          type="button"
          variant="outline"
          className="invoice-edit-add"
          onClick={() => onChange({ ...draft, lines: [...draft.lines, emptyLine()] })}
        >
          <Plus size={16} aria-hidden="true" />
          Add line
        </Button>
      )}
      <div className="invoice-edit-total">
        <label htmlFor="invoice-total">
          Invoice total
          <Input
            id="invoice-total"
            inputMode="decimal"
            value={draft.invoiceTotal}
            onChange={(event) => onChange({ ...draft, invoiceTotal: event.target.value })}
          />
        </label>
        <p>
          Lines come to <strong>{formatCents(linesTotal)}</strong>
          {checks && !checks.totalAddsUp && (
            <>
              {' '}
              <StatusBadge tone="warn">Doesn’t add up</StatusBadge>
            </>
          )}
        </p>
      </div>
      {problem && (
        <p className="error" role="alert">
          {problem.message}
        </p>
      )}
      <div className="invoice-add-actions">
        <Button type="submit" disabled={busy}>
          {busy ? 'Saving…' : 'Save lines'}
        </Button>
        <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

export default function InvoiceLines({
  companyId,
  invoice,
  canEdit,
  onChanged,
}: {
  companyId: string;
  invoice: InvoiceSummary;
  /** Managers and the owner. */
  canEdit: boolean;
  /** `pricesChanged`: confirming updated product prices, so the product list reloads. */
  onChanged: (invoice: InvoiceSummary, pricesChanged?: boolean) => void;
}) {
  const [detail, setDetail] = useState<InvoiceDetail | null>(null),
    [loadProblem, setLoadProblem] = useState(''),
    [draft, setDraftState] = useState<Draft | null>(null),
    [readBy, setReadBy] = useState<string | null>(null),
    [busy, setBusy] = useState<'' | 'read' | 'save' | 'confirm'>(''),
    [problem, setProblem] = useState<Problem | null>(null),
    [asking, setAsking] = useState<'' | 'confirm' | 'anyway'>(''),
    [unticked, setUnticked] = useState<ReadonlySet<string>>(new Set()),
    [reloads, setReloads] = useState(0);
  // A retried request reuses its id, so the server does it once; any change starts a new one.
  const saveOp = useRef<string | null>(null),
    readOp = useRef<string | null>(null),
    confirmOp = useRef<{ key: string; id: string } | null>(null);
  const setDraft = (next: Draft | null) => {
    saveOp.current = null;
    setDraftState(next);
  };
  // A reading only fills the form. Readings are offered before lines are saved, so it starts the
  // first version.
  const fill = (reading: InvoiceReading) => {
    setReadBy(reading.reader);
    setDraft({
      baseVersion: 0,
      readingId: reading.readingId,
      invoiceTotal: money(reading.invoiceTotal),
      lines: reading.lines.length ? reading.lines.map(draftLine) : [emptyLine()],
    });
  };
  const read = async () => {
    setBusy('read');
    setProblem(null);
    readOp.current ??= crypto.randomUUID();
    try {
      const reading = await send<InvoiceReading>({
        companyId,
        action: 'read',
        invoiceId: invoice.id,
        operationId: readOp.current,
      });
      readOp.current = null;
      fill(reading);
    } catch (error) {
      const failed = error as Problem;
      if (failed.code) readOp.current = null;
      // The month's cap is reached: the invoice says reading is paused, with typing.
      if (failed.code === 'cap_reached') setReloads((n) => n + 1);
      else setProblem(failed);
    } finally {
      setBusy('');
    }
  };
  // Once per opening: the last reading fills the form, or, with none yet, it's read now.
  const opened = useRef(false);
  const onOpened = useEffectEvent((loaded: InvoiceDetail) => {
    if (opened.current) return;
    opened.current = true;
    if (!canEdit || loaded.invoice.status !== 'unconfirmed' || loaded.lines) return;
    if (loaded.latestReading) fill(loaded.latestReading);
    else if (loaded.canRead) void read();
  });
  useEffect(() => {
    let live = true;
    fetch(
      `/api/invoices?companyId=${encodeURIComponent(companyId)}&view=detail&invoiceId=${invoice.id}&timeZone=${encodeURIComponent(timeZone())}`,
      { cache: 'no-store' },
    )
      .then(async (response) => {
        const body = (await response.json().catch(() => ({}))) as InvoiceDetail & {
          error?: string;
        };
        if (!response.ok) throw new Error(body.error || 'Couldn’t load the lines.');
        return body;
      })
      .then(
        (body) => {
          if (!live) return;
          setDetail(body);
          onOpened(body);
        },
        (error: Error) =>
          live &&
          setLoadProblem(error instanceof TypeError ? 'No connection. Try again.' : error.message),
      );
    return () => {
      live = false;
    };
  }, [companyId, invoice.id, reloads]);

  if (loadProblem)
    return (
      <p className="error" role="alert">
        {loadProblem}
      </p>
    );
  if (!detail) return <p className="invoice-lines-loading">Loading lines…</p>;

  const saved = detail.lines;
  const confirmed = detail.confirmation;
  const editable = canEdit && detail.invoice.status === 'unconfirmed';
  const checks = saved ? invoiceChecks(saved) : null;
  const comparison = detail.comparison;
  // Each product's comparison shows on its first line.
  const firstLine = new Map<number, InvoiceProductCheck>();
  if (saved && comparison)
    for (const check of comparison.products) {
      const index = saved.lines.findIndex(
        (line) => line.productId === check.productId && !line.notStock,
      );
      if (index >= 0) firstLine.set(index, check);
    }
  const priceChanges = comparison?.priceChanges ?? [];
  const warnings = [
    ...(checks && !checks.addsUp ? ['Doesn’t add up'] : []),
    ...(comparison?.billedMore ? ['Billed more than arrived'] : []),
  ];

  function changed(next: InvoiceDetail, pricesChanged = false) {
    setDetail(next);
    onChanged(next.invoice, pricesChanged);
  }
  function typeLines() {
    setProblem(null);
    setReadBy(null);
    setDraft(
      saved
        ? {
            baseVersion: saved.version,
            readingId: null,
            invoiceTotal: money(saved.invoiceTotal),
            lines: saved.lines.map(draftLine),
          }
        : { baseVersion: 0, readingId: null, invoiceTotal: '', lines: [emptyLine()] },
    );
  }
  async function save() {
    if (!draft) return;
    const parsed = draft.lines.map(parsedLine);
    const first = parsed.findIndex((item) => 'problem' in item);
    if (first >= 0) {
      const item = parsed[first] as { problem: string };
      setProblem({ message: `Line ${first + 1}: ${item.problem}` });
      return;
    }
    const invoiceTotal = parseCents(draft.invoiceTotal);
    if (invoiceTotal === null) {
      setProblem({ message: 'Add the invoice total.' });
      return;
    }
    setBusy('save');
    setProblem(null);
    saveOp.current ??= crypto.randomUUID();
    try {
      const next = await send<InvoiceDetail>({
        companyId,
        action: 'lines',
        operationId: saveOp.current,
        invoiceId: invoice.id,
        baseVersion: draft.baseVersion,
        readingId: draft.readingId,
        invoiceTotal,
        lines: parsed.map((item) => (item as { line: InvoiceLineInput }).line),
        timeZone: timeZone(),
      });
      setDraft(null);
      setReadBy(null);
      changed(next);
    } catch (error) {
      if ((error as Problem).code) saveOp.current = null;
      setProblem(error as Problem);
    } finally {
      setBusy('');
    }
  }
  async function confirm(anyway: boolean) {
    if (!saved) return;
    setBusy('confirm');
    setProblem(null);
    const prices = priceChanges
      .filter((change) => !unticked.has(change.productId))
      .map(({ productId, from, to }) => ({ productId, from, to }));
    // A retry reuses the id only for the same lines and the same ticked prices.
    const key = `${saved.version}|${JSON.stringify(prices)}`;
    if (confirmOp.current?.key !== key) confirmOp.current = { key, id: crypto.randomUUID() };
    try {
      const next = await send<InvoiceDetail>({
        companyId,
        action: 'confirm',
        operationId: confirmOp.current.id,
        invoiceId: invoice.id,
        lineVersion: saved.version,
        anyway,
        prices,
        timeZone: timeZone(),
      });
      setAsking('');
      changed(next, prices.length > 0);
    } catch (error) {
      const failed = error as Problem;
      if (failed.code) confirmOp.current = null;
      if (failed.code === 'doesnt_add_up' || failed.code === 'billed_more') {
        // Something changed since the lines loaded: show it fresh, then ask.
        setAsking('anyway');
        setReloads((n) => n + 1);
      } else if (failed.code === 'prices_changed') {
        setAsking('');
        setProblem(failed);
        setReloads((n) => n + 1);
      } else {
        setAsking('');
        setProblem(failed);
      }
    } finally {
      setBusy('');
    }
  }
  const reload = () => {
    setDraft(null);
    setProblem(null);
    setAsking('');
    setReloads((n) => n + 1);
  };

  if (draft)
    return (
      <section className="invoice-lines" aria-label="Lines">
        <h3>Lines</h3>
        <Editor
          draft={draft}
          products={detail.products ?? []}
          supplier={invoice.supplier}
          readBy={readBy}
          busy={busy === 'save'}
          problem={problem}
          onChange={setDraft}
          onSave={() => void save()}
          onCancel={() => {
            setDraft(null);
            setProblem(null);
            setReadBy(null);
          }}
        />
        {problem?.code === 'conflict' && (
          <Button type="button" variant="outline" onClick={reload}>
            Reload lines
          </Button>
        )}
      </section>
    );

  return (
    <section className="invoice-lines" aria-label="Lines">
      <div className="invoice-lines-head">
        <h3>Lines</h3>
        {confirmed ? (
          <StatusBadge tone="good">Confirmed</StatusBadge>
        ) : (
          canEdit && <StatusBadge tone="warn">To check</StatusBadge>
        )}
      </div>
      {!saved ? (
        busy === 'read' ? (
          <p className="invoice-lines-empty" role="status">
            <strong>Reading the invoice…</strong> A few seconds.
          </p>
        ) : editable && detail.readingLimitReached ? (
          <p className="invoice-lines-empty">
            <strong>Reading is paused until next month.</strong> Type the lines in.
          </p>
        ) : (
          <p className="invoice-lines-empty">
            <strong>No lines yet.</strong>{' '}
            {!editable
              ? 'A manager adds them.'
              : detail.canRead
                ? 'Read them, or type them in.'
                : 'Type them in.'}
          </p>
        )
      ) : (
        <>
          <ul className="invoice-line-list">
            {saved.lines.map((line, index) => (
              <LineView
                key={index}
                line={line}
                addsUp={checks!.lines[index].addsUp}
                check={firstLine.get(index)}
              />
            ))}
          </ul>
          <dl className="invoice-lines-total">
            <div>
              <dt>Lines</dt>
              <dd>{formatCents(checks!.linesTotal)}</dd>
            </div>
            <div>
              <dt>Invoice total</dt>
              <dd>{formatCents(saved.invoiceTotal)}</dd>
            </div>
          </dl>
          {!checks!.totalAddsUp && (
            <p className="invoice-lines-flag">
              <StatusBadge tone="warn">Doesn’t add up</StatusBadge>
              <small>The lines don’t match the invoice total.</small>
            </p>
          )}
          {confirmed && !!confirmed.priceChanges?.length && (
            <div className="invoice-prices-updated">
              <strong>Prices updated</strong>
              <ul>
                {confirmed.priceChanges.map((change) => (
                  <li key={change.productId}>
                    <span>{change.productName}</span>
                    <small>{priceMove(change)}</small>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="invoice-detail-note">
            {confirmed
              ? `Confirmed by ${LEVEL[confirmed.confirmedLevel]} · ${shortDay(confirmed.confirmedAt)}${confirmed.addsUp ? '' : ' · didn’t add up'}${confirmed.billedMore ? ' · billed more than arrived' : ''}`
              : `Saved by ${LEVEL[saved.savedLevel]} · ${shortDay(saved.savedAt)}${saved.source === 'reader' ? ' · started from a reading' : ''}`}
          </p>
          {confirmed && detail.stock && (
            <InvoiceStock
              companyId={companyId}
              invoiceId={invoice.id}
              offer={detail.stock}
              onAdded={(next) => changed(next)}
              onStale={() => setReloads((n) => n + 1)}
            />
          )}
        </>
      )}
      {editable && (
        <>
          {saved && checks!.differentItems > 0 && (
            <p className="invoice-lines-flag">
              <strong>
                {checks!.differentItems} different item{checks!.differentItems === 1 ? '' : 's'}.
              </strong>{' '}
              Match each one, or mark it Not stock.
            </p>
          )}
          {asking ? (
            <div className="invoice-confirm-ask" role="group" aria-label="Confirm">
              {priceChanges.length > 0 && (
                <fieldset className="invoice-price-changes">
                  <legend>Update prices</legend>
                  {priceChanges.map((change) => (
                    <label key={change.productId}>
                      <input
                        type="checkbox"
                        checked={!unticked.has(change.productId)}
                        disabled={busy === 'confirm'}
                        onChange={(event) => {
                          const next = new Set(unticked);
                          if (event.target.checked) next.delete(change.productId);
                          else next.add(change.productId);
                          setUnticked(next);
                        }}
                      />
                      <span>{change.productName}</span>
                      <small>{priceMove(change)}</small>
                    </label>
                  ))}
                </fieldset>
              )}
              <span>
                {asking === 'anyway' ? (
                  <>
                    <strong>{warnings.length ? warnings.join(' · ') : 'Check again'}.</strong>{' '}
                    Confirm anyway?
                  </>
                ) : (
                  <>
                    <strong>Confirm this invoice?</strong> Lines can’t be changed after.
                  </>
                )}
              </span>
              <span className="invoice-confirm-buttons">
                <Button
                  type="button"
                  disabled={busy === 'confirm'}
                  onClick={() => void confirm(asking === 'anyway')}
                >
                  {busy === 'confirm'
                    ? 'Confirming…'
                    : asking === 'anyway'
                      ? 'Confirm anyway'
                      : 'Confirm'}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy === 'confirm'}
                  onClick={() => setAsking('')}
                >
                  {asking === 'anyway' ? 'Keep checking' : 'Not yet'}
                </Button>
              </span>
            </div>
          ) : (
            <div className="invoice-add-actions">
              {saved && (
                <Button
                  type="button"
                  disabled={!!busy || checks!.differentItems > 0}
                  onClick={() => {
                    setProblem(null);
                    setUnticked(new Set());
                    setAsking(warnings.length ? 'anyway' : 'confirm');
                  }}
                >
                  Confirm invoice
                </Button>
              )}
              {!saved && detail.canRead && (
                <Button type="button" disabled={!!busy} onClick={() => void read()}>
                  <ScanText size={16} aria-hidden="true" />
                  {busy === 'read' ? 'Reading…' : 'Read lines'}
                </Button>
              )}
              <Button type="button" variant="outline" disabled={!!busy} onClick={typeLines}>
                {saved ? 'Edit lines' : 'Type lines'}
              </Button>
            </div>
          )}
        </>
      )}
      {problem && (
        <p className="error" role="alert">
          {problem.message}
        </p>
      )}
      {problem?.code === 'conflict' && (
        <Button type="button" variant="outline" onClick={reload}>
          Reload lines
        </Button>
      )}
    </section>
  );
}
