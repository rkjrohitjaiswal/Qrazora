import { redirect } from 'next/navigation';
import { getAppSession, type AppSession } from '@/lib/auth';

export async function requireAdminPage(): Promise<AppSession> {
  const session = await getAppSession();
  if (!session) {
    redirect('/admin/login');
  }
  if (session.role !== 'admin') {
    redirect('/dashboard');
  }
  return session;
}
