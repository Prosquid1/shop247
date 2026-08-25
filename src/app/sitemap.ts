import type { MetadataRoute } from "next";

import { getActiveProducts } from "@/server/shop/catalog";
import { londonAreas, toCategorySlug } from "@/server/shop/seo-data";

export default function sitemap(): MetadataRoute.Sitemap {
  const siteUrl =
    process.env.NEXT_PUBLIC_SITE_URL || "https://store.send247.uk";
  const now = new Date();

  const categories = Array.from(
    new Set(
      getActiveProducts().map((product) => toCategorySlug(product.category)),
    ),
  );

  return [
    {
      url: siteUrl,
      lastModified: now,
      changeFrequency: "daily",
      priority: 1,
    },
    {
      url: `${siteUrl}/shop/london`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.8,
    },
    ...londonAreas.map((area) => ({
      url: `${siteUrl}/shop/london/${area.slug}`,
      lastModified: now,
      changeFrequency: "weekly" as const,
      priority: 0.65,
    })),
    ...categories.map((category) => ({
      url: `${siteUrl}/shop/category/${category}`,
      lastModified: now,
      changeFrequency: "daily" as const,
      priority: 0.7,
    })),
    ...getActiveProducts().map((product) => ({
      url: `${siteUrl}/shop/${product.slug}`,
      lastModified: now,
      changeFrequency: "daily" as const,
      priority: 0.7,
    })),
    ...["returns", "terms", "privacy"].map((page) => ({
      url: `${siteUrl}/shop/${page}`,
      lastModified: now,
      changeFrequency: "monthly" as const,
      priority: 0.3,
    })),
  ];
}
