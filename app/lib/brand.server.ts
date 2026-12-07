/** Public details shown on the landing, privacy and help pages. Set the env vars on Vercel. */
export const brand = {
  appName: "Snap to Shop",
  developer: process.env.APP_DEVELOPER_NAME || "Wbify",
  supportEmail: process.env.SUPPORT_EMAIL || "",
  privacyUpdated: "7 December 2026",
};
