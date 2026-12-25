import { guardAdminPage } from '@/lib/auth/guards';
import { ForbiddenCard } from '@/components/forbidden-card';

export default async function AdminCatchAllPage({
  params,
}: {
  params: Promise<{ slug: string[] }>;
}) {
  const { slug } = await params;
  const access = await guardAdminPage('/admin/' + slug.join('/'));
  if (!access.ok) {
    return <ForbiddenCard />;
  }
  return (
    <main className="page-main">
      <h1>后台管理（骨架占位，05 票完善）</h1>
    </main>
  );
}
