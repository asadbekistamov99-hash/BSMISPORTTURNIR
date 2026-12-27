import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ADMIN_SESSION_COOKIE, getAdminActorFromToken } from '@/lib/session';
import AdminDashboard from './AdminDashboard';

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  const actor = await getAdminActorFromToken(token);
  if (!actor) {
    redirect('/admin/login');
  }
  return <AdminDashboard initialActor={actor} />;
}
