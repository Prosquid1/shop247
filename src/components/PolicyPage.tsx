import Link from "next/link";

type PolicySection = {
  heading: string;
  body: React.ReactNode;
};

export default function PolicyPage({
  eyebrow,
  title,
  introduction,
  sections,
}: {
  eyebrow: string;
  title: string;
  introduction: string;
  sections: PolicySection[];
}) {
  return (
    <main className="policy-page">
      <header className="policy-hero">
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p>{introduction}</p>
      </header>
      <div className="policy-content">
        {sections.map((section) => (
          <section key={section.heading}>
            <h2>{section.heading}</h2>
            <div>{section.body}</div>
          </section>
        ))}
        <p className="policy-contact">
          Need help? Email <a href="mailto:help@send247.uk">help@send247.uk</a>.
        </p>
        <Link href="/" className="primary-link">
          Return to shop
        </Link>
      </div>
    </main>
  );
}
