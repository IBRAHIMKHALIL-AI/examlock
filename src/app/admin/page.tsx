import { Suspense } from 'react';
import { isAdminAuthenticated } from '@/lib/adminAuth';
import AdminLoginClient from './AdminLoginClient';
import AdminStudioClient from './AdminStudioClient';

async function AdminGate() {
  const authed = await isAdminAuthenticated();
  return authed ? <AdminStudioClient /> : <AdminLoginClient />;
}

export default function AdminPage() {
  return (
    <Suspense
      fallback={
        <main className='min-h-screen bg-slate-950 text-slate-300 flex items-center justify-center p-6 text-sm'>
          Verifying admin session...
        </main>
      }
    >
      <AdminGate />
    </Suspense>
  );
}
