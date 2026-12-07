import { useEffect, useRef, useState } from "react";
import type { ActionFunctionArgs, HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useFetcher, useLoaderData } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import { ListingError, writeListing, type Listing } from "../lib/listing.server";
import { createProduct, shopInfo } from "../lib/product.server";

// Vercel accepts request bodies up to 4.5 MB; photos are shrunk in the browser well below this.
const MAX_BYTES = 4 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;

// Writing a listing can take longer than the default function limit.
export const config = { maxDuration: 120 };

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
  if (image.size > MAX_BYTES) return { intent: "error", error: "That photo is too large. Use one under 4 MB." };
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
  const [photoError, setPhotoError] = useState("");
  // Results stay on screen until the merchant picks a new photo or starts over.
  const [clearedGen, setClearedGen] = useState<unknown>(null);
  const [clearedMake, setClearedMake] = useState<unknown>(null);
  const camRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const setupRef = useRef<HTMLFormElement>(null);
  const reviewRef = useRef<HTMLFormElement>(null);
  const successRef = useRef<HTMLDivElement>(null);
  const duplicateRef = useRef<HTMLElementTagNameMap["s-modal"]>(null);

  const listing: Listing | null =
    gen.data?.intent === "generate" && clearedGen !== gen.data ? gen.data.listing : null;
  const formKey = listing ? `${listing.title}|${listing.seoDescription}|${listing.price}` : "";
  const generating = gen.state !== "idle";
  const creating = make.state !== "idle";
  const created = make.data?.intent === "create" && clearedMake !== make.data ? make.data.product : null;
  // Photo and listing errors show at the top; product errors show next to the Create button.
  const error =
    photoError ||
    (gen.data?.intent === "error" && !generating && clearedGen !== gen.data && gen.data.error) ||
    "";
  const createError =
    (make.data?.intent === "error" && !creating && clearedMake !== make.data && make.data.error) || "";

  useEffect(() => {
    if (!created) return;
    app.toast.show(`${created.title} created`);
    successRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [created, app]);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const generate = (photo: File | null = image) => {
    if (!photo || !setupRef.current) return;
    const fd = new FormData(setupRef.current);
    fd.set("intent", "generate");
    fd.set("image", photo);
    fd.set("currency", shop.currencyCode);
    gen.submit(fd, { method: "POST", encType: "multipart/form-data" });
  };

  const pick = async (f?: File | null) => {
    if (!f) return;
    if (!f.type.startsWith("image/")) {
      setPhotoError("That file isn’t an image. Choose a JPEG, PNG, WebP or GIF photo.");
      return;
    }
    const small = await shrink(f);
    if (small.size > MAX_BYTES) {
      setPhotoError("That photo is too large. Use one under 4 MB.");
      return;
    }
    setPhotoError("");
    setImage(small);
    setPreview(URL.createObjectURL(small));
    setClearedGen(gen.data);
    setClearedMake(make.data);
    // Start writing straight away; notes added afterwards are used by "Rewrite listing".
    generate(small);
  };

  const submitCreate = () => {
    if (!image || !reviewRef.current) return;
    const fd = new FormData(reviewRef.current);
    fd.set("intent", "create");
    fd.set("image", image);
    make.submit(fd, { method: "POST", encType: "multipart/form-data" });
  };

  const create = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (creating) return;
    // This photo already became a product: confirm before adding a duplicate.
    if (created) {
      duplicateRef.current?.showOverlay();
      return;
    }
    submitCreate();
  };

  const confirmDuplicate = () => {
    duplicateRef.current?.hideOverlay();
    submitCreate();
  };

  const startOver = () => {
    setImage(null);
    setPreview("");
    setPhotoError("");
    setClearedGen(gen.data);
    setClearedMake(make.data);
  };

  const storefrontUrl = created ? `${shop.url.replace(/\/$/, "")}/products/${created.handle}` : "";
  // React 18 writes `false` as the attribute "false", which web components can read as on:
  // boolean attributes get `true` or `undefined`.
  const on = (v: boolean) => v || undefined;

  return (
    <s-page heading="Snap to Shop" inlineSize="base">
      {(listing || created) && (
        <s-button slot="secondary-actions" icon="camera" onClick={startOver}>
          New product
        </s-button>
      )}

      {error && (
        <s-banner tone="critical" heading="Something went wrong">
          {error}
        </s-banner>
      )}

      {generating && (
        <s-banner tone="info" heading="Writing your listing">
          Reading your photo and drafting the title, description, options, price and SEO. This usually takes 20 to
          40 seconds.
        </s-banner>
      )}

      <s-section heading="Product photo">
        <s-query-container>
          <s-grid gridTemplateColumns="@container (inline-size > 560px) 240px 1fr, 1fr" gap="large">
            <s-box borderRadius="large" background="subdued" border="base" minBlockSize="240px" overflow="hidden">
              {preview ? (
                <img
                  src={preview}
                  alt="Your product"
                  style={{ width: "100%", height: 240, objectFit: "contain", display: "block" }}
                />
              ) : (
                <s-stack alignItems="center" justifyContent="center" blockSize="240px" gap="small-200">
                  <s-icon type="image" tone="neutral" />
                  <s-text color="subdued">No photo yet</s-text>
                </s-stack>
              )}
            </s-box>
            <s-stack direction="block" gap="base">
              <s-paragraph>
                Take a photo or upload one. Snap to Shop drafts a complete listing — title, description, highlights,
                details, options, price and SEO — for you to review before anything is added to your store.
              </s-paragraph>
              <s-stack direction="inline" gap="base">
                <s-button variant="primary" icon="camera" disabled={on(generating)} onClick={() => camRef.current?.click()}>
                  Take photo
                </s-button>
                <s-button icon="upload" disabled={on(generating)} onClick={() => fileRef.current?.click()}>
                  Upload photo
                </s-button>
              </s-stack>
              <input ref={camRef} type="file" accept="image/*" capture="environment" hidden
                onChange={(e) => { pick(e.currentTarget.files?.[0]); e.currentTarget.value = ""; }} />
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden
                onChange={(e) => { pick(e.currentTarget.files?.[0]); e.currentTarget.value = ""; }} />
              <form ref={setupRef} onSubmit={(e) => { e.preventDefault(); generate(); }}>
                <s-stack direction="block" gap="base">
                  <s-text-field
                    name="notes"
                    label="Product notes (optional)"
                    details="Facts the photo can’t show, such as brand, materials or sizes."
                    placeholder="e.g. handmade, 100% cotton, brand Lumo, comes in S–XL"
                  />
                  <s-money-field
                    name="price"
                    label={`Price (${shop.currencyCode})`}
                    details="Leave blank to get a suggested price."
                  />
                  {image && (
                    <s-stack direction="inline">
                      <s-button type="submit" icon="refresh" disabled={on(generating)} loading={on(generating)}>
                        {listing ? "Rewrite listing" : "Write listing"}
                      </s-button>
                    </s-stack>
                  )}
                </s-stack>
              </form>
            </s-stack>
          </s-grid>
        </s-query-container>
      </s-section>

      {listing && (
        <form key={formKey} ref={reviewRef} onSubmit={create}>
          <s-section heading="Review listing">
            <s-stack direction="block" gap="base">
              <s-banner tone="info">
                This listing was written by AI. Check the details and price before you publish.
              </s-banner>
              <s-text-field name="title" label="Title" defaultValue={listing.title} required />
              <s-text-field name="tagline" label="Tagline" defaultValue={listing.tagline} />
              <s-text-area name="description" label="Description" rows={6} defaultValue={listing.description} />
              <s-text-area name="highlights" label="Highlights" details="One per line." rows={5}
                defaultValue={listing.highlights.join("\n")} />
              <s-text-area name="specs" label="Product details" details="One per line, as Label: value." rows={5}
                defaultValue={listing.specs.map((s) => `${s.label}: ${s.value}`).join("\n")} />
            </s-stack>
          </s-section>

          <s-section heading="Pricing and options">
            <s-query-container>
              <s-grid gridTemplateColumns="@container (inline-size > 480px) 1fr 1fr, 1fr" gap="base">
                <s-money-field name="price" label={`Price (${shop.currencyCode})`} defaultValue={String(listing.price)} required />
                <s-money-field name="compareAtPrice" label="Compare-at price" details="Optional. Shows the item on sale."
                  defaultValue={listing.compareAtPrice ? String(listing.compareAtPrice) : ""} />
                <s-text-field name="optionName" label="Option name" placeholder="e.g. Colour" defaultValue={listing.optionName} />
                <s-text-field name="optionValues" label="Option values" details="Separate with commas."
                  defaultValue={listing.optionValues.join(", ")} />
              </s-grid>
            </s-query-container>
          </s-section>

          <s-section heading="Organization">
            <s-query-container>
              <s-grid gridTemplateColumns="@container (inline-size > 480px) 1fr 1fr, 1fr" gap="base">
                <s-text-field name="vendor" label="Vendor" defaultValue={listing.vendor} />
                <s-text-field name="productType" label="Product type" defaultValue={listing.productType} />
              </s-grid>
            </s-query-container>
            <s-box paddingBlockStart="base">
              <s-text-field name="tags" label="Tags" details="Separate with commas." defaultValue={listing.tags.join(", ")} />
            </s-box>
          </s-section>

          <s-section heading="Search engine listing">
            <s-stack direction="block" gap="base">
              <s-text-field name="seoTitle" label="Page title" maxLength={70} defaultValue={listing.seoTitle} />
              <s-text-area name="seoDescription" label="Meta description" rows={2} maxLength={320}
                defaultValue={listing.seoDescription} />
              <s-text-field name="imageAlt" label="Image alt text" details="Describes the photo for screen readers and search."
                defaultValue={listing.imageAlt} />
            </s-stack>
          </s-section>

          <s-section heading="Add to your store">
            <s-stack direction="block" gap="base">
              {/* Shown where the merchant clicked, so the result is never off-screen. */}
              <div ref={successRef}>
                {created && (
                  <s-banner tone="success" heading={`${created.title} was added to your store`}>
                    <s-stack direction="block" gap="base">
                      <s-paragraph>
                        {created.published
                          ? "It’s live on your Online Store and ready to sell with Shopify checkout."
                          : "It was saved as a draft. Publish it to a sales channel when you’re ready."}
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
                            View in Online Store
                          </s-button>
                        )}
                        <s-button icon="camera" onClick={startOver}>
                          Add another product
                        </s-button>
                      </s-stack>
                    </s-stack>
                  </s-banner>
                )}
              </div>

              {createError && (
                <s-banner tone="critical" heading="The product wasn’t created">
                  {createError}
                </s-banner>
              )}

              <s-select name="status" label="Status">
                <s-option value="ACTIVE">Active — publish to the Online Store</s-option>
                <s-option value="DRAFT">Draft — save without publishing</s-option>
              </s-select>
              <s-stack direction="inline">
                {/* After a product is created this becomes secondary, and clicking it asks before duplicating. */}
                <s-button
                  variant={created ? "secondary" : "primary"}
                  type="submit"
                  disabled={on(creating)}
                  loading={on(creating)}
                >
                  Create product
                </s-button>
              </s-stack>
            </s-stack>
          </s-section>
        </form>
      )}

      <s-modal ref={duplicateRef} id="duplicate-product" heading="This product is already in your store">
        <s-stack direction="block" gap="base">
          <s-paragraph>
            You already created {created ? <s-text type="strong">{created.title}</s-text> : "this product"} from this
            photo. Creating it again adds a second, duplicate product to your store.
          </s-paragraph>
          <s-paragraph>To change the product you created, edit it in Products instead.</s-paragraph>
        </s-stack>
        <s-button slot="primary-action" variant="primary" tone="critical" onClick={confirmDuplicate}>
          Create duplicate
        </s-button>
        <s-button
          slot="secondary-actions"
          onClick={() => {
            duplicateRef.current?.hideOverlay();
            if (created) app.intents.invoke?.("edit:shopify/Product", { value: created.id });
          }}
        >
          Edit existing product
        </s-button>
        <s-button slot="secondary-actions" commandFor="duplicate-product" command="--hide">
          Cancel
        </s-button>
      </s-modal>

      <s-section slot="aside" heading="How it works">
        <s-ordered-list>
          <s-list-item>Take or upload a product photo.</s-list-item>
          <s-list-item>AI drafts the listing from the photo and your notes.</s-list-item>
          <s-list-item>Review and edit every field.</s-list-item>
          <s-list-item>Create the product as a draft or publish it to your Online Store.</s-list-item>
        </s-ordered-list>
      </s-section>
      <s-section slot="aside" heading="Tips for good photos">
        <s-unordered-list>
          <s-list-item>One product, filling most of the frame</s-list-item>
          <s-list-item>Plain background and even light</s-list-item>
          <s-list-item>Labels and brand names readable</s-list-item>
        </s-unordered-list>
      </s-section>

      <s-stack alignItems="center" paddingBlock="large">
        <s-text color="subdued">
          Need a hand? Visit <s-link href="/app/help">Help</s-link>.
        </s-text>
      </s-stack>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => boundary.headers(headersArgs);
