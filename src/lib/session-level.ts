// Café account levels (decision 0013). A session has a level, and the level caps
// the role the account holds in a café: a Staff session acts as an employee even on
// the café's owner account. Every server check of a role goes through `cappedRole`.

export type Level = 'staff' | 'manager' | 'owner';
export type Role = 'owner' | 'manager' | 'employee';

export const LEVELS: readonly Level[] = ['staff', 'manager', 'owner'];
export const ROLES: readonly Role[] = ['employee', 'manager', 'owner'];

const RANK: Record<Role, number> = { employee: 0, manager: 1, owner: 2 };
const LEVEL_ROLE: Record<Level, Role> = { staff: 'employee', manager: 'manager', owner: 'owner' };

export const isRole = (value: unknown): value is Role =>
  typeof value === 'string' && (ROLES as readonly string[]).includes(value);

/**
 * The session's level. Until PINs arrive (step S2) every session is signed in with the
 * account's password and is Owner level, so today's accounts work as before. A user
 * object without a level comes from code that predates levels and gets the same.
 */
export function sessionLevel(user: { level?: Level } | null | undefined): Level {
  const level = user?.level;
  return level && (LEVELS as readonly string[]).includes(level) ? level : 'owner';
}

/** The lower of the membership role and the session level, or null for no access. */
export function cappedRole(memberRole: unknown, level: Level): Role | null {
  if (!isRole(memberRole)) return null;
  const cap = LEVEL_ROLE[level];
  return RANK[memberRole] <= RANK[cap] ? memberRole : cap;
}

/** True when the session may act as the café owner (owner membership at Owner level). */
export const actsAsOwner = (memberRole: unknown, level: Level) =>
  cappedRole(memberRole, level) === 'owner';
