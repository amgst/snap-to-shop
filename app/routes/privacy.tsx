import type { MetaFunction } from "react-router";
import { useLoaderData } from "react-router";
import { brand } from "../lib/brand.server";

import styles from "./_index/styles.module.css";

export const loader = () => brand;

export const meta: MetaFunction = () => [{ title: "Privacy policy — Snap to Shop" }];

export default function Privacy() {
  const { appName, developer, supportEmail, privacyUpdated } = useLoaderData<typeof loader>();
  const contact = supportEmail ? (
    <a href={`mailto:${supportEmail}`}>{supportEmail}</a>
  ) : (
    "the support contact on our Shopify App Store listing"
  );

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <a className={styles.brand} href="/" style={{ color: "inherit", textDecoration: "none" }}>
          {appName}
        </a>
      </header>

      <main>
        <article className={styles.doc}>
          <h1>Privacy policy</h1>
          <p className={styles.updated}>Last updated {privacyUpdated}</p>

          <p>
            {appName} (“the App”) is provided by {developer} (“we”, “us”). The App helps merchants create Shopify
            product listings from a product photo. This policy explains what information the App collects, how it is
            used and shared, and the choices you have.
          </p>

          <h2>Information we collect</h2>
          <ul>
            <li>
              <strong>Store information.</strong> When you install the App, Shopify gives us your store’s domain and
              an access token so the App can work with your store. We store these to keep you signed in.
            </li>
            <li>
              <strong>Store details used by the App.</strong> Your store’s currency and URL, read from Shopify each
              time you open the App and not stored by us.
            </li>
            <li>
              <strong>Content you submit.</strong> The product photos, notes and prices you enter, and the listing you
              review and edit.
            </li>
          </ul>
          <p>
            The App does not access or store information about your customers or orders.
          </p>

          <h2>How we use information</h2>
          <ul>
            <li>To write a product listing from your photo and notes.</li>
            <li>To create the product, its image and its variants in your Shopify store when you choose to.</li>
            <li>To keep the App secure, fix problems and respond to support requests.</li>
          </ul>

          <h2>AI processing and sharing</h2>
          <p>
            To write a listing, the App sends your photo, notes and price to Anthropic, PBC, which provides the AI model
            (Claude) that writes the listing. Anthropic processes this content to return the listing to us. Under
            Anthropic’s commercial terms, content sent through its API is not used to train its models. Product
            photos you choose to publish are uploaded to Shopify as part of your product.
          </p>
          <p>
            We do not sell your information. We share it only with the service providers needed to run the App
            (Anthropic for AI processing, and our hosting and database providers), with Shopify as the platform the
            App runs on, or when required by law.
          </p>

          <h2>Retention</h2>
          <p>
            We do not keep your photos, notes or generated listings after the request is complete; products you
            create are stored by Shopify in your store. Your store’s session data is deleted when you uninstall the
            App, and any remaining data for your store is erased when Shopify sends us its data-erasure request after
            uninstall.
          </p>

          <h2>Your rights</h2>
          <p>
            You can uninstall the App at any time from your Shopify admin. Depending on where you live, you may have
            the right to access, correct or delete personal information we hold about you. To make a request, contact
            us at {contact}.
          </p>

          <h2>Security</h2>
          <p>
            All traffic to and from the App is encrypted with HTTPS. Access to your store uses Shopify’s
            authentication and the minimum permissions the App needs: products, files and publishing to sales
            channels.
          </p>

          <h2>Changes</h2>
          <p>
            We may update this policy. We will change the date above when we do, and for significant changes we will
            notify you in the App.
          </p>

          <h2>Contact</h2>
          <p>Questions about this policy or your information: {contact}.</p>
        </article>
      </main>

      <footer className={styles.footer}>
        <span>
          © {new Date().getFullYear()} {developer}
        </span>
      </footer>
    </div>
  );
}
