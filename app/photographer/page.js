import { redirect } from 'next/navigation';
import Dash from '@/components/Dash.js';
import { PageHead } from '@/components/ui.js';
import { requireUser } from '@/lib/auth.js';
import { userPermissions } from '@/lib/permissions.js';

export const dynamic = 'force-dynamic';

export default async function PhotographerPage() {
  const user = await requireUser();
  if (!(await userPermissions(user.id)).has('photo.upload')) redirect('/forbidden');
  return (
    <Dash active="photographer">
      <PageHead title="Photo wall" sub="Photo upload and the social wall come in the next phase. Your account and role are ready." />
      <div className="dropzone"><b>Drop photos here</b><p className="muted" style={{ margin: '6px 0 0' }}>Uploads will be switched on in the next phase.</p></div>
    </Dash>
  );
}
