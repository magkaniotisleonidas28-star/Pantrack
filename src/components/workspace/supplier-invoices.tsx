'use client';
// Supplier invoices (R4b and R4c, decision 0017). One screen for the menu's Invoices page and the
// Staff tablet's Invoices tile: a big "Add invoice" button, then the café's invoices by delivery
// day. Every level adds and opens them and sees their lines (the one place Staff see prices);
// managers and the owner fill in the lines, confirm, and remove one added by mistake.
// Photos are prepared on this device first (resized and re-saved, which drops location data).
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  FileUp,
  ImageIcon,
  Plus,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { StatusBadge } from '@/components/ui/status-badge';
import { preparePhoto } from '@/lib/photo-prepare';
import InvoiceLines from './invoice-lines';
import InvoiceReadingUsageNote from './invoice-reading-usage';
import {
  formatCents,
  INVOICE_DAYS_BACK,
  INVOICE_MAX_PHOTOS,
  INVOICE_PDF_MAX_BYTES,
  INVOICE_PHOTO_MAX_BYTES,
  INVOICE_PHOTO_MAX_SIDE,
  looksLikePdf,
  type InvoiceList,
  type InvoiceSummary,
} from '@/lib/supplier-invoice-contract';
import './supplier-invoices.css';

const OTHER = '__other__';
const INVOICE_PHOTO = {
  sides: [INVOICE_PHOTO_MAX_SIDE, 1800],
  maxBytes: INVOICE_PHOTO_MAX_BYTES,
};

