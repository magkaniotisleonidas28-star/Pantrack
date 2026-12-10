import { env } from 'cloudflare:workers';
import { z } from 'zod';
import { database } from '@/db/raw';
import { withCompanyRoute } from '@/lib/authorization';
import { getChatGPTUser } from '@/lib/chatgpt-auth';
import { companyAccess } from '@/lib/company-access';
import { D1SupplierInvoices, InvoiceError, type InvoiceActor } from '@/lib/d1-supplier-invoices';
import { R2InvoiceObjects } from '@/lib/invoice-files';
import { invoiceAddRequest, invoiceRemoveRequest } from '@/lib/supplier-invoice-contract';

// R4b (decision 0017): supplier invoices. Every level adds and views them (Staff included; the
// prices are only inside the page files, never in these answers); managers and the owner remove
// an unconfirmed one (permissions in withCompanyRoute). Off unless PANTRACK_INVOICES is
// "enabled" and private storage (INVOICE_FILES) is bound, so the hosted site is unchanged until
// the owner has a private storage area set up.

type Bindings = { PANTRACK_INVOICES?: string; INVOICE_FILES?: R2Bucket };
const bindings = () => env as unknown as Bindings;
const off = () =>
  Response.json({ error: 'Invoices are off.', code: 'invoices_off' }, { status: 404 });
const service = () => {
  const bucket = bindings().INVOICE_FILES;
  return new D1SupplierInvoices(database(), bucket ? new R2InvoiceObjects(bucket) : null);
};
const ready = () => bindings().PANTRACK_INVOICES === 'enabled' && !!bindings().INVOICE_FILES;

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

async function actor(companyId: string): Promise<InvoiceActor> {
  const user = await getChatGPTUser();
  const access = user ? await companyAccess(user, companyId) : null;
  if (!user || !access) throw new InvoiceError('missing', 'Sign in again.');
  return {
    userId: user.userId,
    level: access.role === 'employee' ? 'staff' : access.role,
    deviceId: user.deviceId ?? null,
  };
}

async function handleGET(req: Request) {
  if (!ready()) return off();
  const params = new URL(req.url).searchParams;
  const companyId = params.get('companyId')!;
  try {
    if (params.get('view') === 'status') return Response.json({ ready: true });
    const invoiceId = params.get('invoiceId');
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
    return Response.json({ error: 'Unknown action.', code: 'invalid_request' }, { status: 400 });
  } catch (error) {
    return failure(error);
  }
}

export const GET = withCompanyRoute('invoices', handleGET);
export const POST = withCompanyRoute('invoices', handlePOST);
