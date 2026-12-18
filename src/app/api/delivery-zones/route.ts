import { jsonResponse } from "@/lib/catalog/http";
import { listDeliveryZones } from "@/lib/cart/repository";

export async function GET() {
  return jsonResponse({ items: await listDeliveryZones() });
}
