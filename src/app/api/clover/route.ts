import { UserFacingError, userFacingMessage } from '@/lib/user-facing-error';
import { withCompanyRoute } from '@/lib/authorization';
import { getChatGPTUser } from '@/lib/chatgpt-auth';
import { companyAccess } from '@/lib/company-access';
import { database } from '@/db/raw';
import { digest } from '@/lib/vendor-adapter';
import {
  callbackUrl,
  cloverAuthSummary,
  cloverConfig,
  cloverConnection,
  storedCloverAuth,
} from '@/lib/clover';
import { pilotTokenAvailable } from '@/lib/clover-pilot-token';
import { checkRecentPilotOrders, connectPilotToken } from '@/lib/clover-pilot-check';
import { cloverSyncEnabled } from '@/lib/clover-sync';
import { startPilotImport } from '@/lib/clover-pilot-import';
import { cloverPosAdapter } from '@/lib/clover-pos-adapter';
import { requireSupported } from '@/lib/pos-adapter';
import { D1CloverOptionLinks } from '@/lib/d1-clover-option-links';
import { D1CloverNotTracked, unlinkedClover } from '@/lib/d1-clover-not-tracked';
import { cloverAccessRemoval } from '@/lib/clover-access';
import { z } from 'zod';
async function handleGET(req: Request) {
  const u = await getChatGPTUser();
  if (!u) return Response.json({ error: 'Please sign in.' }, { status: 401 });
  try {
    const id = new URL(req.url).searchParams.get('companyId');
    if ((await companyAccess(u, id))?.role !== 'owner')
      return Response.json({ error: 'Company owner access required.' }, { status: 403 });
    const c = cloverConfig(),
      row = await cloverConnection(id!),
      db = database();
    const [sync, auth] = row
      ? await Promise.all([
          cloverPosAdapter.health(id!).then(requireSupported),
          cloverAuthSummary(row),
        ])
      : [null, null];
    const [items, modifiers, recipes, recipeModifiers, optionSets, optionLinks] = row
      ? await Promise.all([
          db
            .prepare(
              'SELECT item_id,recipe_id FROM clover_item_mappings WHERE company_id=? AND environment=? AND merchant_id=?',
            )
            .bind(id, row.environment, row.merchant_id)
            .all(),
          db
            .prepare(
              'SELECT item_id,modifier_id,inventory_modifier_id FROM clover_modifier_mappings WHERE company_id=? AND environment=? AND merchant_id=?',
            )
            .bind(id, row.environment, row.merchant_id)
            .all(),
          db
            .prepare(
              "SELECT recipe_id,name FROM recipe_versions WHERE company_id=? AND status='active' ORDER BY name",
            )
            .bind(id)
            .all(),
          db
            .prepare(
              "SELECT v.recipe_id,v.modifier_id,l.name FROM recipe_modifier_versions v JOIN recipe_modifier_lineages l ON l.company_id=v.company_id AND l.recipe_id=v.recipe_id AND l.id=v.modifier_id WHERE v.company_id=? AND v.status='active' ORDER BY l.name",
            )
            .bind(id)
            .all(),
          db
            .prepare(
              'SELECT id,name,choices_json FROM recipe_option_sets WHERE company_id=? AND archived_at IS NULL ORDER BY name,id',
            )
            .bind(id)
            .all<{ id: string; name: string; choices_json: string }>(),
          new D1CloverOptionLinks(db).list({
            companyId: id!,
            environment: row.environment,
            merchantId: row.merchant_id,
          }),
        ])
      : [{ results: [] }, { results: [] }, { results: [] }, { results: [] }, { results: [] }, []];
    // A summary that can't be worked out is left out; the connection still loads.
    const unlinked = row ? await unlinkedClover(db, id!, row).catch(() => null) : null;
    return Response.json(
      {
        ready: c.ready,
        environment: c.environment,
        connected: !!row,
        merchantId: row?.merchant_id,
        lastChecked: row?.last_checked,
        ...(auth || { authKind: null }),
        // True only for the café the pilot token is set up for (decision 0014).
        pilotTokenAvailable: pilotTokenAvailable(id!),
        syncEnabled: cloverSyncEnabled(),
        sync,
        itemMappings: items.results,
        modifierMappings: modifiers.results,
        recipes: recipes.results,
        recipeModifiers: recipeModifiers.results,
        optionSets: optionSets.results.map((set) => ({
          id: set.id,
          name: set.name,
          choices: (JSON.parse(set.choices_json) as Array<{ id: string; name: string }>).map(
            (choice) => ({ id: choice.id, name: choice.name }),
          ),
        })),
        optionLinks,
        unlinked,
        accessRemoved: await cloverAccessRemoval(db, id!),
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch {
    return Response.json({ error: 'Could not load Clover connection.' }, { status: 503 });
  }
}

async function handlePOST(req: Request) {
  const u = await getChatGPTUser();
  if (!u) return Response.json({ error: 'Please sign in.' }, { status: 401 });
  if (
    req.headers.get('sec-fetch-site') === 'cross-site' ||
    !req.headers.get('content-type')?.startsWith('application/json')
  )
    return Response.json({ error: 'Invalid request.' }, { status: 403 });
  try {
    const b = z
      .object({
        companyId: z.string().min(1),
        action: z.enum([
          'connect',
          'disconnect',
          'menu',
          'modifiers',
          'mapItem',
          'mapModifier',
          'linkOption',
          'unlinkOption',
          'sync',
          'connectPilotToken',
          'checkRecentOrders',
          'startImport',
        ]),
        offset: z.number().int().min(0).max(100000).default(0),
        itemId: z.string().min(1).max(200).optional(),
        modifierId: z.string().min(1).max(200).optional(),
        recipeId: z.string().min(1).max(200).optional(),
        inventoryModifierId: z.string().min(1).max(200).optional(),
        setId: z.string().min(1).max(200).optional(),
        choiceId: z.string().min(1).max(200).optional(),
        modifierName: z.string().min(1).max(200).optional(),
      })
      .parse(await req.json());
    if ((await companyAccess(u, b.companyId))?.role !== 'owner')
      return Response.json({ error: 'Company owner access required.' }, { status: 403 });
    const c = cloverConfig(),
      db = database();
    if (b.action === 'disconnect') {
      const row = await cloverConnection(b.companyId);
      if (row && row.lease_until > Date.now())
        throw new UserFacingError('Wait for the current Clover request to finish.');
      await db.batch([
        db.prepare('DELETE FROM clover_connections WHERE company_id=?').bind(b.companyId),
        db.prepare('DELETE FROM clover_oauth_states WHERE company_id=?').bind(b.companyId),
        // The owner chose to disconnect, so an earlier removal notice no longer applies.
        db.prepare('DELETE FROM clover_access_removals WHERE company_id=?').bind(b.companyId),
      ]);
      return Response.json({
        message: 'Clover disconnected from Pantrack. You can also revoke app access in Clover.',
      });
    }
    // The pilot café's own read-only token needs no Clover app (decision 0014).
    if (b.action === 'connectPilotToken')
      return Response.json(await connectPilotToken(db, b.companyId, u.userId), {
        headers: { 'Cache-Control': 'no-store' },
      });
    // The pilot café's owner chooses when sales import starts (decision 0018).
    if (b.action === 'startImport')
      return Response.json(await startPilotImport(db, b.companyId, u.userId), {
        headers: { 'Cache-Control': 'no-store' },
      });
    if (b.action === 'checkRecentOrders')
      return Response.json(await checkRecentPilotOrders(b.companyId), {
        headers: { 'Cache-Control': 'no-store' },
      });
    // Clover sign-in needs the Clover app's keys. A café connected with its own
    // token doesn't, so its menu and recipe links work without them.
    const usesPilotToken = async () => {
      const row = await cloverConnection(b.companyId);
      return !!row && (await storedCloverAuth(row)).kind === 'pilot_token';
    };
    if (!c.ready && (b.action === 'connect' || !(await usesPilotToken())))
      throw new UserFacingError('Clover developer app setup is required before connecting.');
    if (b.action === 'connect') {
      const row = await cloverConnection(b.companyId);
      if (row && row.lease_until > Date.now())
        throw new UserFacingError('Wait for the current Clover request to finish.');
      const state = crypto.randomUUID() + crypto.randomUUID();
      await db.batch([
        db
          .prepare('DELETE FROM clover_oauth_states WHERE company_id=? OR expires<?')
          .bind(b.companyId, Date.now()),
        db
          .prepare(
            'INSERT INTO clover_oauth_states(state_hash,company_id,user_id,environment,expires) VALUES (?,?,?,?,?)',
          )
          .bind(await digest(state), b.companyId, u.userId, c.environment, Date.now() + 600000),
      ]);
      const url = new URL(c.auth + '/oauth/v2/authorize');
      url.search = new URLSearchParams({
        client_id: c.clientId,
        response_type: 'code',
        redirect_uri: callbackUrl(),
        state,
      }).toString();
      return Response.json(
        { url: url.href },
        {
          headers: {
            'Cache-Control': 'no-store',
            'Set-Cookie':
              'clover_oauth=' +
              state +
              '; HttpOnly; Secure; SameSite=Lax; Path=/api/clover; Max-Age=600',
          },
        },
      );
    }
    if (b.action === 'sync') {
      if (!(await cloverConnection(b.companyId)))
        throw new UserFacingError('Connect Clover first.');
      return Response.json(requireSupported(await cloverPosAdapter.sync(b.companyId)), {
        headers: { 'Cache-Control': 'no-store' },
      });
    }
    if (b.action === 'linkOption' || b.action === 'unlinkOption') {
      const connection = await cloverConnection(b.companyId);
      if (!connection) throw new UserFacingError('Connect Clover first.');
      if (!b.setId || !b.modifierId)
        throw new UserFacingError('Choose an option set and a Clover option.');
      const scope = {
        companyId: b.companyId,
        environment: connection.environment,
        merchantId: connection.merchant_id,
      };
      const links = new D1CloverOptionLinks(db);
      if (b.action === 'unlinkOption')
        await links.unlink({ ...scope, setId: b.setId, modifierId: b.modifierId });
      else {
        if (!b.choiceId || !b.modifierName)
          throw new UserFacingError('Choose a choice and a Clover option.');
        await links.link({
          ...scope,
          actor: u.email,
          setId: b.setId,
          choiceId: b.choiceId,
          modifierId: b.modifierId,
          modifierName: b.modifierName,
        });
      }
      return Response.json({ ok: true });
    }
    if (b.action === 'mapItem' || b.action === 'mapModifier') {
      const connection = await cloverConnection(b.companyId);
      if (!connection) throw new UserFacingError('Connect Clover first.');
      if (!b.itemId) throw new UserFacingError('Choose a Clover item.');
      if (b.action === 'mapItem') {
        if (
          !b.recipeId ||
          !(await db
            .prepare(
              "SELECT 1 FROM recipe_versions WHERE company_id=? AND recipe_id=? AND status='active'",
            )
            .bind(b.companyId, b.recipeId)
            .first())
        )
          throw new UserFacingError('Choose an active recipe.');
        await db.batch([
          db
            .prepare(
              'DELETE FROM clover_modifier_mappings WHERE company_id=? AND environment=? AND merchant_id=? AND item_id=? AND EXISTS(SELECT 1 FROM clover_item_mappings WHERE company_id=? AND environment=? AND merchant_id=? AND item_id=? AND recipe_id<>?)',
            )
            .bind(
              b.companyId,
              connection.environment,
              connection.merchant_id,
              b.itemId,
              b.companyId,
              connection.environment,
              connection.merchant_id,
              b.itemId,
              b.recipeId,
            ),
          db
            .prepare(
              'INSERT INTO clover_item_mappings(company_id,environment,merchant_id,item_id,recipe_id) VALUES (?,?,?,?,?) ON CONFLICT(company_id,environment,merchant_id,item_id) DO UPDATE SET recipe_id=excluded.recipe_id',
            )
            .bind(
              b.companyId,
              connection.environment,
              connection.merchant_id,
              b.itemId,
              b.recipeId,
            ),
        ]);
        // A linked item comes off stock, so a Not tracked mark on it no longer applies.
        await new D1CloverNotTracked(db).unmark(
          {
            companyId: b.companyId,
            environment: connection.environment,
            merchantId: connection.merchant_id,
          },
          { kind: 'item', externalId: b.itemId, actor: u.email },
        );
      } else {
        if (!b.modifierId || !b.inventoryModifierId)
          throw new UserFacingError('Choose a Clover modifier and recipe modifier.');
        const mapping = await db
          .prepare(
            'SELECT recipe_id FROM clover_item_mappings WHERE company_id=? AND environment=? AND merchant_id=? AND item_id=?',
          )
          .bind(b.companyId, connection.environment, connection.merchant_id, b.itemId)
          .first<{ recipe_id: string }>();
        if (
          !mapping ||
          !(await db
            .prepare(
              "SELECT 1 FROM recipe_modifier_versions WHERE company_id=? AND recipe_id=? AND modifier_id=? AND status='active'",
            )
            .bind(b.companyId, mapping.recipe_id, b.inventoryModifierId)
            .first())
        )
          throw new UserFacingError('Choose an active modifier for the mapped recipe.');
        await db
          .prepare(
            'INSERT INTO clover_modifier_mappings(company_id,environment,merchant_id,item_id,modifier_id,inventory_modifier_id) VALUES (?,?,?,?,?,?) ON CONFLICT(company_id,environment,merchant_id,item_id,modifier_id) DO UPDATE SET inventory_modifier_id=excluded.inventory_modifier_id',
          )
          .bind(
            b.companyId,
            connection.environment,
            connection.merchant_id,
            b.itemId,
            b.modifierId,
            b.inventoryModifierId,
          )
          .run();
      }
      return Response.json({ ok: true });
    }
    const result = requireSupported(
      await cloverPosAdapter.catalog(
        b.companyId,
        b.action === 'modifiers' ? 'modifiers' : 'items',
        b.offset,
      ),
    );
    // Menu prices are kept as last seen, for cost and profit per menu item (costs, C3).
    if (b.action === 'menu') {
      const connection = await cloverConnection(b.companyId);
      const priced = result.items.filter((item) => item.price);
      if (connection && connection.merchant_id === result.locationId && priced.length)
        await db.batch(
          priced.map((item) =>
            db
              .prepare(
                `INSERT INTO clover_item_prices(company_id,environment,merchant_id,item_id,price_cents,price_type,seen_at)
                VALUES (?,?,?,?,?,?,?) ON CONFLICT(company_id,environment,merchant_id,item_id)
                DO UPDATE SET price_cents=excluded.price_cents,price_type=excluded.price_type,seen_at=excluded.seen_at`,
              )
              .bind(
                b.companyId,
                connection.environment,
                connection.merchant_id,
                item.id,
                item.price!.cents,
                item.price!.type,
                new Date().toISOString(),
              ),
          ),
        );
    }
    return Response.json(
      { merchantId: result.locationId, items: result.items, nextOffset: result.nextOffset },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (e) {
    return Response.json(
      {
        error:
          e instanceof z.ZodError
            ? 'Unexpected Clover data or invalid request.'
            : userFacingMessage(e, 'Clover request failed.'),
      },
      { status: 400 },
    );
  }
}

export const GET = withCompanyRoute('clover', handleGET);
export const POST = withCompanyRoute('clover', handlePOST);
