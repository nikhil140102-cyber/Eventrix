import Dash from '@/components/Dash.js';
import { Alert, PageHead } from '@/components/ui.js';
import { createRole, deleteRole, saveRolePermissions } from '@/app/actions/admin.js';
import { guard } from '@/lib/guard.js';
import { db } from '@/lib/db.js';
import { PERMISSIONS, SYSTEM_ROLES, LOCKED_ROLES, SUPER_ONLY } from '@/lib/catalog.js';

export const dynamic = 'force-dynamic';

export default async function RolesPage({ searchParams }) {
  const sp = await searchParams;
  await guard('role.manage');
  const roles = await db.rows(
    `select r.*, (select count(*)::int from memberships m where m.role_id = r.id) as people from roles r
      order by array_position(array['super_admin','owner','admin','staff','photographer','client','attendee'], r.key) nulls last, r.name`
  );
  const granted = new Set((await db.rows('select r.key, rp.permission from role_permissions rp join roles r on r.id = rp.role_id')).map((x) => `${x.key}|${x.permission}`));
  const groups = [...new Set(PERMISSIONS.map((p) => p.group))];

  return (
    <Dash active="roles">
      <PageHead title="Roles & access" sub="Tick what each role can do, then save. Super Admin and Owner are locked so you cannot lock yourself out. Platform settings are only ever the Super Admin's." />
      <Alert error={sp.error} notice={sp.notice} />

      <form action={saveRolePermissions} className="card tight">
        <div className="toolbar"><span className="muted small">Roles that apply to one event are given to a person for a single event (for example Staff for the Demo Summit only).</span><button className="small" style={{ marginLeft: 'auto', marginTop: 0 }}>Save changes</button></div>
        <div style={{ overflowX: 'auto' }}>
          <table className="matrix tbl-pad">
            <thead>
              <tr><th style={{ minWidth: 300 }}>Permission</th>{roles.map((r) => (
                <th key={r.id}>{r.name}<div style={{ textTransform: 'none', letterSpacing: 0, fontWeight: 500, color: '#9aa0bb' }}>{r.scope === 'event' ? 'One event' : 'Organisation'} · {r.people} {r.people === 1 ? 'person' : 'people'}</div></th>
              ))}</tr>
            </thead>
            <tbody>
              {groups.map((g) => (
                <GroupRows key={g} group={g} roles={roles} granted={granted} />
              ))}
            </tbody>
          </table>
        </div>
        <div className="toolbar" style={{ borderTop: '1px solid var(--line)', borderBottom: 0 }}><button className="small" style={{ marginTop: 0 }}>Save changes</button></div>
      </form>

      <div className="grid even">
        <form action={createRole} className="card flat">
          <h2>Create a role</h2>
          <p className="sub">For example Volunteer or Sponsor manager. It starts with no permissions; tick them above and save.</p>
          <label htmlFor="r_name">Role name</label><input id="r_name" name="name" required />
          <label htmlFor="r_scope">Applies to</label>
          <select id="r_scope" name="scope" defaultValue="event"><option value="event">One event at a time</option><option value="organisation">The whole organisation</option></select>
          <label htmlFor="r_desc">Description</label><input id="r_desc" name="description" placeholder="What is this role for?" />
          <button>Create role</button>
        </form>
        <div className="card flat">
          <h2>Custom roles</h2>
          {roles.filter((r) => !SYSTEM_ROLES.includes(r.key)).length === 0 ? <p className="muted">No custom roles yet.</p> : null}
          {roles.filter((r) => !SYSTEM_ROLES.includes(r.key)).map((r) => (
            <div key={r.id} className="act-row"><div style={{ flex: 1 }}><b>{r.name}</b><div className="muted small">{r.description || '—'} · {r.people} assigned</div></div>
              <form action={deleteRole}><input type="hidden" name="key" value={r.key} /><button className="small danger" style={{ marginTop: 0 }} data-confirm="People who have this role lose its access. This cannot be undone." data-confirm-label="Delete role" data-confirm-title={`Delete the role "${r.name}"?`}>Delete</button></form></div>
          ))}
          <p className="muted small" style={{ marginTop: 12 }}>Built-in roles ({SYSTEM_ROLES.join(', ')}) cannot be deleted.</p>
        </div>
      </div>
    </Dash>
  );
}

function GroupRows({ group, roles, granted }) {
  return (
    <>
      <tr className="grp"><td colSpan={roles.length + 1}>{group}</td></tr>
      {PERMISSIONS.filter((p) => p.group === group).map((p) => (
        <tr key={p.key}>
          <td><b>{p.label}</b><div className="muted small">{p.key}</div></td>
          {roles.map((r) => {
            const locked = LOCKED_ROLES.includes(r.key) || SUPER_ONLY.includes(p.key);
            const on = (r.key === 'super_admin') || (r.key === 'owner' && !SUPER_ONLY.includes(p.key)) || granted.has(`${r.key}|${p.key}`);
            return (
              <td key={r.id}>
                <input type="checkbox" name={`p__${r.key}__${p.key}`} defaultChecked={on} disabled={locked} aria-label={`${r.name}: ${p.label}`} />
              </td>
            );
          })}
        </tr>
      ))}
    </>
  );
}