const pad = (n: number) => String(n).padStart(2, '0');
function localDay(offset = 0) {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
function dayLabel(day: string) {
  if (day === localDay()) return 'Today';
  if (day === localDay(-1)) return 'Yesterday';
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(y !== new Date().getFullYear() ? { year: 'numeric' } : {}),
  });
}
const size = (bytes: number) =>
  bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.ceil(bytes / 1000)} KB`;
const LEVEL = { staff: 'Staff', manager: 'Manager', owner: 'Owner' } as const;

function fileUrl(companyId: string, invoiceId: string, page: number) {
  return `/api/invoices?companyId=${encodeURIComponent(companyId)}&invoiceId=${invoiceId}&page=${page}`;
}

function base64(bytes: Uint8Array) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

export type InvoiceStatus = { ready: boolean | null; toCheck: number };

/**
 * Whether invoices are switched on for this café (they need private storage), and how many wait
 * to be checked (R4c). Asked again whenever `refresh` changes.
 */
export function useInvoiceStatus(companyId: string, refresh: unknown = 0): InvoiceStatus {
  const [status, setStatus] = useState<InvoiceStatus>({ ready: null, toCheck: 0 });
  useEffect(() => {
    let live = true;
    // The answer is read to the end: a reply left unread keeps the request open in the browser.
    fetch(`/api/invoices?companyId=${encodeURIComponent(companyId)}&view=status`, {
      cache: 'no-store',
    })
      .then(async (response) => {
        const body = (await response.json().catch(() => null)) as {
          ready?: boolean;
          toCheck?: number;
        } | null;
        return response.ok && body?.ready === true
          ? { ready: true, toCheck: typeof body.toCheck === 'number' ? body.toCheck : 0 }
          : { ready: false, toCheck: 0 };
      })
      .then(
        (next) => live && setStatus(next),
        () => live && setStatus({ ready: false, toCheck: 0 }),
      );
    return () => {
      live = false;
    };
  }, [companyId, refresh]);
  return status;
}

/** Whether invoices are switched on for this café. */
export function useInvoicesReady(companyId: string) {
  return useInvoiceStatus(companyId).ready;
}

type Photo = { data: string; bytes: number; url: string };
type Pdf = { data: string; bytes: number; name: string };

function AddInvoice({
  companyId,
  suppliers,
  onSaved,
  onCancel,
}: {
  companyId: string;
  suppliers: string[];
  onSaved: (invoice: InvoiceSummary) => void;
  onCancel: () => void;
}) {
  const [photos, setPhotos] = useState<Photo[]>([]),
    [pdf, setPdf] = useState<Pdf | null>(null),
    [choice, setChoice] = useState(''),
    [typed, setTyped] = useState(''),
    [day, setDay] = useState(localDay()),
    [preparing, setPreparing] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    // "Take photo" only where there is a camera to point: phones and tablets.
    [touch] = useState(
      () => typeof window !== 'undefined' && window.matchMedia('(any-pointer: coarse)').matches,
    );
  const camera = useRef<HTMLInputElement>(null),
    picker = useRef<HTMLInputElement>(null),
    // One id per upload: sending it again after a lost answer returns the same invoice.
    operation = useRef('');
  // Previews are let go when the form closes; removing one page lets go of its own.
  const previews = useRef<Photo[]>([]);
  useEffect(() => {
    previews.current = photos;
  }, [photos]);
  useEffect(
    () => () => {
      for (const photo of previews.current) URL.revokeObjectURL(photo.url);
    },
    [],
  );
  const changed = () => {
    operation.current = '';
    setError('');
  };
  const supplier = choice === OTHER || !suppliers.length ? typed.trim() : choice;
  const full = !!pdf || photos.length >= INVOICE_MAX_PHOTOS;

  async function addFiles(event: ChangeEvent<HTMLInputElement>) {
    const chosen = [...(event.target.files ?? [])];
    event.target.value = '';
    if (!chosen.length) return;
    changed();
    const pdfs = chosen.filter(
      (file) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name),
    );
    if (pdfs.length) {
      if (chosen.length > 1 || photos.length) {
        setError('A PDF goes on its own, without photos.');
        return;
      }
      if (pdfs[0].size > INVOICE_PDF_MAX_BYTES) {
        setError('This PDF is over 10 MB.');
        return;
      }
      const bytes = new Uint8Array(await pdfs[0].arrayBuffer());
      if (!looksLikePdf(bytes)) {
        setError('This file is not a PDF.');
        return;
      }
      setPdf({ data: base64(bytes), bytes: bytes.length, name: pdfs[0].name });
      return;
    }
    if (photos.length + chosen.length > INVOICE_MAX_PHOTOS) {
      setError(`Up to ${INVOICE_MAX_PHOTOS} pages.`);
      return;
    }
    setPreparing(true);
    try {
      const ready: Photo[] = [];
      for (const file of chosen) {
        const prepared = await preparePhoto(file, INVOICE_PHOTO);
        const bytes = Uint8Array.from(atob(prepared.data), (c) => c.charCodeAt(0));
        ready.push({
          data: prepared.data,
          bytes: prepared.bytes,
          url: URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' })),
        });
      }
      setPhotos((current) => [...current, ...ready]);
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      setPreparing(false);
    }
  }
  function dropPhoto(index: number) {
    changed();
    setPhotos((current) => {
      URL.revokeObjectURL(current[index].url);
      return current.filter((_, i) => i !== index);
    });
  }

  async function save() {
    if (!photos.length && !pdf) return setError('Add a photo or a file.');
    if (!supplier) return setError('Choose the supplier.');
    if (!operation.current) operation.current = crypto.randomUUID();
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/invoices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          companyId,
          action: 'add',
          operationId: operation.current,
          supplier,
          deliveredOn: day,
          files: pdf
            ? [{ mediaType: 'application/pdf', data: pdf.data }]
            : photos.map((photo) => ({ mediaType: 'image/jpeg', data: photo.data })),
        }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        invoice?: InvoiceSummary;
        error?: string;
      };
      if (!response.ok || !body.invoice) throw new Error(body.error || 'Not saved. Try again.');
      operation.current = '';
      onSaved(body.invoice);
    } catch (problem) {
      setError(
        problem instanceof TypeError ? 'No connection. Try again.' : (problem as Error).message,
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="invoice-add"
      aria-labelledby="invoice-add-title"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <div className="invoice-add-top">
        <h2 id="invoice-add-title">Add invoice</h2>
        <Button type="button" variant="ghost" size="icon" aria-label="Close" onClick={onCancel}>
          <X size={18} />
        </Button>
      </div>

      <div className="invoice-pages" aria-label="Pages">
        {photos.map((photo, index) => (
          <figure className="invoice-thumb" key={photo.url}>
            <img src={photo.url} alt={`Page ${index + 1}`} />
            <figcaption>Page {index + 1}</figcaption>
            <button
              type="button"
              className="invoice-thumb-remove"
              aria-label={`Remove page ${index + 1}`}
              onClick={() => dropPhoto(index)}
            >
              <X size={16} />
            </button>
          </figure>
        ))}
        {pdf && (
          <div className="invoice-pdf-chip">
            <FileText size={22} aria-hidden="true" />
            <span>
              <strong>{pdf.name}</strong>
              <small>{size(pdf.bytes)}</small>
            </span>
            <button
              type="button"
              className="invoice-thumb-remove"
              aria-label="Remove file"
              onClick={() => {
                changed();
                setPdf(null);
              }}
            >
              <X size={16} />
            </button>
          </div>
        )}
        {!full && (
          <div className="invoice-drop">
            {touch && (
              <Button
                type="button"
                variant="outline"
                size="lg"
                disabled={preparing || busy}
                onClick={() => camera.current?.click()}
              >
                <Camera size={20} aria-hidden="true" />
                {photos.length ? 'Next page' : 'Take photo'}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="lg"
              disabled={preparing || busy}
              onClick={() => picker.current?.click()}
            >
              <FileUp size={20} aria-hidden="true" />
              {photos.length ? 'Add a page' : 'Choose file'}
            </Button>
            <small>
              {preparing
                ? 'Preparing photo…'
                : photos.length
                  ? `Up to ${INVOICE_MAX_PHOTOS} pages`
                  : 'One photo per page, or a PDF'}
            </small>
            <input
              ref={camera}
              type="file"
              accept="image/*"
              capture="environment"
              hidden
              onChange={addFiles}
            />
            <input
              ref={picker}
              type="file"
              accept={photos.length ? 'image/*' : 'application/pdf,image/*'}
              multiple
              hidden
              onChange={addFiles}
            />
          </div>
        )}
      </div>

      <div className="invoice-fields">
        <label>
          Supplier
          {suppliers.length > 0 && (
            <select
              className="invoice-select"
              value={choice}
              onChange={(event) => {
                changed();
                setChoice(event.target.value);
              }}
            >
              <option value="" disabled>
                Choose…
              </option>
              {suppliers.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
              <option value={OTHER}>Other supplier…</option>
            </select>
          )}
        </label>
        {(choice === OTHER || !suppliers.length) && (
          <label>
            {suppliers.length ? 'Supplier name' : <span className="sr-only">Supplier name</span>}
            <Input
              value={typed}
              maxLength={120}
              placeholder="Supplier name"
              autoFocus={choice === OTHER}
              onChange={(event) => {
                changed();
                setTyped(event.target.value);
              }}
            />
          </label>
        )}
        <label>
          Delivered
          <Input
            type="date"
            value={day}
            max={localDay()}
            min={localDay(-INVOICE_DAYS_BACK + 1)}
            required
            onChange={(event) => {
              changed();
              setDay(event.target.value);
            }}
          />
        </label>
      </div>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="invoice-add-actions">
        <Button type="submit" size="lg" disabled={busy || preparing}>
          {busy ? 'Saving…' : 'Save invoice'}
        </Button>
        <Button type="button" variant="outline" size="lg" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** One page at full width, over the screen; Escape or Close returns to the list. */
function PageViewer({
  companyId,
  invoice,
  page,
  onPage,
  onClose,
}: {
  companyId: string;
  invoice: InvoiceSummary;
  page: number;
  onPage: (page: number) => void;
  onClose: () => void;
}) {
  const close = useRef<HTMLButtonElement>(null);
  const count = invoice.pages.length;
  useEffect(() => {
    close.current?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
    };
  }, []);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (event.key === 'ArrowRight' && page < count) onPage(page + 1);
      if (event.key === 'ArrowLeft' && page > 1) onPage(page - 1);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [page, count, onPage, onClose]);
  return (
    <div
      className="invoice-viewer"
      role="dialog"
      aria-modal="true"
      aria-label={`${invoice.supplier}, page ${page} of ${count}`}
    >
      <div className="invoice-viewer-bar">
        <span>
          <strong>{invoice.supplier}</strong>
          <small>
            Page {page} of {count}
          </small>
        </span>
        {count > 1 && (
          <>
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Previous page"
              disabled={page === 1}
              onClick={() => onPage(page - 1)}
            >
              <ChevronLeft size={18} />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Next page"
              disabled={page === count}
              onClick={() => onPage(page + 1)}
            >
              <ChevronRight size={18} />
            </Button>
          </>
        )}
        <Button ref={close} type="button" onClick={onClose}>
          <X size={18} aria-hidden="true" />
          Close
        </Button>
      </div>
      <div className="invoice-viewer-page">
        <img src={fileUrl(companyId, invoice.id, page)} alt={`${invoice.supplier}, page ${page}`} />
      </div>
    </div>
  );
}

function InvoiceDetail({
  companyId,
  invoice,
  canRemove,
  onRemoved,
  onChanged,
}: {
  companyId: string;
  invoice: InvoiceSummary;
  /** Managers and the owner: remove, fill in lines and confirm. */
  canRemove: boolean;
  onRemoved: () => void;
  onChanged: (invoice: InvoiceSummary, pricesChanged?: boolean) => void;
}) {
  const [confirming, setConfirming] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [viewing, setViewing] = useState<number | null>(null);
  async function remove() {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/invoices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ companyId, action: 'remove', invoiceId: invoice.id }),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(body.error || 'Not removed. Try again.');
      onRemoved();
    } catch (problem) {
      setError(
        problem instanceof TypeError ? 'No connection. Try again.' : (problem as Error).message,
      );
      setBusy(false);
    }
  }
  return (
    <div className="invoice-detail">
      {invoice.kind === 'pdf' ? (
        <Button asChild variant="outline" size="lg">
          <a href={fileUrl(companyId, invoice.id, 1)} target="_blank" rel="noopener">
            <ExternalLink size={18} aria-hidden="true" />
            Open PDF
          </a>
        </Button>
      ) : (
        <div className="invoice-detail-pages">
          {invoice.pages.map((page) => (
            <button
              type="button"
              key={page.page}
              className="invoice-page-preview"
              aria-label={`View page ${page.page}`}
              onClick={() => setViewing(page.page)}
            >
              <img loading="lazy" src={fileUrl(companyId, invoice.id, page.page)} alt="" />
              <span>Page {page.page}</span>
            </button>
          ))}
        </div>
      )}
      {viewing !== null && (
        <PageViewer
          companyId={companyId}
          invoice={invoice}
          page={viewing}
          onPage={setViewing}
          onClose={() => setViewing(null)}
        />
      )}
      <InvoiceLines
        companyId={companyId}
        invoice={invoice}
        canEdit={canRemove}
        onChanged={onChanged}
      />
      <p className="invoice-detail-note">
        Added by {LEVEL[invoice.addedLevel]} · kept until {invoice.keepUntil.slice(0, 4)}
      </p>
      {canRemove && invoice.status === 'unconfirmed' && (
        <div className="invoice-remove">
          {confirming ? (
            <>
              <span>
                <strong>Remove this invoice?</strong> Its pages are deleted.
              </span>
              <Button
                type="button"
                variant="destructive"
                disabled={busy}
                onClick={() => void remove()}
              >
                {busy ? 'Removing…' : 'Remove'}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => setConfirming(false)}
              >
                Keep
              </Button>
            </>
          ) : (
            <Button type="button" variant="outline" onClick={() => setConfirming(true)}>
              Remove
            </Button>
          )}
        </div>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export default function SupplierInvoices({
  companyId,
  role,
  tablet = false,
  onChanged,
}: {
  companyId: string;
  role: string;
  tablet?: boolean;
  /**
   * An invoice was added, confirmed or removed (the menu count and Home's To do);
   * `pricesChanged` when confirming updated product prices (R4d).
   */
  onChanged?: (change?: { pricesChanged: boolean }) => void;
}) {
  const canRemove = role === 'owner' || role === 'manager';
  const [list, setList] = useState<InvoiceList | null>(null),
    [error, setError] = useState(''),
    [adding, setAdding] = useState(false),
    [open, setOpen] = useState<string | null>(null),
    [notice, setNotice] = useState(''),
    [loadingMore, setLoadingMore] = useState(false);
  const load = useCallback(
    async (offset = 0) => {
      const response = await fetch(
        `/api/invoices?companyId=${encodeURIComponent(companyId)}&offset=${offset}`,
        { cache: 'no-store' },
      );
      const body = (await response.json().catch(() => ({}))) as InvoiceList & { error?: string };
      if (!response.ok) throw new Error(body.error || 'Couldn’t load invoices.');
      return body;
    },
    [companyId],
  );
  useEffect(() => {
    let live = true;
    load().then(
      (body) => live && setList(body),
      (problem: Error) => live && setError(problem.message),
    );
    return () => {
      live = false;
    };
  }, [load]);

  async function more() {
    if (!list) return;
    setLoadingMore(true);
    try {
      const next = await load(list.invoices.length);
      setList({
        ...next,
        invoices: [
          ...list.invoices,
          ...next.invoices.filter((i) => !list.invoices.some((x) => x.id === i.id)),
        ],
      });
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      setLoadingMore(false);
    }
  }
  function saved(invoice: InvoiceSummary) {
    setAdding(false);
    setNotice(`Invoice saved · ${invoice.supplier}`);
    load().then(setList, () => {});
    onChanged?.();
  }
  function removed(id: string) {
    setOpen(null);
    setNotice('Invoice removed.');
    setList((current) =>
      current ? { ...current, invoices: current.invoices.filter((i) => i.id !== id) } : current,
    );
    onChanged?.();
  }
  function updated(invoice: InvoiceSummary, pricesChanged = false) {
    setList((current) =>
      current
        ? {
            ...current,
            invoices: current.invoices.map((i) => (i.id === invoice.id ? invoice : i)),
          }
        : current,
    );
    onChanged?.({ pricesChanged });
  }

  const days: [string, InvoiceSummary[]][] = [];
  for (const invoice of list?.invoices ?? []) {
    const last = days[days.length - 1];
    if (last?.[0] === invoice.deliveredOn) last[1].push(invoice);
    else days.push([invoice.deliveredOn, [invoice]]);
  }

  return (
    <section className="invoices-page" data-tablet={tablet || undefined}>
      {!tablet && (
        <div className="page-heading">
          <div>
            <h1>Invoices</h1>
          </div>
        </div>
      )}
      <p className="invoices-intro">Supplier invoices from each delivery, kept 7 years.</p>
      {role === 'owner' && <InvoiceReadingUsageNote companyId={companyId} />}
      {notice && (
        <p className="invoices-notice" role="status">
          {notice}
        </p>
      )}
      {adding ? (
        <AddInvoice
          companyId={companyId}
          suppliers={list?.suppliers ?? []}
          onSaved={saved}
          onCancel={() => setAdding(false)}
        />
      ) : (
        <Button
          type="button"
          size="lg"
          className="invoices-add-button"
          disabled={!list}
          onClick={() => {
            setNotice('');
            setOpen(null);
            setAdding(true);
          }}
        >
          <Plus size={20} aria-hidden="true" />
          Add invoice
        </Button>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!list && !error && <p role="status">Loading…</p>}
      {list && !list.invoices.length && (
        <p className="invoices-empty">
          <strong>No invoices yet.</strong> Add one when a delivery arrives.
        </p>
      )}
      {days.map(([day, invoices]) => (
        <section className="invoice-day" key={day} aria-label={dayLabel(day)}>
          <h2>{dayLabel(day)}</h2>
          <ul>
            {invoices.map((invoice) => (
              <li
                key={invoice.id}
                className="invoice-row"
                data-open={open === invoice.id || undefined}
              >
                <button
                  type="button"
                  className="invoice-row-main"
                  aria-expanded={open === invoice.id}
                  onClick={() => setOpen(open === invoice.id ? null : invoice.id)}
                >
                  <span className="invoice-row-icon" aria-hidden="true">
                    {invoice.kind === 'pdf' ? <FileText size={20} /> : <ImageIcon size={20} />}
                  </span>
                  <span className="invoice-row-text">
                    <strong>{invoice.supplier}</strong>
                    <small>
                      {invoice.kind === 'pdf'
                        ? 'PDF'
                        : `${invoice.pages.length} page${invoice.pages.length === 1 ? '' : 's'}`}
                    </small>
                  </span>
                  <span className="invoice-row-side">
                    {invoice.invoiceTotal !== null && (
                      <strong>{formatCents(invoice.invoiceTotal)}</strong>
                    )}
                    {invoice.status === 'confirmed' ? (
                      <StatusBadge tone="good">Confirmed</StatusBadge>
                    ) : (
                      canRemove && <StatusBadge tone="warn">To check</StatusBadge>
                    )}
                  </span>
                  <ChevronDown size={18} className="invoice-row-chevron" aria-hidden="true" />
                </button>
                {open === invoice.id && (
                  <InvoiceDetail
                    companyId={companyId}
                    invoice={invoice}
                    canRemove={canRemove}
                    onRemoved={() => removed(invoice.id)}
                    onChanged={updated}
                  />
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {list?.more && (
        <Button type="button" variant="outline" disabled={loadingMore} onClick={() => void more()}>
          {loadingMore ? 'Loading…' : 'Show more'}
        </Button>
      )}
    </section>
  );
}
