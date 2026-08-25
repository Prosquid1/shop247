import type { Metadata } from "next";

import Footer from "@/components/Footer";
import Header from "@/components/Header";
import PolicyPage from "@/components/PolicyPage";

export const metadata: Metadata = {
  title: "Returns and refunds",
  description:
    "How returns, cancellations and refunds work for Send247 Store orders.",
  alternates: { canonical: "/shop/returns" },
};

export default function ReturnsPage() {
  return (
    <>
      <Header />
      <PolicyPage
        eyebrow="Store information"
        title="Returns and refunds"
        introduction="Fast delivery should still come with clear support when something is not right."
        sections={[
          {
            heading: "Before collection",
            body: (
              <p>
                If a product cannot be confirmed, we will not proceed with the
                order. The customer only needs to pay the final goods and
                delivery amount shown at checkout.
              </p>
            ),
          },
          {
            heading: "Damaged, incorrect or faulty products",
            body: (
              <p>
                Contact us as soon as possible with your order number and clear
                photos. Keep the product and its packaging while we review the
                issue and arrange the appropriate remedy.
              </p>
            ),
          },
          {
            heading: "Change-of-mind returns",
            body: (
              <p>
                Eligibility depends on the product category, condition and
                retailer return window. Personalised, perishable,
                hygiene-sensitive or unsealed products may not be returnable.
                Contact us before returning anything.
              </p>
            ),
          },
          {
            heading: "Delivery charges",
            body: (
              <p>
                The urgent delivery fee may not be refundable after collection
                has started, unless the order is faulty, incorrect or was not
                delivered as agreed.
              </p>
            ),
          },
        ]}
      />
      <Footer />
    </>
  );
}
