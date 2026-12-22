import { notFound, redirect } from "next/navigation";
import { ProductManager } from "@/components/admin/ProductManager";
import { getCurrentStaff } from "@/lib/auth/authorization";
import { hasStaffPermission } from "@/lib/auth/staff";
import { listProducts } from "@/lib/catalog/product";

export const metadata = {
  title: "Product management | AMANAH",
  robots: { index: false, follow: false },
};

export default async function ProductManagementPage() {
  const staff = await getCurrentStaff();
  if (!staff) redirect("/auth/sign-in?audience=staff&next=/dashboard/products");
  if (!hasStaffPermission(staff.role, "product.read")) notFound();

  const products = await listProducts({ includeUnpublished: true });
  return <ProductManager initialProducts={products} role={staff.role} />;
}
