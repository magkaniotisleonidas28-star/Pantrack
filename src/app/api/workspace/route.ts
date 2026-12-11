import { withCompanyRoute } from '@/lib/authorization';
import { getChatGPTUser } from '@/lib/chatgpt-auth';
import { database } from '@/db/raw';
import { samples, type Product } from '@/lib/pantry';
import { z } from 'zod';
import { CURATED_UNIT_IDS } from '@/lib/inventory-quantities';
import { companyAccess } from '@/lib/company-access';
import { removeProduct, removeSampleProducts, restoreProduct } from '@/lib/product-removal';
import { KEEPS_FOR_MAX_DAYS } from '@/lib/delivery-dates';
const product = z.object({
  id: z.string().min(1).max(100),
  name: z.string().trim().min(1).max(150),
  supplier: z.string().trim().min(1).max(100),
  // The supplier's code can wait (2026-12-10); a product without one can't be put in an order yet.
  sku: z.string().trim().max(100),
  pack: z.string().trim().min(1).max(100),
  unit: z.string().trim().min(1).max(30),
  price: z.number().int().min(0).max(10000000),
  priceKnown: z.boolean().optional(),
  category: z.string().max(60),
  url: z.union([
    z.literal(''),
    z
      .string()
      .url()
      .refine((v) => v.startsWith('https://') || v.startsWith('http://')),
  ]),
  sample: z.boolean(),
  // How much one order unit holds, for working out cost per unit (costs, C1).
  contents: z
    .object({
      amount: z
        .string()
        .trim()
        .regex(/^(?:0|[1-9]\d{0,8})(?:\.\d{1,6})?$/)
        .refine((v) => Number(v) > 0),
      unitId: z.enum(CURATED_UNIT_IDS),
    })
    .strict()
    .optional(),
  // How many days a delivery of it keeps; unset means it isn't tracked (expiry, R3b).
  keepsForDays: z.number().int().min(1).max(KEEPS_FOR_MAX_DAYS).optional(),
});

/** A product as Staff may receive it: no price or price status. */
function withoutPrice(product: Product) {
  const { price: _price, priceKnown: _known, ...rest } = product;
  return rest;
}

