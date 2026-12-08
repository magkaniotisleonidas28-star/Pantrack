import { env } from 'cloudflare:workers';
import { z } from 'zod';
import { database } from '@/db/raw';
import { appOrigin, confirmAccountPassword, type AuthUser } from '@/lib/auth';
import { withCompanyRoute } from '@/lib/authorization';
import { getChatGPTUser } from '@/lib/chatgpt-auth';
import { companyAccess } from '@/lib/company-access';
import {
  readSummaryCafe,
  saveSummaryConsent,
  summaryStatus,
} from '@/lib/d1-stock-summary-settings';
import { exactInventoryPreviewEnabled } from '@/lib/exact-inventory-gate';
import { validTimeZone } from '@/lib/po-cart-spending-limits-contract';
import type { StockSummaryEnv } from '@/lib/stock-summary-mail';

const companyId = z.string().min(1).max(200);
const version = z
  .number()
  .int()
  .min(0)
  .max(Number.MAX_SAFE_INTEGER - 1);
const change = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('set_consent'),
    companyId,
    expectedVersion: version,
    enabled: z.boolean(),
    expectedEmail: z.string().max(254).optional(),
    expectedZoneVersion: version.optional(),
  }),
  z.object({
    action: z.literal('set_time_zone'),
    companyId,
    expectedVersion: version,
    timeZone: z.string().refine(validTimeZone),
    password: z.string().min(1).max(1024),
  }),
]);
const fail = (error: string, status: number) => Response.json({ error }, { status });

async function status(id: string, actor: AuthUser) {
  const db = database();
  const cafe = await readSummaryCafe(db, id);
  const view = cafe && (await summaryStatus(db, cafe, actor, env as StockSummaryEnv));
  return view ? Response.json(view) : fail('Owner access is required.', 403);
}

export const GET = withCompanyRoute('stock-summary', async (req) => {
  if (!exactInventoryPreviewEnabled()) return fail('Stock summaries need exact stock.', 404);
  const user = await getChatGPTUser();
  return user
    ? status(companyId.parse(new URL(req.url).searchParams.get('companyId')), user)
    : fail('Please sign in.', 401);
});

export const POST = withCompanyRoute('stock-summary', async (req) => {
  if (!exactInventoryPreviewEnabled()) return fail('Stock summaries need exact stock.', 404);
  if (new URL(req.url).origin !== appOrigin()) return fail('Invalid application origin.', 403);
  const parsed = change.safeParse(await req.json());
  if (!parsed.success) return fail('Check the stock summary settings and try again.', 400);
  const input = parsed.data;
  const user = await getChatGPTUser();
  if (!user || (await companyAccess(user, input.companyId))?.role !== 'owner')
    return fail('Owner access is required.', 403);
  const db = database();
  const cafe = await readSummaryCafe(db, input.companyId);
  const current = cafe && (await summaryStatus(db, cafe, user, env as StockSummaryEnv));
  if (!cafe || !current) return fail('Owner access is required.', 403);
  const conflict = () => fail('Settings changed. Reload and try again.', 409);

  if (input.action === 'set_consent') {
    if (input.expectedVersion !== current.version) return conflict();
    if (
      input.enabled &&
      (!current.ownerEmail || current.ownerEmail !== user.email || !current.timeZone)
    )
      return fail('A single verified owner inbox and a café time zone are required.', 409);
    if (
      input.enabled &&
      (input.expectedEmail !== current.ownerEmail ||
        input.expectedZoneVersion !== current.timeZone?.version)
    )
      return conflict();
    if (!(await saveSummaryConsent(db, input, cafe, user, Date.now()))) return conflict();
  } else {
    if (input.expectedVersion !== (cafe.zone_version ?? 0)) return conflict();
    if (input.timeZone === cafe.time_zone) return fail('That time zone is already set.', 400);
    if (!current.ownerEmail || current.ownerEmail !== user.email)
      return fail('A single verified owner inbox is required.', 409);
    if (!(await confirmAccountPassword(user, input.password)))
      return fail('The café account password could not be confirmed.', 403);
    const fresh = await getChatGPTUser();
    if (
      !fresh ||
      fresh.userId !== user.userId ||
      fresh.deviceId !== user.deviceId ||
      (await companyAccess(fresh, input.companyId))?.role !== 'owner'
    )
      return fail('Owner access is required.', 403);
    const operation = crypto.randomUUID();
    const result = await db
      .prepare(
        `
      INSERT INTO company_time_zones(company_id,version,time_zone,actor,created_at,operation_id,fingerprint)
      SELECT c.id,?,?,?,?,?,? FROM companies c
      JOIN memberships m ON m.company_id=c.id AND m.role='owner'
      JOIN auth_users u ON u.id=m.user_id AND u.verified_at>0 AND u.recovery_id IS NULL
      WHERE c.id=? AND u.id=? AND u.email=? AND u.session_epoch=?
        AND (SELECT COUNT(*) FROM memberships WHERE company_id=c.id AND role='owner')=1
        AND COALESCE((SELECT MAX(version) FROM company_time_zones WHERE company_id=c.id),0)=?
      RETURNING version
    `,
      )
      .bind(
        input.expectedVersion + 1,
        input.timeZone,
        user.userId,
        new Date(Date.now()).toISOString(),
        operation,
        JSON.stringify({ actor: user.userId, timeZone: input.timeZone }),
        input.companyId,
        user.userId,
        user.email,
        fresh.sessionEpoch ?? -1,
        input.expectedVersion,
      )
      .first();
    if (!result) return conflict();
  }
  return status(input.companyId, user);
});
