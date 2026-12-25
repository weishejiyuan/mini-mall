import { guardAdminPage } from '@/lib/auth/guards';
import { ForbiddenCard } from '@/components/forbidden-card';
import { listCategories } from '@/lib/dal/products';
import { ProductForm } from '@/components/admin/product-form';

export default async function NewAdminProductPage() {
  const access = await guardAdminPage('/admin/products/new');
  if (!access.ok) {
    return <ForbiddenCard />;
  }

  const categories = await listCategories();
  return (
    <ProductForm
      mode="new"
      categories={categories.map((c) => ({ id: c.id, name: c.name }))}
    />
  );
}
