import { jsonResponse } from "@/lib/catalog/http";
import { listPublicCategories } from "@/lib/catalog/repository";

export async function GET() {
  const categories = await listPublicCategories();
  return jsonResponse({ categories });
}
