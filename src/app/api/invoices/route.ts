import { env } from 'cloudflare:workers';
import { z } from 'zod';
import { database } from '@/db/raw';
import { withCompanyRoute } from '@/lib/authorization';
import { getChatGPTUser } from '@/lib/chatgpt-auth';
import { companyAccess } from '@/lib/company-access';
import { D1SupplierInvoiceLines } from '@/lib/d1-supplier-invoice-lines';
import { D1SupplierInvoices, InvoiceError, type InvoiceActor } from '@/lib/d1-supplier-invoices';
import { exactInventoryPreviewEnabled } from '@/lib/exact-inventory-gate';
import { R2InvoiceObjects } from '@/lib/invoice-files';
import { configuredInvoiceReader, type InvoiceReaderSettings } from '@/lib/invoice-reader-setup';
import {
  invoiceAddRequest,
  invoiceConfirmRequest,
  invoiceLinesRequest,
  invoiceReadRequest,
  invoiceRemoveRequest,
  invoiceStockRequest,
} from '@/lib/supplier-invoice-contract';

// R4b, R4c and R4d (decision 0017): supplier invoices. Every level adds and views them, lines and
// prices included (the one place Staff see prices); managers and the owner remove an unconfirmed
// one, save its lines, ask the reader, compare it with prices and deliveries, and confirm, which
// updates the ticked prices, then add what arrived to stock where stock is counted (R4h)
// (permissions in withCompanyRoute). Off unless
// PANTRACK_INVOICES is "enabled" and private storage (INVOICE_FILES) is bound, so the hosted site
// is unchanged until the owner has a private storage area set up.

type Bindings = InvoiceReaderSettings & {
  PANTRACK_INVOICES?: string;
  INVOICE_FILES?: R2Bucket;
};
const bindings = () => env as unknown as Bindings;
const off = () =>
  Response.json({ error: 'Invoices are off.', code: 'invoices_off' }, { status: 404 });
const service = () => {
  const bucket = bindings().INVOICE_FILES;
  return new D1SupplierInvoices(database(), bucket ? new R2InvoiceObjects(bucket) : null);
};
const lines = () => new D1SupplierInvoiceLines(database(), service());
const ready = () => bindings().PANTRACK_INVOICES === 'enabled' && !!bindings().INVOICE_FILES;
/** The fake locally or the owner's OpenAI reader; reading runs whenever one is set up, under the $10 cap (R4e). */
const reader = () => configuredInvoiceReader(bindings());

function failure(error: unknown) {
  if (error instanceof InvoiceError)
    return Response.json(
      { error: error.message, code: error.code },
      {
        status: {
          invalid_request: 400,
          too_large: 413,
          conflict: 409,
          missing: 404,
          storage_unavailable: 503,
          different_items: 409,
          doesnt_add_up: 409,
          reader_unavailable: 503,
          reader_failed: 503,
          billed_more: 409,
          prices_changed: 409,
          cap_reached: 429,
        }[error.code],
      },
    );
  if (error instanceof z.ZodError || error instanceof SyntaxError)
    return Response.json(
      { error: 'Check the invoice and try again.', code: 'invalid_request' },
      { status: 400 },
    );
  return Response.json(
    { error: 'The invoice may not have saved. Try again.', uncertain: true },
    { status: 503 },
  );
}

async function actor(companyId: string): Promise<InvoiceActor & { email: string }> {
  const user = await getChatGPTUser();
  const access = user ? await companyAccess(user, companyId) : null;
  if (!user || !access) throw new InvoiceError('missing', 'Sign in again.');
  return {
    userId: user.userId,
    level: access.role === 'employee' ? 'staff' : access.role,
    deviceId: user.deviceId ?? null,
    // Stock entries name who made them by email, as the stock page does (R4h).
    email: user.email,
  };
}

async function handleGET(req: Request) {
  if (!ready()) return off();
  const params = new URL(req.url).searchParams;
  const companyId = params.get('companyId')!;
  try {
    // Ready, and how many invoices wait to be checked (the menu count and Home's To do).
    if (params.get('view') === 'status')
      return Response.json({ ready: true, toCheck: await service().toCheck(companyId) });
    const invoiceId = params.get('invoiceId');
    if (invoiceId && params.get('view') === 'detail') {
      const id = z.string().uuid().parse(invoiceId);
      const { level } = await actor(companyId);
      // The device's time zone finds that day's deliveries (R4d) and dates stock added (R4h).
      return Response.json(
        await lines().detail(companyId, id, level, reader(), params.get('timeZone'), {
          stock: exactInventoryPreviewEnabled(),
        }),
      );
    }
    if (invoiceId) {
      const id = z.string().uuid().parse(invoiceId);
      const file = await service().file(companyId, id, Number(params.get('page') ?? '1'));
      const extension = file.mediaType === 'application/pdf' ? 'pdf' : 'jpg';
      return new Response(new Uint8Array(file.bytes), {
        headers: {
          'Content-Type': file.mediaType,
          'Content-Length': String(file.bytes.byteLength),
          'Content-Disposition': `inline; filename="invoice-${file.deliveredOn}-page-${file.page}.${extension}"`,
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'private, no-store',
        },
      });
    }
    return Response.json(await service().list(companyId, Number(params.get('offset') ?? '0')));
  } catch (error) {
    return failure(error);
  }
}

async function handlePOST(req: Request) {
  if (!ready()) return off();
  try {
    const body = (await req.json()) as { action?: unknown };
    if (body.action === 'add') {
      const input = invoiceAddRequest.parse(body);
      return Response.json(await service().add(input, await actor(input.companyId)));
    }
    if (body.action === 'remove') {
      const input = invoiceRemoveRequest.parse(body);
      return Response.json(
        await service().remove(input.companyId, input.invoiceId, await actor(input.companyId)),
      );
    }
    if (body.action === 'lines') {
      const input = invoiceLinesRequest.parse(body);
      return Response.json(await lines().save(input, await actor(input.companyId)));
    }
    if (body.action === 'read') {
      const input = invoiceReadRequest.parse(body);
      return Response.json(await lines().read(input, await actor(input.companyId), reader()));
    }
    if (body.action === 'stock') {
      const input = invoiceStockRequest.parse(body);
      // Only where stock is counted; managers and the owner (withCompanyRoute).
      if (!exactInventoryPreviewEnabled())
        throw new InvoiceError('missing', 'Stock isn’t counted here.');
      return Response.json(await lines().stock(input, await actor(input.companyId)));
    }
    if (body.action === 'confirm') {
      const input = invoiceConfirmRequest.parse(body);
      return Response.json(await lines().confirm(input, await actor(input.companyId)));
    }
    return Response.json({ error: 'Unknown action.', code: 'invalid_request' }, { status: 400 });
  } catch (error) {
    return failure(error);
  }
}

export const GET = withCompanyRoute('invoices', handleGET);
export const POST = withCompanyRoute('invoices', handlePOST);
