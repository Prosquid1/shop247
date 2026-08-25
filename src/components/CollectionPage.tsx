import Image from "next/image";
import Link from "next/link";

import { formatPounds } from "@/lib/shop/money";

type CollectionProduct = {
  slug: string;
  name: string;
  summary: string;
  image: string;
  defaultPricePence: number;
};

export default function CollectionPage({
  eyebrow,
  title,
  description,
  products,
}: {
  eyebrow: string;
  title: string;
  description: string;
  products: CollectionProduct[];
}) {
  return (
    <main className="collection-page">
      <section className="collection-hero">
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p>{description}</p>
        <Link href="/#products" className="primary-link">
          Shop products
        </Link>
      </section>
      <section className="collection-products">
        <h2>Selected for fast London delivery</h2>
        <div className="product-grid">
          {products.map((product) => (
            <article className="product-card" key={product.slug}>
              <div className="product-image-wrap">
                <Link href={`/shop/${product.slug}`} className="product-image">
                  <Image
                    src={product.image}
                    alt={product.name}
                    fill
                    sizes="(max-width: 800px) 100vw, 25vw"
                  />
                </Link>
              </div>
              <div className="product-card-body">
                <div className="product-title-row">
                  <h3>
                    <Link href={`/shop/${product.slug}`}>{product.name}</Link>
                  </h3>
                  <strong>{formatPounds(product.defaultPricePence)}</strong>
                </div>
                <p>{product.summary}</p>
                <div className="collection-product-price">
                  <strong>
                    From {formatPounds(product.defaultPricePence)}
                  </strong>
                  <span>Live price confirmed at checkout</span>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
