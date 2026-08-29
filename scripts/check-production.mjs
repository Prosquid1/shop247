import { readFile } from "node:fs/promises";

const required = [
  "NEXT_PUBLIC_SITE_URL",
  "DATABASE_URL",
  "SHOP_QUOTE_SIGNING_SECRET",
  "STRIPE_SECRET_KEY",
  "SERPAPI_API_KEY",
  "GEMINI_API_KEY",
  "SEND247_BOT_API_URL",
  "SEND247_PUBLIC_API_KEY",
];

const missing = required.filter((name) => !process.env[name]);
const catalog = JSON.parse(
  await readFile(
    new URL("../src/server/shop/catalog/catalog.json", import.meta.url),
  ),
);
const incompleteProducts = catalog.products.filter(
  (product) =>
    String(product.packageCategoryId).startsWith("replace-with-") ||
    product.sources.some(
      (source) =>
        !source.productUrl || source.productUrl.includes("example.com"),
    ),
);

if (missing.length || incompleteProducts.length) {
  if (missing.length)
    console.error(`Missing environment variables: ${missing.join(", ")}`);
  if (incompleteProducts.length) {
    console.error(
      `Incomplete catalogue source data: ${incompleteProducts.map((item) => item.slug).join(", ")}`,
    );
  }
  process.exit(1);
}

console.log("Production configuration checks passed.");
