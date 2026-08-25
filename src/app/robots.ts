import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://store.send247.uk";

  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", "/shop/orders/"],
    },
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
