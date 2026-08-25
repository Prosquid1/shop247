import type { Metadata } from "next";

import Footer from "@/components/Footer";
import Header from "@/components/Header";
import PolicyPage from "@/components/PolicyPage";

export const metadata: Metadata = {
  title: "Store privacy notice",
  description:
    "How Send247 Store uses customer information to process and deliver orders.",
  alternates: { canonical: "/shop/privacy" },
};

export default function PrivacyPage() {
  return (
    <>
      <Header />
      <PolicyPage
        eyebrow="Store information"
        title="Privacy notice"
        introduction="We use only the information needed to confirm products, take payment, deliver your order and provide support."
        sections={[
          {
            heading: "Information we collect",
            body: (
              <p>
                This includes your name, contact details, delivery address,
                order contents, delivery instructions, payment references and
                technical data needed for security and reliability.
              </p>
            ),
          },
          {
            heading: "How we use it",
            body: (
              <p>
                We use your information to provide quotes, prevent fraud,
                process orders, arrange courier delivery, send service updates,
                handle support and meet legal obligations.
              </p>
            ),
          },
          {
            heading: "Who receives it",
            body: (
              <p>
                Relevant details may be shared with payment providers, product
                retailers, Send247 couriers and service providers that help
                operate the store. They receive only what is necessary for their
                role.
              </p>
            ),
          },
          {
            heading: "Retention and rights",
            body: (
              <p>
                We retain records only as long as needed for order support,
                accounting, fraud prevention and legal requirements. You may
                contact us to ask about access, correction, deletion or other
                applicable data rights.
              </p>
            ),
          },
        ]}
      />
      <Footer />
    </>
  );
}
