import Link from "next/link";

export default function OfflinePage() {
  return (
    <main className="offline-page">
      <p className="eyebrow">You are offline</p>
      <h1>Reconnect to confirm live stock and price.</h1>
      <p>
        We do not show saved availability because store stock and delivery
        pricing can change.
      </p>
      <Link href="/" className="primary-link">
        Try again
      </Link>
    </main>
  );
}
