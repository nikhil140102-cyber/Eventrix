import Link from 'next/link';
import Logo from '@/components/Logo.js';

// Split-screen frame for log in, forgot password and change password.
export default function AuthShell({ title, sub, children, stage = 0 }) {
  const stages = ['Plan', 'Promote', 'Run', 'Wrap up'];
  return (
    <div className="auth">
      <aside className="auth-art">
        <Link href="/" className="brand"><Logo size={34} /></Link>
        <h2>Every event, one calm place.</h2>
        <p>Plan it, promote it, run it on the day and learn from it, without a spreadsheet in sight.</p>
        <ol className="stage-line" aria-hidden="true">
          {stages.map((s, i) => <li key={s} className={i <= stage ? 'on' : ''}>{s}</li>)}
        </ol>
      </aside>
      <main className="auth-form">
        <div className="auth-card">
          <h1>{title}</h1>
          {sub ? <p className="muted">{sub}</p> : null}
          {children}
        </div>
      </main>
    </div>
  );
}
