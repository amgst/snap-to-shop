import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import db from "../db.server";

/**
 * Mandatory privacy compliance webhooks.
 * authenticate.webhook verifies the HMAC signature and answers 401 if it is invalid.
 *
 * Snap to Shop stores no customer data: photos and notes are sent to the AI provider
 * to write a listing and are not kept. The only stored data is the shop's session.
 */
export const action = async ({ request }: ActionFunctionArgs) => {
  const { shop, topic } = await authenticate.webhook(request);
  console.log(`Received ${topic} webhook for ${shop}`);

  switch (topic) {
    case "CUSTOMERS_DATA_REQUEST":
    case "CUSTOMERS_REDACT":
      // No customer data is stored, so there is nothing to export or erase.
      break;
    case "SHOP_REDACT":
      // Sent 48 hours after uninstall: erase everything held for the shop.
      await db.session.deleteMany({ where: { shop } });
      break;
  }

  return new Response();
};
