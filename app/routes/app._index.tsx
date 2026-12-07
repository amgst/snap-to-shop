import { useEffect, useRef, useState } from "react";
import type { ActionFunctionArgs, HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useFetcher, useLoaderData } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import { ListingError, writeListing, type Listing } from "../lib/listing.server";
import { createProduct, shopInfo } from "../lib/product.server";

const MAX_BYTES = 8 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { admin } = await authenticate.admin(request);
  return shopInfo(admin);
};

type ActionResult =
  | { intent: "generate"; listing: Listing }
  | { intent: "create"; product: { id: string; handle: string; title: string; onlineStorePreviewUrl: string | null; published: boolean } }
  | { intent: "error"; error: string };

export const action = async ({ request }: ActionFunctionArgs): Promise<ActionResult> => {
  const { admin } = await authenticate.admin(request);
  const form = await request.formData();
  const image = form.get("image");
  if (!(image instanceof File) || image.size === 0) return { intent: "error", error: "Add a product photo first." };
  if (image.size > MAX_BYTES) return { intent: "error", error: "That photo is too large (8 MB max)." };
  if (!TYPES.includes(image.type as (typeof TYPES)[number]))
    return { intent: "error", error: "Use a JPEG, PNG, WebP or GIF photo." };

  try {
    if (form.get("intent") === "generate") {
      const listing = await writeListing({
        imageBase64: Buffer.from(await image.arrayBuffer()).toString("base64"),
        mediaType: image.type as (typeof TYPES)[number],
        notes: String(form.get("notes") || "").slice(0, 800),
        price: String(form.get("price") || "").trim(),
        currency: String(form.get("currency") || "USD"),
      });
      if (!listing.isProduct)
        return { intent: "error", error: listing.reason || "No product found in this photo. Try a clearer shot of one item." };
      return { intent: "generate", listing };
    }

    const lines = (k: string) => String(form.get(k) || "").split("\n").map((s) => s.trim()).filter(Boolean);
    const num = (k: string) => {
      const n = parseFloat(String(form.get(k) || "").replace(",", "."));
      return Number.isFinite(n) && n >= 0 ? n : null;
    };
    const price = num("price");
    const title = String(form.get("title") || "").trim();
    if (!title) return { intent: "error", error: "The product needs a title." };
    if (price === null) return { intent: "error", error: "Enter a valid price." };

    const product = await createProduct(
      admin,
      {
        isProduct: true,
        reason: "",
        title,
        vendor: String(form.get("vendor") || "").trim(),
        productType: String(form.get("productType") || "").trim(),
        tagline: String(form.get("tagline") || "").trim(),
        description: String(form.get("description") || ""),
        highlights: lines("highlights"),
        specs: lines("specs").map((l) => {
          const i = l.indexOf(":");
          return i > 0 ? { label: l.slice(0, i).trim(), value: l.slice(i + 1).trim() } : { label: l, value: "" };
        }),
        optionName: String(form.get("optionName") || "").trim(),
        optionValues: String(form.get("optionValues") || "").split(",").map((s) => s.trim()).filter(Boolean),
        price,
        compareAtPrice: num("compareAtPrice"),
        tags: String(form.get("tags") || "").split(",").map((s) => s.trim()).filter(Boolean),
        seoTitle: String(form.get("seoTitle") || "").trim(),
        seoDescription: String(form.get("seoDescription") || "").trim(),
        imageAlt: String(form.get("imageAlt") || "").trim(),
        status: form.get("status") === "DRAFT" ? "DRAFT" : "ACTIVE",
        publish: form.get("status") !== "DRAFT",
      },
      image,
    );
    return { intent: "create", product };
  } catch (e) {
    console.error(e);
    const msg = e instanceof ListingError ? e.message : "Something went wrong. Please try again.";
    return { intent: "error", error: msg };
  }
};

