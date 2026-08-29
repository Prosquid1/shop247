import type { Metadata } from "next";

import SourcedProductView from "@/components/SourcedProductView";

export const dynamic = "force-dynamic";
export const revalidate = 0;

// Sourced items are per-visitor and ephemeral, so keep them out of search.
export const metadata: Metadata = {
  title: "Sourced item",
  robots: { index: false, follow: false },
};

export default async function SourcedProductPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  return <SourcedProductView slug={slug} />;
}
