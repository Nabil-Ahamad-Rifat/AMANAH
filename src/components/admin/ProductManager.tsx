"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import type { ProductDto } from "@/lib/catalog/product";
import type { ProductDescription } from "@/lib/catalog/product-validation";
import { SignOutButton } from "@/components/auth/SignOutButton";
import type { StaffRole } from "@/lib/auth/staff";

type ProductFormState = {
  id?: string;
  name: string;
  sku: string;
  shortDescription: string;
  overview: string;
  features: string;
  specifications: string;
  packageContents: string;
  careInstructions: string;
  brand: string;
  category: string;
  price: string;
  salePrice: string;
  status: "draft" | "published";
  seoTitle: string;
  seoDescription: string;
};

const emptyForm: ProductFormState = {
  name: "",
  sku: "",
  shortDescription: "",
  overview: "",
  features: "",
  specifications: "",
  packageContents: "",
  careInstructions: "",
  brand: "",
  category: "",
  price: "",
  salePrice: "",
  status: "draft",
  seoTitle: "",
  seoDescription: "",
};

function formatPrice(priceMinor: number): string {
  return new Intl.NumberFormat("en-BD", {
    style: "currency",
    currency: "BDT",
  }).format(priceMinor / 100);
}

function lines(value: string): string[] {
  return value
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter(Boolean);
}

function toForm(product: ProductDto): ProductFormState {
  return {
    id: product.id,
    name: product.name,
    sku: product.sku,
    shortDescription: product.shortDescription,
    overview: product.details.overview,
    features: product.details.features.join("\n"),
    specifications: product.details.specifications
      .map((item) => `${item.name}: ${item.value}`)
      .join("\n"),
    packageContents: product.details.packageContents.join("\n"),
    careInstructions: product.details.careInstructions ?? "",
    brand: product.brand ?? "",
    category: product.category ?? "",
    price: (product.priceMinor / 100).toFixed(2),
    salePrice:
      product.salePriceMinor === undefined
        ? ""
        : (product.salePriceMinor / 100).toFixed(2),
    status: product.status === "published" ? "published" : "draft",
    seoTitle: product.seoTitle ?? "",
    seoDescription: product.seoDescription ?? "",
  };
}

function toDescription(form: ProductFormState): ProductDescription {
  return {
    overview: form.overview,
    features: lines(form.features),
    specifications: lines(form.specifications).map((line) => {
      const separator = line.indexOf(":");
      return separator < 0
        ? { name: line, value: "Not specified" }
        : {
            name: line.slice(0, separator).trim(),
            value: line.slice(separator + 1).trim(),
          };
    }),
    packageContents: lines(form.packageContents),
    ...(form.careInstructions.trim()
      ? { careInstructions: form.careInstructions.trim() }
      : {}),
  };
}

