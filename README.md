# Snap to Shop — Shopify app

Snap or upload a product photo inside Shopify admin. Claude reads the photo and writes the full listing (title, tagline, description, highlights, details, an option such as Colour or Size, price, compare-at price, tags, SEO title and description, image alt text). The merchant checks and edits it, then presses **Create product**. The app uploads the photo, creates the product with its variants and prices, and publishes it to the Online Store, where the theme's product page shows it with Shopify's own **Add to cart / Buy it now** buttons and checkout.

Built on Shopify's official React Router app template (embedded app, App Bridge, Polaris web components, Prisma session storage).

## How it works

| Step | Where |
|---|---|
| Photo picked with the camera (`capture="environment"`) or a file, shrunk to 1600 px JPEG in the browser | `app/routes/app._index.tsx` |
| Claude writes the listing from the image as schema-checked JSON (structured outputs, refusal fallback on) | `app/lib/listing.server.ts` |
| Photo uploaded with `stagedUploadsCreate`, product created with `productSet` (options, variants, prices, SEO, image) | `app/lib/product.server.ts` |
| Product published to the Online Store with `publishablePublish` | `app/lib/product.server.ts` |

Access scopes: `write_products, write_files, read_publications, write_publications`.

## Run it

You need Node 22.12+, a [Shopify Partner account](https://partners.shopify.com), a development store, and a Claude API key from the [Claude Console](https://platform.claude.com).

```bash
npm install
export ANTHROPIC_API_KEY=...     # or run `ant auth login` once
npm run dev                      # Shopify CLI: links/creates the app, opens a tunnel, installs on your dev store
```

Optional: `CLAUDE_MODEL` picks another Claude model (default `claude-opus-5-5`; `claude-sonnet-5-5` is cheaper per photo).

## Deploy

1. Host the app (Fly.io, Render, Railway, Heroku… the template's `Dockerfile` works) and set `SHOPIFY_API_KEY`, `SHOPIFY_API_SECRET`, `SHOPIFY_APP_URL`, `SCOPES`, `ANTHROPIC_API_KEY`.
2. Switch Prisma from SQLite to Postgres/MySQL for production (`prisma/schema.prisma`).
3. `npm run deploy` to push the app config (scopes, URLs) to Shopify.
4. For the App Store: uncomment the three mandatory compliance webhooks in `shopify.app.toml` and add handlers, add billing if you charge, and follow Shopify's app review checklist.

## Notes

- Claude is told not to invent reviews, certifications, awards or exact measurements; merchants should still review every listing before it goes live. Choose **Draft** to save without publishing.
- Each **Write listing** press is one Claude API call, billed to your API key.
