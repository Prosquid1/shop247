import type { Metadata } from "next";

import Footer from "@/components/Footer";
import Header from "@/components/Header";
import PolicyPage from "@/components/PolicyPage";

export const metadata: Metadata = {
  title: "Store terms",
  description:
    "Terms for shopping with Send247 Store and using urgent London delivery.",
  alternates: { canonical: "/shop/terms" },
};

export default function TermsPage() {
  return (
    <>
      <Header />
      <PolicyPage
        eyebrow="Store information"
        title="Store terms"
        introduction="These terms explain how product confirmation, payment and delivery work when you place an order."
        sections={[
          {
            heading: "Live price and availability",
            body: (
              <p>
                Prices and stock are checked when you request a quote. The
                checkout total includes both the selected goods and the Send247
                delivery fee.
              </p>
            ),
          },
          {
            heading: "Payment",
            body: (
              <p>
                The customer pays the displayed total for the goods and
                delivery. We do not show a separate delivery-status flow in this
                storefront.
              </p>
            ),
          },
          {
            heading: "Delivery promise",
            body: (
              <p>
                The two-hour promise is an estimate from confirmation and
                depends on retailer readiness, traffic, courier availability,
                access and accurate customer details. We will communicate
                material delays.
              </p>
            ),
          },
          {
            heading: "Customer responsibilities",
            body: (
              <p>
                You must provide an accurate address, reachable phone number and
                safe delivery instructions. Additional costs caused by incorrect
                information or repeated delivery attempts may be charged where
                reasonable.
              </p>
            ),
          },
          {
            heading: "Cancellations",
            body: (
              <p>
                Contact support immediately if you need to cancel. Cancellation
                may not be possible after a courier has collected the product.
              </p>
            ),
          },
        ]}
      />
      <Footer />
    </>
  );
}
