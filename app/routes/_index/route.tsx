import type { LoaderFunctionArgs, MetaFunction } from "react-router";
import { redirect, useLoaderData } from "react-router";
import { brand } from "../../lib/brand.server";

import styles from "./styles.module.css";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const url = new URL(request.url);

  // Opened from the Shopify admin: go straight into the app.
  if (url.searchParams.get("shop")) {
    throw redirect(`/app?${url.searchParams.toString()}`);
  }

  return { developer: brand.developer, supportEmail: brand.supportEmail };
};

export const meta: MetaFunction = () => [
  { title: "Snap to Shop — product listings from a photo" },
  {
    name: "description",
    content:
      "Take a photo of a product and get a complete Shopify listing — title, description, options, price and SEO — ready to review and publish.",
  },
];

const STEPS = [
  { title: "Snap a photo", text: "Take a picture on your phone or upload one from your computer." },
  { title: "Review the listing", text: "AI drafts the title, description, highlights, options, price and SEO. Edit anything." },
  { title: "Publish", text: "Create the product in Shopify as a draft, or make it live on your Online Store." },
];

const FEATURES = [
  { title: "Complete listings", text: "Title, tagline, description, highlights, product details, options, tags and a suggested price." },
  { title: "Search-ready", text: "Page title, meta description and image alt text written for every product." },
  { title: "You stay in control", text: "Nothing is published until you review it. Save as a draft or publish straight away." },
  { title: "Native to Shopify", text: "Products, images and variants are created in your store and sold with Shopify checkout." },
];

export default function Landing() {
  const { developer, supportEmail } = useLoaderData<typeof loader>();

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <span className={styles.brand}>Snap to Shop</span>
      </header>

      <main>
        <section className={styles.hero}>
          <h1 className={styles.heading}>Turn a product photo into a ready-to-sell listing</h1>
          <p className={styles.lead}>
            Snap to Shop writes the full Shopify product listing from a single photo, so you can add new products in
            minutes instead of hours.
          </p>
          <p className={styles.note}>
            Install Snap to Shop from the Shopify App Store, then open it from <strong>Apps</strong> in your Shopify
            admin.
          </p>
        </section>

        <section className={styles.section} aria-labelledby="how">
          <h2 id="how" className={styles.subheading}>How it works</h2>
          <ol className={styles.steps}>
            {STEPS.map((s, i) => (
              <li key={s.title} className={styles.card}>
                <span className={styles.number}>{i + 1}</span>
                <h3 className={styles.cardTitle}>{s.title}</h3>
                <p className={styles.cardText}>{s.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className={styles.section} aria-labelledby="features">
          <h2 id="features" className={styles.subheading}>Why merchants use it</h2>
          <ul className={styles.features}>
            {FEATURES.map((f) => (
              <li key={f.title} className={styles.card}>
                <h3 className={styles.cardTitle}>{f.title}</h3>
                <p className={styles.cardText}>{f.text}</p>
              </li>
            ))}
          </ul>
        </section>
      </main>

      <footer className={styles.footer}>
        <span>
          © {new Date().getFullYear()} {developer}
        </span>
        <nav className={styles.footerLinks} aria-label="Legal">
          <a href="/privacy">Privacy policy</a>
          {supportEmail && <a href={`mailto:${supportEmail}`}>Support</a>}
        </nav>
      </footer>
    </div>
  );
}
