import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";
import type { Listing } from "./listing.server";

type Admin = AdminApiContext;

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Product description HTML: paragraphs, a highlights list and a details table. */
export function descriptionHtml(l: Listing) {
  const paras = l.description
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${esc(p)}</p>`)
    .join("");
  const hl = l.highlights.length
    ? `<ul>${l.highlights.map((h) => `<li>${esc(h)}</li>`).join("")}</ul>`
    : "";
  const specs = l.specs.length
    ? `<table><tbody>${l.specs
        .map((s) => `<tr><th scope="row">${esc(s.label)}</th><td>${esc(s.value)}</td></tr>`)
        .join("")}</tbody></table>`
    : "";
  const tagline = l.tagline ? `<p><strong>${esc(l.tagline)}</strong></p>` : "";
  return tagline + paras + hl + specs;
}

async function gql<T>(admin: Admin, query: string, variables?: Record<string, unknown>): Promise<T> {
  const res = await admin.graphql(query, { variables });
  const json = (await res.json()) as { data?: T; errors?: unknown };
  if (!json.data) throw new Error("Shopify API error: " + JSON.stringify(json.errors));
  return json.data;
}

/** Shop details used by the form (currency) and the result links. */
export async function shopInfo(admin: Admin) {
  const data = await gql<{ shop: { currencyCode: string; myshopifyDomain: string; url: string } }>(
    admin,
    `#graphql
    query SnapShopInfo {
      shop { currencyCode myshopifyDomain url }
    }`,
  );
  return data.shop;
}

/** Upload the photo to Shopify's staged storage; returns a URL productSet can use. */
async function uploadImage(admin: Admin, file: File) {
  const data = await gql<{
    stagedUploadsCreate: {
      stagedTargets: { url: string; resourceUrl: string; parameters: { name: string; value: string }[] }[];
      userErrors: { field: string[] | null; message: string }[];
    };
  }>(
    admin,
    `#graphql
    mutation SnapStagedUpload($input: [StagedUploadInput!]!) {
      stagedUploadsCreate(input: $input) {
        stagedTargets { url resourceUrl parameters { name value } }
        userErrors { field message }
      }
    }`,
    {
      input: [
        {
          resource: "IMAGE",
          filename: file.name || "product.jpg",
          mimeType: file.type || "image/jpeg",
          fileSize: String(file.size),
          httpMethod: "POST",
        },
      ],
    },
  );
  const { stagedTargets, userErrors } = data.stagedUploadsCreate;
  if (userErrors.length) throw new Error(userErrors.map((e) => e.message).join("; "));
  const target = stagedTargets[0];
  const form = new FormData();
  for (const p of target.parameters) form.append(p.name, p.value);
  form.append("file", file);
  const up = await fetch(target.url, { method: "POST", body: form });
  if (!up.ok) throw new Error(`Image upload failed (${up.status})`);
  return target.resourceUrl;
}

export type CreateInput = Listing & { status: "ACTIVE" | "DRAFT"; publish: boolean };

/** Create the product with image, option, prices and SEO; publish it to the Online Store. */
export async function createProduct(admin: Admin, input: CreateInput, image: File) {
  const imageUrl = await uploadImage(admin, image);

  const optionName = input.optionName.trim() || "Title";
  const values = input.optionValues.map((v) => v.trim()).filter(Boolean);
  const optionValues = values.length && input.optionName.trim() ? values : ["Default Title"];
  const price = input.price.toFixed(2);
  const compareAt =
    input.compareAtPrice && input.compareAtPrice > input.price ? input.compareAtPrice.toFixed(2) : null;

  const data = await gql<{
    productSet: {
      product: { id: string; handle: string; title: string; onlineStorePreviewUrl: string | null } | null;
      userErrors: { field: string[] | null; message: string }[];
    };
  }>(
    admin,
    `#graphql
    mutation SnapProductSet($input: ProductSetInput!) {
      productSet(input: $input, synchronous: true) {
        product { id handle title onlineStorePreviewUrl }
        userErrors { field message }
      }
    }`,
    {
      input: {
        title: input.title,
        descriptionHtml: descriptionHtml(input),
        vendor: input.vendor || undefined,
        productType: input.productType || undefined,
        tags: input.tags,
        status: input.status,
        seo: { title: input.seoTitle || input.title, description: input.seoDescription },
        productOptions: [{ name: optionName, position: 1, values: optionValues.map((name) => ({ name })) }],
        variants: optionValues.map((name) => ({
          optionValues: [{ optionName, name }],
          price,
          compareAtPrice: compareAt,
        })),
        files: [{ originalSource: imageUrl, contentType: "IMAGE", alt: input.imageAlt || input.title }],
      },
    },
  );
  const { product, userErrors } = data.productSet;
  if (userErrors.length || !product) throw new Error(userErrors.map((e) => e.message).join("; ") || "Product was not created");

  let published = false;
  if (input.publish) published = await publishToOnlineStore(admin, product.id);
  return { ...product, published };
}

async function publishToOnlineStore(admin: Admin, productId: string) {
  const pubs = await gql<{ publications: { nodes: { id: string; name: string }[] } }>(
    admin,
    `#graphql
    query SnapPublications {
      publications(first: 25) { nodes { id name } }
    }`,
  );
  const online = pubs.publications.nodes.find((p) => p.name === "Online Store");
  if (!online) return false;
  const res = await gql<{ publishablePublish: { userErrors: { message: string }[] } }>(
    admin,
    `#graphql
    mutation SnapPublish($id: ID!, $input: [PublicationInput!]!) {
      publishablePublish(id: $id, input: $input) { userErrors { message } }
    }`,
    { id: productId, input: [{ publicationId: online.id }] },
  );
  return res.publishablePublish.userErrors.length === 0;
}
