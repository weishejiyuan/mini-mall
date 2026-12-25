import { notFound } from 'next/navigation';
import { guardAdminPage } from '@/lib/auth/guards';
import { ForbiddenCard } from '@/components/forbidden-card';

// 后台深层未知路径兜底守卫：6 个正式静态/动态页优先命中本路由之外的页面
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
  notFound();
}
