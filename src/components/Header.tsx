import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { MapPin, Phone } from "lucide-react";

import CartButton from "./CartButton";

export default function Header({ actions }: { actions?: ReactNode }) {
  return (
    <header className="store-header">
      <div className="store-promo-bar">
        <a href="tel:+441234567890">
          <Phone size={14} />
          +44 1234 567890
        </a>
        <p>
          Delivered in 2 hours on selected London products <span>|</span>{" "}
          <Link href="/">Shop now</Link>
        </p>
        <span className="store-location">
          <MapPin size={14} />
          London
        </span>
      </div>

      <div className="site-header">
        <Link href="/" className="brand" aria-label="Send247 Store">
          <Image
            src="/send247-logo-new.webp"
            alt="Send247"
            width={153}
            height={30}
            className="brand-logo"
          />
          <span>Store</span>
        </Link>
        <nav className="nav-links" aria-label="Primary navigation">
          <Link href="/">Categories</Link>
          <Link href="/shop/london">Delivery</Link>
          <Link href="/shop/returns">Returns</Link>
          <a href="mailto:help@send247.uk">Support</a>
        </nav>
        <div className="header-actions">{actions ?? <CartButton />}</div>
      </div>
    </header>
  );
}
