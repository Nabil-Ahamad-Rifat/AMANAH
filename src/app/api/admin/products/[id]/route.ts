import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { authorizeStaffRequest } from "@/lib/auth/route-guard";
import { AdminAuditEvent } from "@/lib/auth/staff";
import {
  archiveProduct,
  productUpdateSchema,
  updateProduct,
} from "@/lib/catalog/product";

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  const authorization = await authorizeStaffRequest(request, "product.update");
  if (authorization.response || !authorization.staff) {
    return authorization.response;
  }
  const { id } = await context.params;
  if (!mongoose.isValidObjectId(id)) {
    return NextResponse.json({ error: "Product not found." }, { status: 404 });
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
  const parsed = productUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Product changes are invalid.", issues: parsed.error.issues },
      { status: 400 },
    );
  }
  try {
    const product = await updateProduct(id, parsed.data);
    if (!product) {
      return NextResponse.json({ error: "Product not found." }, { status: 404 });
    }
    await AdminAuditEvent.create({
      actorUserId: authorization.staff.user.id,
      actorRole: authorization.staff.role,
      action: "product.update",
      resourceType: "product",
      resourceId: product.id,
      reason: `Updated: ${Object.keys(parsed.data).sort().join(", ")}`,
      requestId: request.headers.get("x-request-id") ?? undefined,
    });
    return NextResponse.json({ product });
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === "Sale price cannot exceed regular price."
    ) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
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
    console.error("Could not update product.", error);
    return NextResponse.json(
      { error: "Could not update product." },
      { status: 503 },
    );
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  const authorization = await authorizeStaffRequest(request, "product.archive");
  if (authorization.response || !authorization.staff) {
    return authorization.response;
  }
  const { id } = await context.params;
  if (!mongoose.isValidObjectId(id)) {
    return NextResponse.json({ error: "Product not found." }, { status: 404 });
  }

  try {
    const product = await archiveProduct(id);
    if (!product) {
      return NextResponse.json({ error: "Product not found." }, { status: 404 });
    }
    await AdminAuditEvent.create({
      actorUserId: authorization.staff.user.id,
      actorRole: authorization.staff.role,
      action: "product.archive",
      resourceType: "product",
      resourceId: product.id,
      requestId: request.headers.get("x-request-id") ?? undefined,
    });
    return NextResponse.json({ product });
  } catch (error) {
    console.error("Could not archive product.", error);
    return NextResponse.json(
      { error: "Could not archive product." },
      { status: 503 },
    );
  }
}
