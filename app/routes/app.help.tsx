import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import { brand } from "../lib/brand.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  await authenticate.admin(request);
  return { supportEmail: brand.supportEmail, developer: brand.developer };
};

const FAQ = [
  {
    q: "What makes a good photo?",
    a: "One product filling most of the frame, on a plain background in even light. Make labels and brand names readable so they can be picked up.",
  },
  {
    q: "Can I change what the AI writes?",
    a: "Yes. Every field is editable before the product is created, and you can add notes and rewrite the listing as many times as you like. Nothing is added to your store until you select Create product.",
  },
  {
    q: "How is the price chosen?",
    a: "If you enter a price, it is used as is. If you leave it blank, a typical retail price for this kind of product is suggested in your store currency. Always check it before publishing.",
  },
  {
    q: "Where does the product appear?",
    a: "In Products in your Shopify admin. If you choose Active, it is also published to your Online Store and sold with Shopify checkout. Choose Draft to save it without publishing.",
  },
  {
    q: "Is the AI always right?",
    a: "No. AI can misidentify a product or get a detail wrong, so review the title, details and price before you publish. Facts it can’t see, like exact sizes or materials, are best added in the notes.",
  },
  {
    q: "What happens to my photos?",
    a: "Your photo and notes are sent to our AI provider, Anthropic, to write the listing and are not kept by Snap to Shop. The photo is uploaded to Shopify only when you create the product.",
  },
];

export default function Help() {
  const { supportEmail, developer } = useLoaderData<typeof loader>();

  return (
    <s-page heading="Help" inlineSize="base">
      <s-section heading="Frequently asked questions">
        <s-stack direction="block" gap="base">
          {FAQ.map((item, i) => (
            <s-stack key={item.q} direction="block" gap="small-200">
              {i > 0 && <s-divider />}
              <s-heading>{item.q}</s-heading>
              <s-paragraph>{item.a}</s-paragraph>
            </s-stack>
          ))}
        </s-stack>
      </s-section>

      <s-section heading="Contact support">
        <s-stack direction="block" gap="base">
          <s-paragraph>
            Questions, problems or feedback? Get in touch with the {developer} team and we’ll help.
          </s-paragraph>
          {supportEmail ? (
            <s-stack direction="inline" gap="base">
              <s-button variant="primary" icon="email" href={`mailto:${supportEmail}`} target="_blank">
                Email support
              </s-button>
              <s-button href="/privacy" target="_blank">
                Privacy policy
              </s-button>
            </s-stack>
          ) : (
            <s-button href="/privacy" target="_blank">
              Privacy policy
            </s-button>
          )}
        </s-stack>
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => boundary.headers(headersArgs);
