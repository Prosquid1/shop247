import Image from "next/image";
import Link from "next/link";

export default function Footer() {
  return (
    <footer className="site-footer">
      <div>
        <Link href="/" className="brand" aria-label="Send247 Store home">
          <Image
            src="/send247-logo-new.webp"
            alt="Send247"
            width={153}
            height={30}
            className="brand-logo"
          />
          <span>Store</span>
        </Link>
        <p>Selected products delivered across London in around two hours.</p>
      </div>
      <nav aria-label="Store information">
        <Link href="/shop/london">London coverage</Link>
        <Link href="/shop/returns">Returns</Link>
        <Link href="/shop/terms">Terms</Link>
        <Link href="/shop/privacy">Privacy</Link>
        <a href="mailto:help@send247.uk">Support</a>
      </nav>
    </footer>
  );
}