/** Shrink big phone photos before upload: max 1600px, JPEG. */
async function shrink(file: File): Promise<File> {
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    if (k === 1 && file.size < 2_000_000 && (TYPES as readonly string[]).includes(file.type)) return file;
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.88));
    return blob ? new File([blob], "product.jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}

export default function SnapToShop() {
  const shop = useLoaderData<typeof loader>();
  const gen = useFetcher<ActionResult>();
  const make = useFetcher<ActionResult>();
  const app = useAppBridge();
  const [image, setImage] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  // A listing stays on screen until the merchant picks a new photo or starts over.
  const [cleared, setCleared] = useState<unknown>(null);
  const camRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const setupRef = useRef<HTMLFormElement>(null);

  const listing: Listing | null =
    gen.data?.intent === "generate" && cleared !== gen.data ? gen.data.listing : null;
  const formKey = listing ? `${listing.title}|${listing.seoDescription}|${listing.price}` : "";
  const generating = gen.state !== "idle";
  const creating = make.state !== "idle";
  const created = make.data?.intent === "create" ? make.data.product : null;
  const error =
    (gen.data?.intent === "error" && gen.state === "idle" && gen.data.error) ||
    (make.data?.intent === "error" && make.state === "idle" && make.data.error) ||
    "";

  useEffect(() => {
    if (created) app.toast.show("Product created");
  }, [created, app]);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const pick = async (f?: File | null) => {
    if (!f || !f.type.startsWith("image/")) return;
    const small = await shrink(f);
    setImage(small);
    setPreview(URL.createObjectURL(small));
    setCleared(gen.data);
    // Start writing straight away; notes added afterwards are used by "Rewrite listing".
    generate(small);
  };

  const generate = (photo: File | null = image) => {
    if (!photo || !setupRef.current) return;
    const fd = new FormData(setupRef.current);
    fd.set("intent", "generate");
    fd.set("image", photo);
    fd.set("currency", shop.currencyCode);
    gen.submit(fd, { method: "POST", encType: "multipart/form-data" });
  };

  const create = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!image) return;
    const fd = new FormData(e.currentTarget);
    fd.set("intent", "create");
    fd.set("image", image);
    make.submit(fd, { method: "POST", encType: "multipart/form-data" });
  };

  const startOver = () => {
    setImage(null);
    setPreview("");
    setCleared(gen.data);
  };

  const storefrontUrl = created ? `${shop.url.replace(/\/$/, "")}/products/${created.handle}` : "";

  return (
    <s-page heading="Snap to Shop">
      {listing && (
        <s-button slot="secondary-actions" onClick={startOver}>
          New photo
        </s-button>
      )}

      {error && (
        <s-banner tone="critical" heading="Couldn&apos;t finish that">
          {error}
        </s-banner>
      )}

      {created && (
        <s-banner tone="success" heading={`“${created.title}” is in your store`}>
          <s-stack direction="block" gap="small-200">
            <s-paragraph>
              {created.published
                ? "It’s live on your Online Store with a Buy button and checkout."
                : "It was saved. Publish it to a sales channel when you’re ready."}
            </s-paragraph>
            <s-stack direction="inline" gap="base">
              <s-button
                variant="primary"
                onClick={() => app.intents.invoke?.("edit:shopify/Product", { value: created.id })}
              >
                Open in Products
              </s-button>
              {created.published && (
                <s-button href={storefrontUrl} target="_blank">
                  View product page
                </s-button>
              )}
              <s-button variant="tertiary" onClick={startOver}>
                Add another product
              </s-button>
            </s-stack>
          </s-stack>
        </s-banner>
      )}

      <s-section heading="1. Product photo">
        <s-grid gridTemplateColumns="@container (inline-size > 560px) 220px 1fr, 1fr" gap="base">
          <s-box borderRadius="large" background="subdued" minBlockSize="220px" overflow="hidden">
            {preview ? (
              <img src={preview} alt="Your product" style={{ width: "100%", height: 220, objectFit: "contain", display: "block" }} />
            ) : (
              <s-stack alignItems="center" justifyContent="center" blockSize="220px">
                <s-icon type="camera" />
                <s-text color="subdued">No photo yet</s-text>
              </s-stack>
            )}
          </s-box>
          <s-stack direction="block" gap="base">
            <s-paragraph>
              Take a photo on your phone or upload one. Claude reads it and writes the full product listing — title,
              description, highlights, details, options, price and SEO — for you to check before it goes live.
            </s-paragraph>
            <s-stack direction="inline" gap="base">
              <s-button variant="primary" icon="camera" onClick={() => camRef.current?.click()}>
                Take photo
              </s-button>
              <s-button icon="upload" onClick={() => fileRef.current?.click()}>
                Upload image
              </s-button>
            </s-stack>
            <input ref={camRef} type="file" accept="image/*" capture="environment" hidden
              onChange={(e) => { pick(e.currentTarget.files?.[0]); e.currentTarget.value = ""; }} />
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden
              onChange={(e) => { pick(e.currentTarget.files?.[0]); e.currentTarget.value = ""; }} />
            <form ref={setupRef} onSubmit={(e) => { e.preventDefault(); generate(); }}>
              <s-stack direction="block" gap="base">
                <s-text-field name="notes" label="Notes for Claude (optional)"
                  placeholder="e.g. handmade, 100% cotton, brand Lumo, comes in S–XL" />
                <s-money-field name="price" label={`Price in ${shop.currencyCode} (leave blank and Claude suggests one)`} />
                {/* React 18 writes `false` as the attribute "false", which web components read as on: pass undefined instead. */}
                <s-button variant="primary" type="submit" disabled={!image || generating || undefined}
                  loading={generating || undefined}>
                  {generating ? "Writing your listing…" : listing ? "Rewrite listing" : "Write listing"}
                </s-button>
              </s-stack>
            </form>
          </s-stack>
        </s-grid>
      </s-section>

      {listing && (
        <form key={formKey} onSubmit={create}>
          <s-section heading="2. Check the listing">
            <s-stack direction="block" gap="base">
              <s-text-field name="title" label="Title" defaultValue={listing.title} required />
              <s-text-field name="tagline" label="Tagline" defaultValue={listing.tagline} />
              <s-text-area name="description" label="Description" rows={6} defaultValue={listing.description} />
              <s-text-area name="highlights" label="Highlights (one per line)" rows={5} defaultValue={listing.highlights.join("\n")} />
              <s-text-area name="specs" label="Details (one per line, as Label: value)" rows={5}
                defaultValue={listing.specs.map((s) => `${s.label}: ${s.value}`).join("\n")} />
              <s-grid gridTemplateColumns="@container (inline-size > 560px) 1fr 1fr, 1fr" gap="base">
                <s-money-field name="price" label={`Price (${shop.currencyCode})`} defaultValue={String(listing.price)} required />
                <s-money-field name="compareAtPrice" label="Compare-at price (optional)"
                  defaultValue={listing.compareAtPrice ? String(listing.compareAtPrice) : ""} />
                <s-text-field name="optionName" label="Option name (e.g. Colour)" defaultValue={listing.optionName} />
                <s-text-field name="optionValues" label="Option values (comma separated)" defaultValue={listing.optionValues.join(", ")} />
                <s-text-field name="vendor" label="Vendor" defaultValue={listing.vendor} />
                <s-text-field name="productType" label="Product type" defaultValue={listing.productType} />
              </s-grid>
              <s-text-field name="tags" label="Tags (comma separated)" defaultValue={listing.tags.join(", ")} />
            </s-stack>
          </s-section>

          <s-section heading="Search engine listing">
            <s-stack direction="block" gap="base">
              <s-text-field name="seoTitle" label="Page title" defaultValue={listing.seoTitle} />
              <s-text-area name="seoDescription" label="Meta description" rows={2} defaultValue={listing.seoDescription} />
              <s-text-field name="imageAlt" label="Image alt text" defaultValue={listing.imageAlt} />
            </s-stack>
          </s-section>

          <s-section heading="3. Add to your store">
            <s-stack direction="block" gap="base">
              <s-select name="status" label="Status">
                <s-option value="ACTIVE">Active — publish to Online Store with a Buy button</s-option>
                <s-option value="DRAFT">Draft — save without publishing</s-option>
              </s-select>
              <s-button variant="primary" type="submit" disabled={creating || undefined} loading={creating || undefined}>
                Create product
              </s-button>
            </s-stack>
          </s-section>
        </form>
      )}

      <s-section slot="aside" heading="How it works">
        <s-ordered-list>
          <s-list-item>Snap or upload a product photo.</s-list-item>
          <s-list-item>Claude writes the listing from the photo and your notes.</s-list-item>
          <s-list-item>Edit anything, then create the product.</s-list-item>
          <s-list-item>It appears in Products and, if active, on your store with Shopify’s Buy button and checkout.</s-list-item>
        </s-ordered-list>
      </s-section>
      <s-section slot="aside" heading="Good photos">
        <s-unordered-list>
          <s-list-item>One product, filling most of the frame</s-list-item>
          <s-list-item>Plain background, even light</s-list-item>
          <s-list-item>Labels and brand names readable</s-list-item>
        </s-unordered-list>
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => boundary.headers(headersArgs);
