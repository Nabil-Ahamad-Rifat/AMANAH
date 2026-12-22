import { NextResponse } from "next/server";
import { authorizeStaffRequest } from "@/lib/auth/route-guard";
import { AdminAuditEvent } from "@/lib/auth/staff";
import {
  createProduct,
  listProducts,
  productCreateSchema,
} from "@/lib/catalog/product";

export async function GET(request: Request) {
  const authorization = await authorizeStaffRequest(request, "product.read");
  if (authorization.response || !authorization.staff) {
    return authorization.response;
  }
  const products = await listProducts({ includeUnpublished: true });
  return NextResponse.json({ products });
}

export async function POST(request: Request) {
  const authorization = await authorizeStaffRequest(request, "product.create");
  if (authorization.response || !authorization.staff) {
    return authorization.response;
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON." },
      { status: 400 },
    );
  }
  const parsed = productCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Product details are invalid.", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  try {
    const product = await createProduct(parsed.data);
    await AdminAuditEvent.create({
      actorUserId: authorization.staff.user.id,
      actorRole: authorization.staff.role,
      action: "product.create",
      resourceType: "product",
      resourceId: product.id,
      requestId: request.headers.get("x-request-id") ?? undefined,
    });
    return NextResponse.json({ product }, { status: 201 });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === 11000
    ) {
      return NextResponse.json(
        { error: "A product with that SKU or slug already exists." },
        { status: 409 },
      );
    }
    console.error("Could not create product.", error);
    return NextResponse.json(
      { error: "Could not save product." },
      { status: 503 },
    );
  }
}
