import { withCompanyRoute } from '@/lib/authorization';
import { getChatGPTUser } from '@/lib/chatgpt-auth';
import { database } from '@/db/raw';
import { companyAccess } from '@/lib/company-access';
import { cafeLevel, cappedRole, sessionLevel } from '@/lib/session-level';
import { recentlyVerified } from '@/lib/auth';
import { IDLE_LOCK_MS } from '@/lib/cafe-pins';
import { pinResetUntil } from '@/lib/cafe-pin-reset';
import { samples } from '@/lib/pantry';
import { cafeAccountsEnabled } from '@/lib/cafe-accounts';
import { z } from 'zod';
async function handleGET() {
  const user = await getChatGPTUser();
  if (!user) return Response.json({ error: 'Please sign in.' }, { status: 401 });
  try {
    const db = database();
    const rows = await db
      .prepare(
        `SELECT c.id,c.name,m.role,EXISTS(SELECT 1 FROM cafe_pins p WHERE p.company_id=c.id AND p.level='owner') AS pins FROM companies c JOIN memberships m ON m.company_id=c.id WHERE m.user_id=? ORDER BY c.created,c.id`,
      )
      .bind(user.userId)
      .all<{ id: string; name: string; role: string; pins: number }>();
    // The role shown is what this session may do, so screens match the server.
    const companies = rows.results.flatMap(({ pins, ...row }) => {
      // A café device sees only the café it is signed in to.
      if (user.deviceCompanyId && row.id !== user.deviceCompanyId) return [];
      const role = cappedRole(row.role, cafeLevel(user, !!pins));
      // PINs and devices are set up with the café's owner account and its password.
      const canSetUp = !user.deviceId && row.role === 'owner';
      return role ? [{ ...row, role, pins: !!pins, canSetUp }] : [];
    });
    // What the screens need to show this sign-in: a café device and its level, or a password
    // sign-in and whether its password was entered recently enough to set things up.
    const session = user.deviceId
      ? {
          device: {
            name: user.displayName,
            kind: user.deviceKind,
            level: user.level,
            lockAt: user.deviceLockAt ?? null,
            idleMs: IDLE_LOCK_MS[user.deviceKind ?? 'tablet'],
          },
          freshPassword: false,
        }
      : {
          device: null,
          freshPassword: recentlyVerified(user),
          // Set when this sign-in came from an Owner PIN reset email and may still use it.
          pinResetUntil: await pinResetUntil(user.sessionHash),
        };
    // Café accounts on: a café without PINs sets them up at its owner's sign-in (step S6).
    return Response.json(
      { companies, session, cafeAccounts: cafeAccountsEnabled() },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (e) {
    console.error(e);
    return Response.json({ error: 'Could not load companies. Please retry.' }, { status: 503 });
  }
}

async function handlePOST(req: Request) {
  const user = await getChatGPTUser();
  if (!user) return Response.json({ error: 'Please sign in.' }, { status: 401 });
  if (!req.headers.get('content-type')?.startsWith('application/json'))
    return Response.json({ error: 'JSON required' }, { status: 415 });
  if (req.headers.get('sec-fetch-site') === 'cross-site')
    return Response.json({ error: 'Invalid request origin' }, { status: 403 });
  try {
    const b = z
      .discriminatedUnion('action', [
        z.object({
          action: z.literal('create'),
          id: z.string().uuid(),
          name: z.string().trim().min(1).max(100),
        }),
        z.object({
          action: z.literal('rename'),
          id: z.string().min(1).max(200),
          name: z.string().trim().min(1).max(100),
        }),
      ])
      .parse(await req.json());
    const db = database();
    // Creating or renaming a café changes the account: Owner level only (decision 0013).
    if (sessionLevel(user) !== 'owner')
      return Response.json(
        { error: 'Only the owner can create or rename a café.' },
        { status: 403 },
      );
    if (b.action === 'rename') {
      const membership = await companyAccess(user, b.id);
      if (membership?.role !== 'owner')
        return Response.json(
          { error: 'Only the company owner can rename this workspace.' },
          { status: 403 },
        );
      await db.prepare('UPDATE companies SET name=? WHERE id=?').bind(b.name, b.id).run();
    } else {
      const existing = await db.prepare('SELECT id FROM companies WHERE id=?').bind(b.id).first();
      if (existing) {
        if (!(await companyAccess(user, b.id)))
          return Response.json({ error: 'Company identifier unavailable.' }, { status: 409 });
      } else
        await db.batch([
          db
            .prepare('INSERT INTO companies(id,name,created) VALUES (?,?,?)')
            .bind(b.id, b.name, new Date().toISOString()),
          db
            .prepare('INSERT INTO memberships(user_id,company_id,role) VALUES (?,?,?)')
            .bind(user.userId, b.id, 'owner'),
          ...samples.map((p) =>
            db
              .prepare('INSERT INTO products(owner,id,data) VALUES (?,?,?)')
              .bind(b.id, p.id, JSON.stringify(p)),
          ),
        ]);
    }
    const company = await db
      .prepare(
        `SELECT c.id,c.name,m.role,EXISTS(SELECT 1 FROM cafe_pins p WHERE p.company_id=c.id AND p.level='owner') AS pins FROM companies c JOIN memberships m ON m.company_id=c.id WHERE c.id=? AND m.user_id=?`,
      )
      .bind(b.id, user.userId)
      .first<{ id: string; name: string; role: string; pins: number }>();
    if (!company) return Response.json({ company: null });
    const { pins, ...shown } = company;
    // The same details as the café list, so a new café goes straight to its PIN setup.
    return Response.json({
      company: {
        ...shown,
        role: cappedRole(shown.role, cafeLevel(user, !!pins)),
        pins: !!pins,
        canSetUp: !user.deviceId && shown.role === 'owner',
      },
    });
  } catch (e) {
    console.error(e);
    return Response.json(
      {
        error:
          e instanceof z.ZodError
            ? 'Enter a company name (up to 100 characters).'
            : 'Could not save the company. Please retry.',
      },
      { status: e instanceof z.ZodError ? 400 : 503 },
    );
  }
}

export const GET = withCompanyRoute('companies', handleGET);
export const POST = withCompanyRoute('companies', handlePOST);
