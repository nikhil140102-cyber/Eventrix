import { redirect } from 'next/navigation';
import { db } from './db.js';

// Does this user hold the permission? With no eventId, only organisation-wide roles count.
// With an eventId, organisation-wide roles and roles tied to that event both count.
export async function can(userId, permission, eventId = null) {
  const row = await db.one(
    `select 1 as ok
       from memberships m
       join role_permissions rp on rp.role_id = m.role_id
      where m.user_id = $1
        and rp.permission = $2
        and (m.event_id is null or ($3::uuid is not null and m.event_id = $3::uuid))
      limit 1`,
    [userId, permission, eventId]
  );
  return !!row;
}

// All permissions a user holds anywhere (used to decide which menu links to show).
export async function userPermissions(userId) {
  const rows = await db.rows(
    `select distinct rp.permission
       from memberships m join role_permissions rp on rp.role_id = m.role_id
      where m.user_id = $1`,
    [userId]
  );
  return new Set(rows.map((r) => r.permission));
}

// Events the user may use a permission for. Returns 'all' for organisation-wide roles.
export async function eventScope(userId, permission) {
  const rows = await db.rows(
    `select m.event_id
       from memberships m join role_permissions rp on rp.role_id = m.role_id
      where m.user_id = $1 and rp.permission = $2`,
    [userId, permission]
  );
  if (rows.some((r) => r.event_id === null)) return 'all';
  return rows.map((r) => r.event_id);
}

export async function requireCan(userId, permission, eventId = null) {
  if (!(await can(userId, permission, eventId))) redirect('/forbidden');
}

export async function getOrg() {
  return db.one('select id, name from organizations order by created_at limit 1');
}

// The person's roles, for the badge in the sidebar and the user screens.
export async function userRoles(userId) {
  return db.rows(
    `select m.id as membership_id, r.key, r.name, r.scope, m.event_id, e.title as event_title
       from memberships m join roles r on r.id = m.role_id left join events e on e.id = m.event_id
      where m.user_id = $1 order by r.name`,
    [userId]
  );
}
