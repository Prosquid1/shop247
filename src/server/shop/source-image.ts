import type { ProductSource } from "./catalog/schema";

const metadataImageCache = new Map<string, Promise<string | null>>();

export function isExternalImageUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:";
  } catch {
    return false;
  }
}

function normalizeImageUrl(imageUrl: string, productUrl: string) {
  try {
    return new URL(imageUrl, productUrl).toString();
  } catch {
    return null;
  }
}

function extractMetadataImage(html: string, productUrl: string) {
  const patterns = [
    /<meta[^>]+property=["']og:image(?::secure_url)?["'][^>]+content=["']([^"']+)["'][^>]*>/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image(?::secure_url)?["'][^>]*>/i,
    /<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["'][^>]*>/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+name=["']twitter:image["'][^>]*>/i,
    /<link[^>]+rel=["']image_src["'][^>]+href=["']([^"']+)["'][^>]*>/i,
    /<link[^>]+href=["']([^"']+)["'][^>]+rel=["']image_src["'][^>]*>/i,
  ];

  for (const pattern of patterns) {
    const match = html.match(pattern);
    const imageUrl = match?.[1]
      ? normalizeImageUrl(match[1], productUrl)
      : null;

    if (imageUrl && isExternalImageUrl(imageUrl)) {
      return imageUrl;
    }
  }

  return null;
}

async function fetchMetadataImage(productUrl: string) {
  try {
    const url = new URL(productUrl);

    if (url.hostname === "example.com") {
      return null;
    }

    const response = await fetch(productUrl, {
      cache: "force-cache",
      headers: {
        Accept: "text/html,application/xhtml+xml",
        "User-Agent": "Send247StoreBot/1.0",
      },
      next: { revalidate: 60 * 60 },
      signal: AbortSignal.timeout(4_000),
    });

    if (!response.ok) {
      return null;
    }

    const contentType = response.headers.get("content-type") || "";
    if (!contentType.includes("text/html")) {
      return null;
    }

    return extractMetadataImage(await response.text(), productUrl);
  } catch {
    return null;
  }
}

export async function resolveSourceImage(source: ProductSource) {
  if (isExternalImageUrl(source.imageUrl)) {
    return source.imageUrl;
  }

  const cached =
    metadataImageCache.get(source.productUrl) ??
    fetchMetadataImage(source.productUrl);

  metadataImageCache.set(source.productUrl, cached);

  return (await cached) ?? source.imageUrl;
}
