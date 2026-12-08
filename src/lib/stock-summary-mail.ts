import type { StockAlertsView } from './stock-alerts';
import { workspaceHref } from './workspace-address';

export type StockSummaryEnv = {
  DB?: D1Database;
  APP_ORIGIN?: string;
  PANTRACK_EXACT_INVENTORY_PREVIEW?: string;
  PANTRACK_STOCK_SUMMARY_SEND?: string;
  PANTRACK_STOCK_SUMMARY_TRIAL_COMPANY?: string;
  PANTRACK_STOCK_SUMMARY_TRIAL_INBOX?: string;
  STOCK_SUMMARY_FROM?: string;
  STOCK_SUMMARY_RESEND_API_KEY?: string;
};

export type StockSummaryMail = {
  from: string;
  to: [string];
  subject: string;
  text: string;
  html: string;
};
export type StockSummarySendResult =
  { kind: 'accepted'; id: string } | { kind: 'rejected' | 'retry' | 'unknown' };

export function summaryEmailAddress(email?: string | null): email is string {
  return (
    !!email &&
    email.length <= 254 &&
    /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(email)
  );
}

export function stockSummaryConfig(env: StockSummaryEnv) {
  const { APP_ORIGIN: origin, STOCK_SUMMARY_FROM: from, STOCK_SUMMARY_RESEND_API_KEY: key } = env;
  if (
    env.PANTRACK_STOCK_SUMMARY_SEND !== 'enabled' ||
    env.PANTRACK_EXACT_INVENTORY_PREVIEW !== 'enabled' ||
    !summaryEmailAddress(from) ||
    !key ||
    !/^re_[A-Za-z0-9_-]+$/.test(key) ||
    !origin
  )
    return null;
  if (origin === 'https://pilot.pantrack.app' && from !== 'stock-alerts@auth.pantrack.app')
    return null;
  try {
    const url = new URL(origin);
    if (url.origin !== origin || url.protocol !== 'https:') return null;
    return { origin, from, key };
  } catch {
    return null;
  }
}

export function summaryRecipientInScope(env: StockSummaryEnv, companyId: string, email: string) {
  const company = env.PANTRACK_STOCK_SUMMARY_TRIAL_COMPANY;
  const inbox = env.PANTRACK_STOCK_SUMMARY_TRIAL_INBOX;
  // The pilot always requires both restrictions, even if a binding is left out.
  if (
    env.APP_ORIGIN !== 'https://pilot.pantrack.app' &&
    company === undefined &&
    inbox === undefined
  )
    return true;
  return company === companyId && summaryEmailAddress(inbox) && inbox === email;
}

const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

export function renderStockSummary(input: {
  from: string;
  to: string;
  origin: string;
  companyId: string;
  timeZone: string;
  view: StockAlertsView;
  names: ReadonlyMap<string, string>;
}): StockSummaryMail {
  const day = new Intl.DateTimeFormat('en-US', {
    timeZone: input.timeZone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  const lines = input.view.alerts.slice(0, 5).map((alert) => {
    const name = input.names.get(alert.productId);
    if (!name?.trim()) throw new Error('Stock summary product name unavailable');
    return alert.kind === 'ran_out'
      ? `Ran out · ${name} was reported out.`
      : `${alert.kind === 'urgent' ? 'Urgent' : 'Running low'} · ${name} will probably run out by ${day.format(new Date(alert.runOutAt!))}.`;
  });
  const notes: string[] = [];
  const more = input.view.alerts.length - lines.length;
  if (more > 0) notes.push(`${more} additional alert${more === 1 ? '' : 's'} on Home.`);
  const count = input.view.notEnoughToSay;
  if (count > 0)
    notes.push(`No forecast yet for ${count} stocked product${count === 1 ? '' : 's'}.`);
  const home =
    input.origin +
    workspaceHref({ page: 'home' }, new URLSearchParams({ company: input.companyId }).toString());
  return {
    from: input.from,
    to: [input.to],
    subject: 'Pantrack daily stock summary',
    text: [...lines, ...notes, '', `Open Pantrack Home\n${home}`].join('\n'),
    html:
      `<h1>Daily stock summary</h1><ul>${lines.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>` +
      notes.map((note) => `<p>${escapeHtml(note)}</p>`).join('') +
      `<p><a href="${escapeHtml(home)}">Open Pantrack Home</a></p>`,
  };
}

/** Writes are authorized and durably recorded by the caller before this request. */
export async function sendStockSummary(
  key: string,
  receiptId: string,
  payload: string,
  request: typeof fetch = fetch,
): Promise<StockSummarySendResult> {
  try {
    const result = await request('https://api.resend.com/emails', {
      method: 'POST',
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': `pantrack-stock-summary/${receiptId}`,
      },
      body: payload,
    });
    if (result.ok) {
      const body = (await result.json()) as { id?: unknown };
      return typeof body?.id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(body.id)
        ? { kind: 'accepted', id: body.id }
        : { kind: 'unknown' };
    }
    if (result.status === 429) return { kind: 'retry' };
    if (result.status >= 400 && result.status < 500 && ![408, 409].includes(result.status))
      return { kind: 'rejected' };
  } catch {
    // The provider may have accepted the request before the connection timed out.
  }
  return { kind: 'unknown' };
}