export function ProductManager({
  initialProducts,
  role,
}: {
  initialProducts: ProductDto[];
  role: StaffRole;
}) {
  const [products, setProducts] = useState(initialProducts);
  const [form, setForm] = useState<ProductFormState>(emptyForm);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const canCreate =
    role !== "support" && role !== "finance" && role !== "inventory_manager";
  const canUpdate = canCreate;

  function setField<K extends keyof ProductFormState>(
    key: K,
    value: ProductFormState[K],
  ) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function saveProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    const price = Number(form.price);
    const salePrice = form.salePrice.trim()
      ? Number(form.salePrice)
      : undefined;
    const payload = {
      name: form.name,
      sku: form.sku,
      shortDescription: form.shortDescription,
      details: toDescription(form),
      ...(form.brand.trim() ? { brand: form.brand } : {}),
      ...(form.category.trim() ? { category: form.category } : {}),
      priceMinor: Math.round(price * 100),
      ...(salePrice === undefined
        ? {}
        : { salePriceMinor: Math.round(salePrice * 100) }),
      status: form.status,
      ...(form.seoTitle.trim() ? { seoTitle: form.seoTitle } : {}),
      ...(form.seoDescription.trim()
        ? { seoDescription: form.seoDescription }
        : {}),
    };

    try {
      const response = await fetch(
        form.id ? `/api/admin/products/${form.id}` : "/api/admin/products",
        {
          method: form.id ? "PATCH" : "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error ?? "Could not save product.");
      setProducts((current) => [
        result.product,
        ...current.filter((product) => product.id !== result.product.id),
      ]);
      setForm(emptyForm);
      setMessage(form.id ? "Product updated." : "Product created.");
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not save product.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function archive(product: ProductDto) {
    if (
      !window.confirm(
        `Archive “${product.name}”? Existing orders remain unchanged.`,
      )
    ) {
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/admin/products/${product.id}`, {
        method: "DELETE",
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error ?? "Could not archive product.");
      setProducts((current) =>
        current.filter((item) => item.id !== product.id),
      );
      setMessage("Product archived.");
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not archive product.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            className="text-sm text-zinc-600 hover:underline"
            href="/dashboard"
          >
            ← Dashboard
          </Link>
          <h1 className="mt-2 text-3xl font-semibold">Product management</h1>
          <p className="mt-1 text-sm text-zinc-600">
            Structured descriptions, BDT pricing, and draft/published/archive
            states.
          </p>
        </div>
        <SignOutButton />
      </header>

      <section className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1.3fr)_minmax(340px,0.7fr)]">
        <div>
          <h2 className="text-xl font-semibold">Catalog ({products.length})</h2>
          <div className="mt-4 grid gap-3">
            {products.length ? (
              products.map((product) => (
                <article className="rounded-lg border p-4" key={product.id}>
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-semibold">{product.name}</h3>
                        <span className="rounded-full bg-zinc-100 px-2 py-1 text-xs">
                          {product.status}
                        </span>
                      </div>
                      <p className="mt-1 text-sm text-zinc-600">
                        {product.shortDescription}
                      </p>
                      <p className="mt-2 font-mono text-xs text-zinc-500">
                        {product.sku} · {formatPrice(product.priceMinor)}
                      </p>
                    </div>
                    {canUpdate ? (
                      <div className="flex gap-2">
                        <button
                          className="rounded border px-3 py-1.5 text-sm"
                          type="button"
                          onClick={() => setForm(toForm(product))}
                        >
                          Edit
                        </button>
                        {product.status !== "archived" ? (
                          <button
                            className="rounded border border-red-300 px-3 py-1.5 text-sm text-red-700 disabled:opacity-60"
                            type="button"
                            disabled={busy}
                            onClick={() => void archive(product)}
                          >
                            Archive
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                </article>
              ))
            ) : (
              <p className="rounded-lg border border-dashed p-6 text-sm text-zinc-600">
                No products yet. Create a draft to begin the catalog.
              </p>
            )}
          </div>
        </div>

        {canCreate ? (
          <section className="h-fit rounded-xl border p-5">
            <h2 className="text-xl font-semibold">
              {form.id ? "Edit product" : "Create product"}
            </h2>
            <form className="mt-4 grid gap-3" onSubmit={saveProduct}>
              <Field label="Product name">
                <input
                  required
                  minLength={2}
                  maxLength={160}
                  value={form.name}
                  onChange={(event) =>
                    setField("name", event.currentTarget.value)
                  }
                />
              </Field>
              <Field label="SKU">
                <input
                  required
                  minLength={2}
                  maxLength={64}
                  value={form.sku}
                  onChange={(event) =>
                    setField("sku", event.currentTarget.value)
                  }
                />
              </Field>
              <Field label="Short summary (10–220 characters)">
                <textarea
                  required
                  minLength={10}
                  maxLength={220}
                  rows={2}
                  value={form.shortDescription}
                  onChange={(event) =>
                    setField("shortDescription", event.currentTarget.value)
                  }
                />
              </Field>
              <Field label="Overview (20–4000 characters)">
                <textarea
                  required
                  minLength={20}
                  maxLength={4000}
                  rows={4}
                  value={form.overview}
                  onChange={(event) =>
                    setField("overview", event.currentTarget.value)
                  }
                />
              </Field>
              <Field label="Key features (one per line)">
                <textarea
                  rows={3}
                  value={form.features}
                  onChange={(event) =>
                    setField("features", event.currentTarget.value)
                  }
                />
              </Field>
              <Field label="Specifications (one “Name: value” per line)">
                <textarea
                  rows={3}
                  value={form.specifications}
                  onChange={(event) =>
                    setField("specifications", event.currentTarget.value)
                  }
                />
              </Field>
              <Field label="Package contents (one per line)">
                <textarea
                  rows={2}
                  value={form.packageContents}
                  onChange={(event) =>
                    setField("packageContents", event.currentTarget.value)
                  }
                />
              </Field>
              <Field label="Care/use instructions">
                <textarea
                  maxLength={1200}
                  rows={2}
                  value={form.careInstructions}
                  onChange={(event) =>
                    setField("careInstructions", event.currentTarget.value)
                  }
                />
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Brand">
                  <input
                    maxLength={120}
                    value={form.brand}
                    onChange={(event) =>
                      setField("brand", event.currentTarget.value)
                    }
                  />
                </Field>
                <Field label="Category">
                  <input
                    maxLength={120}
                    value={form.category}
                    onChange={(event) =>
                      setField("category", event.currentTarget.value)
                    }
                  />
                </Field>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Price (BDT)">
                  <input
                    required
                    type="number"
                    min="0"
                    max="10000000"
                    step="0.01"
                    value={form.price}
                    onChange={(event) =>
                      setField("price", event.currentTarget.value)
                    }
                  />
                </Field>
                <Field label="Sale price (BDT)">
                  <input
                    type="number"
                    min="0"
                    max="10000000"
                    step="0.01"
                    value={form.salePrice}
                    onChange={(event) =>
                      setField("salePrice", event.currentTarget.value)
                    }
                  />
                </Field>
              </div>
              <Field label="Status">
                <select
                  value={form.status}
                  onChange={(event) =>
                    setField(
                      "status",
                      event.currentTarget.value as ProductFormState["status"],
                    )
                  }
                >
                  <option value="draft">Draft</option>
                  <option value="published">Published</option>
                </select>
              </Field>
              <Field label="SEO title">
                <input
                  maxLength={70}
                  value={form.seoTitle}
                  onChange={(event) =>
                    setField("seoTitle", event.currentTarget.value)
                  }
                />
              </Field>
              <Field label="SEO description">
                <textarea
                  maxLength={170}
                  rows={2}
                  value={form.seoDescription}
                  onChange={(event) =>
                    setField("seoDescription", event.currentTarget.value)
                  }
                />
              </Field>
              <div className="flex gap-2">
                <button
                  className="rounded bg-zinc-950 px-4 py-2 font-medium text-white disabled:opacity-60"
                  type="submit"
                  disabled={busy}
                >
                  {busy
                    ? "Saving..."
                    : form.id
                      ? "Save changes"
                      : "Create draft"}
                </button>
                {form.id ? (
                  <button
                    className="rounded border px-4 py-2"
                    type="button"
                    onClick={() => setForm(emptyForm)}
                  >
                    Cancel
                  </button>
                ) : null}
              </div>
            </form>
          </section>
        ) : null}
      </section>
      {message ? (
        <p className="mt-5 rounded border p-3 text-sm" role="status">
          {message}
        </p>
      ) : null}
    </main>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="grid gap-1 text-sm font-medium">
      {label}
      <div className="font-normal [&_input]:w-full [&_input]:rounded [&_input]:border [&_input]:p-2 [&_select]:w-full [&_select]:rounded [&_select]:border [&_select]:p-2 [&_textarea]:w-full [&_textarea]:rounded [&_textarea]:border [&_textarea]:p-2">
        {children}
      </div>
    </label>
  );
}
