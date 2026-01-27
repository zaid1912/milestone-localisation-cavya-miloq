import { createClient } from '@/utils/supabase/server';
import { redirect } from 'next/navigation';
import MiloqEmbedWrapper from '@/components/miloq/MiloqEmbedWrapper';

interface MiloqDynamicPageProps {
  params: Promise<{
    slug: string[];
  }>;
}

export default async function MiloqDynamicPage({ params }: MiloqDynamicPageProps) {
  // Server component: Extract Supabase session
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getSession();

  // Redirect to login if no session
  if (error || !data.session) {
    redirect('/login');
  }

  const accessToken = data.session.access_token;
  const user = data.session.user;

  // Await params to get the slug segments
  const resolvedParams = await params;
  const slugSegments = resolvedParams.slug;
  const fullPath = `/${slugSegments.join('/')}`;

  // Pass token, user info, and path to client component
  return (
    <MiloqEmbedWrapper
      accessToken={accessToken}
      userId={user.id}
      userEmail={user.email || ''}
      path={fullPath}
    />
  );
}
