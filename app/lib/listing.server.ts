import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";

/** The product listing Claude writes from a photo. */
export const ListingSchema = z.object({
  isProduct: z.boolean(),
  reason: z.string(),
  title: z.string(),
  vendor: z.string(),
  productType: z.string(),
  tagline: z.string(),
  description: z.string(),
  highlights: z.array(z.string()),
  specs: z.array(z.object({ label: z.string(), value: z.string() })),
  optionName: z.string(),
  optionValues: z.array(z.string()),
  price: z.number(),
  compareAtPrice: z.number().nullable(),
  tags: z.array(z.string()),
  seoTitle: z.string(),
  seoDescription: z.string(),
  imageAlt: z.string(),
});
export type Listing = z.infer<typeof ListingSchema>;

// JSON Schema sent to the API as the structured output format.
const LISTING_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: Object.keys(ListingSchema.shape),
  properties: {
    isProduct: { type: "boolean", description: "false if the photo shows no sellable product" },
    reason: { type: "string", description: "when isProduct is false, why; else empty" },
    title: { type: "string" },
    vendor: { type: "string", description: "brand only if clearly visible, else empty" },
    productType: { type: "string" },
    tagline: { type: "string" },
    description: { type: "string" },
    highlights: { type: "array", items: { type: "string" } },
    specs: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["label", "value"],
        properties: { label: { type: "string" }, value: { type: "string" } },
      },
    },
    optionName: { type: "string" },
    optionValues: { type: "array", items: { type: "string" } },
    price: { type: "number" },
    compareAtPrice: { type: ["number", "null"] },
    tags: { type: "array", items: { type: "string" } },
    seoTitle: { type: "string" },
    seoDescription: { type: "string" },
    imageAlt: { type: "string" },
  },
} as const;

// Claude Haiku 5.5: the lowest-cost model; handles photo input and structured JSON output.
// Override with CLAUDE_MODEL (e.g. claude-sonnet-5-5) if listing quality needs a step up.
const MODEL = process.env.CLAUDE_MODEL || "claude-haiku-5-5";

/** Display name of the model in use, e.g. "claude-haiku-5-5" → "Claude Haiku 5.5". */
export function modelName() {
  const m = /^claude-([a-z]+)-(\d+)(?:-(\d+))?$/.exec(MODEL);
  if (!m) return MODEL;
  const family = m[1][0].toUpperCase() + m[1].slice(1);
  return `Claude ${family} ${m[2]}${m[3] ? `.${m[3]}` : ""}`;
}
const client = new Anthropic({ timeout: 100_000, maxRetries: 2 });

export class ListingError extends Error {}

/** Turn API failures into messages a merchant can act on. */
function friendly(e: unknown): never {
  if (e instanceof ListingError) throw e;
  if (e instanceof Anthropic.APIConnectionTimeoutError)
    throw new ListingError("Writing the listing took too long. Please try again.");
  if (e instanceof Anthropic.APIError) {
    if (e.status === 429 || e.status === 529 || (e.status ?? 0) >= 500)
      throw new ListingError("The AI service is busy right now. Please try again in a minute.");
    if (e.status === 400)
      throw new ListingError("This photo couldn't be read. Try a JPEG or PNG under 5 MB.");
  }
  if (e instanceof SyntaxError) throw new ListingError("The listing came back incomplete. Please try again.");
  throw e;
}

export async function writeListing(opts: {
  imageBase64: string;
  mediaType: "image/jpeg" | "image/png" | "image/webp" | "image/gif";
  currency: string;
}): Promise<Listing> {
  try {
    return await requestListing(opts);
  } catch (e) {
    friendly(e);
  }
}

async function requestListing(opts: Parameters<typeof writeListing>[0]): Promise<Listing> {
  const prompt = `You are an expert e-commerce copywriter for a Shopify store. The image is a photo of a product the merchant wants to sell. Identify it and write its listing.

Suggest a realistic retail price in ${opts.currency}.

Rules:
- Describe only what the photo shows or what is typical for this kind of product. Never invent awards, certifications, reviews, ratings or exact measurements you cannot see; where a typical value is normal for the item, write "approx.".
- title: short and specific (max 70 characters). tagline: max 12 words.
- description: two short paragraphs separated by a blank line, plain text.
- highlights: 4 or 5 short benefit lines. specs: 4 to 6 rows.
- optionName/optionValues: one option buyers choose (Colour, Size…), 2 to 4 values, the first matching the photo. If no option makes sense, optionName "" and optionValues [].
- compareAtPrice: a higher original price only if a sale makes sense, else null.
- tags: 3 to 8 lowercase store tags. seoTitle max 60 characters, seoDescription max 155.
- If the image shows no sellable product, set isProduct false, explain in reason, and leave the other fields empty.`;

  // Haiku 5.5 has no server-side refusal fallback; a refusal is handled below.
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 16000,
    output_config: {
      effort: "medium",
      format: { type: "json_schema", schema: LISTING_JSON_SCHEMA },
    },
    messages: [
      {
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: opts.mediaType, data: opts.imageBase64 } },
          { type: "text", text: prompt },
        ],
      },
    ],
  });

  if (response.stop_reason === "refusal") {
    throw new ListingError("We couldn't write a listing for this photo. Try a different product photo.");
  }
  if (response.stop_reason === "max_tokens") {
    throw new ListingError("The listing came back incomplete. Please try again.");
  }
  const text = response.content
    .map((b) => (b.type === "text" ? b.text : ""))
    .join("");
  const parsed = ListingSchema.safeParse(JSON.parse(text));
  if (!parsed.success) throw new ListingError("The listing came back in an unexpected shape. Please try again.");
  return parsed.data;
}
