import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

// The checklist is part of the Plan now. Old links and bookmarks land there.
export default async function ChecklistMoved({ params }) {
  const { slug } = await params;
  redirect(`/admin/events/${slug}/plan`);
}
