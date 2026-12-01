import AuthShell from '@/components/AuthShell.js';
import { Alert } from '@/components/ui.js';
import { changePassword } from '@/app/actions/auth.js';
import { requireUser } from '@/lib/auth.js';

export const dynamic = 'force-dynamic';

export default async function ChangePasswordPage({ searchParams }) {
  const sp = await searchParams;
  const user = await requireUser({ allowPasswordChange: true });
  return (
    <AuthShell title="Choose a new password" stage={1}>
      <form action={changePassword}>
        {user.must_change_password ? <p className="muted small">You signed in with a temporary password. Please set your own before continuing.</p> : null}
        <Alert error={sp.error} />
        <label htmlFor="current">Current password</label><input id="current" name="current" type="password" required autoComplete="current-password" />
        <label htmlFor="next">New password (8+ characters)</label><input id="next" name="next" type="password" required minLength={8} autoComplete="new-password" />
        <label htmlFor="confirm">Confirm new password</label><input id="confirm" name="confirm" type="password" required minLength={8} autoComplete="new-password" />
        <button>Save password</button>
      </form>
    </AuthShell>
  );
}
