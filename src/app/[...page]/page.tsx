import { notFound } from 'next/navigation';
import { workspacePlace } from '@/lib/workspace-address';
import WorkspacePage from '../page';
export const dynamic = 'force-dynamic';

/** The workspace's own addresses, such as /inventory/recipes. Anything else is not found. */
export default async function Page({ params }: { params: Promise<{ page: string[] }> }) {
  const { page } = await params;
  if (!workspacePlace('/' + page.join('/'))) notFound();
  return <WorkspacePage />;
}
