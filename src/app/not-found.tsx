import Link from "next/link";

import Header from "@/components/Header";

export default function NotFound() {
  return (
    <>
      <Header />
      <main className="not-found-page">
        <p>Not found</p>
        <h1>This product is not available.</h1>
        <Link href="/" className="primary-link">
          Back to shop
        </Link>
      </main>
    </>
  );
}
