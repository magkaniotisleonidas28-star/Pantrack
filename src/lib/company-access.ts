import { database } from '@/db/raw';
import { cappedRole, isRole, sessionLevel, type Level, type Role } from '@/lib/session-level';

export type CompanyAccess = {
  /** What this session may do: the membership role capped by the session level. */
  role: Role;
  /** The role the account holds in the café, before the level caps it. */
  memberRole: Role;
};

/**
 * The one place the server answers "what may this session do in this café?".
 * It takes the session (not just its user id) so the level is never left out.
 */
export async function companyAccess(
  session: { userId: string; level?: Level; deviceCompanyId?: string },
  companyId: unknown,
): Promise<CompanyAccess | null> {
  if (typeof companyId !== 'string' || !companyId || companyId.length > 200) return null;
  // A café device is signed in to one café only.
  if (session.deviceCompanyId && session.deviceCompanyId !== companyId) return null;
  const membership = await database()
    .prepare('SELECT role FROM memberships WHERE user_id=? AND company_id=?')
    .bind(session.userId, companyId)
    .first<{ role: string }>();
  if (!membership || !isRole(membership.role)) return null;
  const role = cappedRole(membership.role, sessionLevel(session));
  return role ? { role, memberRole: membership.role } : null;
}