async function handleGET(req: Request) {
  const u = await getChatGPTUser();
  if (!u) return Response.json({ error: 'Please sign in again.' }, { status: 401 });
  const companyId = new URL(req.url).searchParams.get('companyId');
  if (!(await companyAccess(u, companyId)))
    return Response.json({ error: 'You do not have access to this company.' }, { status: 403 });
  try {
    const db = database();
    const [p, o] = await Promise.all([
      db
        .prepare('SELECT data FROM products WHERE owner=? ORDER BY id')
        .bind(companyId)
        .all<{ data: string }>(),
      db
        .prepare('SELECT data FROM orders WHERE owner=? ORDER BY created DESC')
        .bind(companyId)
        .all<{ data: string }>(),
    ]);
    const all = p.results.map((r) => JSON.parse(r.data) as Product),
      employee = (await companyAccess(u, companyId))?.role === 'employee';
    return Response.json(
      {
        // Removed products stay out of every list; only the catalog can restore them.
        // Staff never receive prices (decision 0013): they are left out, not just hidden.
        products: all
          .filter((product) => !product.removedAt)
          .map((product) => (employee ? withoutPrice(product) : product)),
        removedProducts: employee ? [] : all.filter((product) => product.removedAt),
        orders: employee ? [] : o.results.map((r) => JSON.parse(r.data)),
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (e) {
    console.error(e);
    return Response.json(
      { error: 'Could not load your workspace. Please retry.' },
      { status: 503 },
    );
  }
}

async function handlePOST(req: Request) {
  const u = await getChatGPTUser();
  if (!u) return Response.json({ error: 'Please sign in again.' }, { status: 401 });
  if (req.headers.get('sec-fetch-site') === 'cross-site')
    return Response.json({ error: 'Invalid request origin' }, { status: 403 });
  if (!req.headers.get('content-type')?.startsWith('application/json'))
    return Response.json({ error: 'JSON required' }, { status: 415 });
  try {
    const b = (await req.json()) as {
        action?: string;
        product?: unknown;
        companyId?: string;
        id?: string;
      },
      db = database();
    const companyId = b.companyId;
    const access = await companyAccess(u, companyId);
    if (!access)
      return Response.json({ error: 'You do not have access to this company.' }, { status: 403 });
    if (!['owner', 'manager'].includes(access.role))
      return Response.json(
        { error: 'You do not have permission to change orders or products.' },
        { status: 403 },
      );
    if (b.action === 'remove') {
      const id = z.string().uuid().parse(b.id);
      await db.batch([
        db
          .prepare(
            "INSERT OR IGNORE INTO removed_orders(company_id,order_id,removed_by,removed_at) SELECT owner,id,?,? FROM orders WHERE owner=? AND id=? AND json_extract(data,'$.status')=?",
          )
          .bind(u.userId, new Date().toISOString(), companyId, id, 'Prepared — not sent'),
        db
          .prepare(
            "DELETE FROM orders WHERE owner=? AND id=? AND json_extract(data,'$.status')=? AND EXISTS (SELECT 1 FROM removed_orders WHERE company_id=? AND order_id=?)",
          )
          .bind(companyId, id, 'Prepared — not sent', companyId, id),
      ]);
      const remaining = await db
        .prepare('SELECT id FROM orders WHERE owner=? AND id=?')
        .bind(companyId, id)
        .first();
      if (remaining)
        return Response.json(
          { error: 'Only prepared, unsent orders can be removed.' },
          { status: 409 },
        );
      const removed = await db
        .prepare('SELECT order_id FROM removed_orders WHERE company_id=? AND order_id=?')
        .bind(companyId, id)
        .first();
      if (!removed) return Response.json({ error: 'Order not found.' }, { status: 404 });
      return Response.json({ removedId: id });
    }
    if (b.action === 'product') {
      const p = product.parse(b.product);
      // A removed product keeps its record; restore it before editing.
      const saved = await db
        .prepare(
          `INSERT INTO products (owner,id,data) VALUES (?,?,?) ON CONFLICT(owner,id) DO UPDATE SET data=excluded.data WHERE json_extract(products.data,'$.removedAt') IS NULL`,
        )
        .bind(companyId, p.id, JSON.stringify(p))
        .run();
      if (!saved.meta.changes)
        return Response.json(
          { error: 'This product was removed. Restore it before editing.' },
          { status: 409 },
        );
      return Response.json({ ok: true });
    }
    if (b.action === 'removeProduct') {
      const productId = z.string().min(1).max(100).parse(b.id);
      const result = await removeProduct(db, { companyId: companyId!, productId, actor: u.userId });
      if (result.status === 'not_found')
        return Response.json({ error: 'Product not found.' }, { status: 404 });
      if (result.status === 'in_use')
        return Response.json(
          {
            error: `Still used in ${result.usedBy.join(', ')}. Take it out of ${result.usedBy.length === 1 ? 'that recipe' : 'those recipes'} first.`,
            usedBy: result.usedBy,
          },
          { status: 409 },
        );
      return Response.json({ removedProductId: productId });
    }
    if (b.action === 'restoreProduct') {
      const productId = z.string().min(1).max(100).parse(b.id);
      if ((await restoreProduct(db, { companyId: companyId!, productId })) === 'not_found')
        return Response.json({ error: 'Product not found.' }, { status: 404 });
      return Response.json({ restoredProductId: productId });
    }
    if (b.action === 'removeSamples') {
      return Response.json(
        await removeSampleProducts(db, { companyId: companyId!, actor: u.userId }),
      );
    }
    const data = z
      .object({
        action: z.literal('prepare'),
        id: z.string().uuid(),
        items: z
          .array(z.object({ id: z.string(), quantity: z.number().int().min(1).max(999) }))
          .min(1)
          .max(100),
      })
      .parse(b);
    const tombstone = await db
      .prepare('SELECT order_id FROM removed_orders WHERE company_id=? AND order_id=?')
      .bind(companyId, data.id)
      .first();
    if (tombstone)
      return Response.json(
        { error: 'This prepared order was removed. Start a new order.' },
        { status: 409 },
      );
    const existing = await db
      .prepare('SELECT data FROM orders WHERE owner=? AND id=?')
      .bind(companyId, data.id)
      .first<{ data: string }>();
    if (existing) return Response.json({ order: JSON.parse(existing.data) });
    if (new Set(data.items.map((i) => i.id)).size !== data.items.length)
      return Response.json({ error: 'Duplicate products.' }, { status: 400 });
    const rows = await db
      .prepare('SELECT data FROM products WHERE owner=?')
      .bind(companyId)
      .all<{ data: string }>();
    const catalog = rows.results.map((r) => JSON.parse(r.data) as Product);
    if (data.items.some((i) => catalog.find((p) => p.id === i.id)?.removedAt))
      return Response.json(
        { error: 'A product in this order was removed. Take it out of the order first.' },
        { status: 400 },
      );
    if (
      data.items.some((i) => {
        const p = catalog.find((p) => p.id === i.id);
        return p && (p.priceKnown === false || !p.supplier || !p.sku);
      })
    )
      return Response.json(
        { error: 'Add a supplier, SKU and price to these products (Inventory → Stock, then the product) before preparing them.' },
        { status: 400 },
      );
    const items = data.items.map((i) => {
      const p = catalog.find((p) => p.id === i.id);
      if (!p) throw new Error('Product missing');
      return { ...p, quantity: i.quantity };
    });
    const order = {
      id: data.id,
      created: new Date().toISOString(),
      status: 'Prepared — not sent',
      items,
      total: items.reduce((a, i) => a + i.price * i.quantity, 0),
    };
    await db
      .prepare(
        'INSERT OR IGNORE INTO orders (owner,id,data,created) SELECT ?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM removed_orders WHERE company_id=? AND order_id=?)',
      )
      .bind(companyId, order.id, JSON.stringify(order), order.created, companyId, order.id)
      .run();
    const saved = await db
      .prepare('SELECT data FROM orders WHERE owner=? AND id=?')
      .bind(companyId, data.id)
      .first<{ data: string }>();
    if (!saved)
      return Response.json(
        { error: 'This order was removed. Start a new order.' },
        { status: 409 },
      );
    return Response.json({ order: JSON.parse(saved.data) });
  } catch (e) {
    console.error(e);
    return Response.json(
      {
        error:
          e instanceof z.ZodError
            ? 'Check the required fields and quantities.'
            : 'Could not save. Your input is still here; please retry.',
      },
      { status: e instanceof z.ZodError ? 400 : 503 },
    );
  }
}

export const GET = withCompanyRoute('workspace', handleGET);
export const POST = withCompanyRoute('workspace', handlePOST);
