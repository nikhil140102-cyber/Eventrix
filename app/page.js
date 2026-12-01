import { redirect } from 'next/navigation';
import Shell from '@/components/Shell.js';
import { getCurrentUser, homePathFor } from '@/lib/auth.js';

export const dynamic = 'force-dynamic';

// The first page is the login page. Signed-in people go straight to their own home.
// Public event pages (/e/<slug>) stay open so registration links keep working.
export default async function Home() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  if (user.must_change_password) redirect('/change-password');
  const path = await homePathFor(user.id);
  if (path !== '/') redirect(path);
  return (
    <Shell>
      <div className="card narrow">
        <h1>No access yet</h1>
        <p className="muted">You are signed in, but your account has no events or tools assigned. Ask an organiser to add you.</p>
      </div>
    </Shell>
  );
}
