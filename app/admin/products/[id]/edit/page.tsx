import { notFound } from 'next/navigation';
import { guardAdminPage } from '@/lib/auth/guards';
import { ForbiddenCard } from '@/components/forbidden-card';
import { getAdminProductById } from '@/lib/dal/admin';
import { listCategories } from '@/lib/dal/products';
import { ProductForm } from '@/components/admin/product-form';
import { parsePositiveIntParam } from '@/lib/api-response';

export default async function EditAdminProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: rawId } = await params;
  const access = await guardAdminPage(`/admin/products/${rawId}/edit`);
  if (!access.ok) {
    return <ForbiddenCard />;
  }

  const id = parsePositiveIntParam(rawId);
  if (!id) notFound();

  const [product, categories] = await Promise.all([
    getAdminProductById(access.user, id),
    listCategories(),
  ]);
  if (!product) notFound();

  return (
    <ProductForm
      mode="edit"
      productId={product.id}
      categories={categories.map((c) => ({ id: c.id, name: c.name }))}
      initialValues={{
        name: product.name,
        description: product.description,
        priceCents: product.priceCents,
        stock: product.stock,
        categoryId: product.categoryId,
        imageUrl: product.imageUrl,
        isActive: product.isActive,
      }}
    />
  );
}
