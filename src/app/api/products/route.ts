import { NextResponse } from "next/server";
import { listProducts } from "@/lib/catalog/product";

export async function GET() {
  try {
    const products = await listProducts({ includeUnpublished: false });
    return NextResponse.json({ products });
  } catch (error) {
    console.error("Could not load storefront products.", error);
    return NextResponse.json(
      { error: "Could not load products." },
      { status: 503 },
    );
  }
}
