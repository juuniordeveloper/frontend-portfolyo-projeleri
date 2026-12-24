export const SITE_NAME = "Döküm";
export const SOURCE_URL = "https://github.com/juuniordeveloper/frontend-portfolyo-projeleri";

/** The public address, for links in previews. Vercel provides its own; other hosts set SITE_URL. */
export function siteUrl(): URL {
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return new URL(process.env.SITE_URL || (host ? `https://${host}` : "http://localhost:3000"));
}
