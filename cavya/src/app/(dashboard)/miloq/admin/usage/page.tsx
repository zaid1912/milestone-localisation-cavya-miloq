import { createClient } from '@/utils/supabase/server';
import { redirect } from 'next/navigation';
import MiloqEmbedWrapper from '@/components/miloq/MiloqEmbedWrapper';

export default async function MiloqUsagePage() {
  // Server component: Extract Supabase session
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getSession();

  // Redirect to login if no session
  if (error || !data.session) {
    redirect('/login');
  }

  const accessToken = data.session.access_token;
  const user = data.session.user;

  // Pass token and user info to client component with /admin/usage path
  return (
    <MiloqEmbedWrapper
      accessToken={accessToken}
      userId={user.id}
      userEmail={user.email || ''}
      path="/admin/usage"
    />
  );
}
