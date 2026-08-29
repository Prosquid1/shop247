import type { Product } from "./schema";

type ProductCandidate = {
  retailerProductId: string;
  slug: string;
  name: string;
  category: string;
  summary: string;
  pricePence: number;
  packageSize: Product["packageSize"];
  ratingAverage?: number;
  ratingCount?: number;
  lastPulledAt?: string;
};

const LAST_GOOGLE_SHOPPING_PULL = "2026-08-27T00:00:00.000Z";

const candidates: ProductCandidate[] = [
  { retailerProductId: "7616497", slug: "sony-wh-1000xm6-black", name: "Sony WH-1000XM6 Headphones", category: "Premium Audio", summary: "Flagship noise-cancelling headphones for travel and focused work.", pricePence: 34999, packageSize: "m" },
  { retailerProductId: "4190538", slug: "apple-airpods-max-blue", name: "Apple AirPods Max", category: "Premium Audio", summary: "Premium over-ear Apple headphones with spatial audio.", pricePence: 49800, packageSize: "m" },
  { retailerProductId: "8765880", slug: "apple-iphone-17-pro-256gb", name: "Apple iPhone 17 Pro 256GB", category: "Phones", summary: "Current flagship iPhone ready for fast London delivery.", pricePence: 99900, packageSize: "s", ratingAverage: 4.5, ratingCount: 13000, lastPulledAt: LAST_GOOGLE_SHOPPING_PULL },
  { retailerProductId: "8766700", slug: "apple-iphone-17-pro-max", name: "Apple iPhone 17 Pro Max", category: "Phones", summary: "Large-screen flagship iPhone for same-day replacement and gifting.", pricePence: 109900, packageSize: "s", ratingAverage: 4.4, ratingCount: 23000, lastPulledAt: LAST_GOOGLE_SHOPPING_PULL },
  { retailerProductId: "8766281", slug: "apple-iphone-15-128gb", name: "Apple iPhone 15 128GB", category: "Phones", summary: "Popular everyday iPhone model with strong demand.", pricePence: 59900, packageSize: "s", ratingAverage: 4.7, ratingCount: 23000, lastPulledAt: LAST_GOOGLE_SHOPPING_PULL },
  { retailerProductId: "8765213", slug: "apple-iphone-16-plus-128gb", name: "Apple iPhone 16 Plus 128GB", category: "Phones", summary: "Large-screen iPhone for urgent London replacement orders.", pricePence: 79900, packageSize: "s", ratingAverage: 4.6, ratingCount: 4600, lastPulledAt: LAST_GOOGLE_SHOPPING_PULL },
  { retailerProductId: "8765361", slug: "apple-iphone-16-plus-256gb", name: "Apple iPhone 16 Plus 256GB", category: "Phones", summary: "Higher-storage iPhone for fast-moving premium phone demand.", pricePence: 89900, packageSize: "s", ratingAverage: 4.6, ratingCount: 4600, lastPulledAt: LAST_GOOGLE_SHOPPING_PULL },
  { retailerProductId: "7822157", slug: "samsung-galaxy-tab-a11-plus-128gb", name: "Samsung Galaxy Tab A11+ 128GB", category: "Tablets", summary: "In-demand Android tablet for work, school and entertainment.", pricePence: 24900, packageSize: "m", ratingAverage: 4.7, ratingCount: 1500, lastPulledAt: LAST_GOOGLE_SHOPPING_PULL },
  { retailerProductId: "7726844", slug: "playstation-5-disc-slim", name: "PlayStation 5 Disc Slim", category: "Gaming", summary: "Current-generation PlayStation console with a disc drive.", pricePence: 56999, packageSize: "l" },
  { retailerProductId: "7726851", slug: "playstation-5-digital-slim", name: "PlayStation 5 Digital Slim", category: "Gaming", summary: "Slim all-digital PS5 console for downloaded games.", pricePence: 51999, packageSize: "l" },
  { retailerProductId: "7624867", slug: "nintendo-switch-2-black", name: "Nintendo Switch 2", category: "Gaming", summary: "Nintendo's latest hybrid console for home and portable play.", pricePence: 38000, packageSize: "m", ratingAverage: 4.7, ratingCount: 12000, lastPulledAt: LAST_GOOGLE_SHOPPING_PULL },
  { retailerProductId: "4881139", slug: "xbox-series-x-1tb", name: "Xbox Series X 1TB", category: "Gaming", summary: "Microsoft's high-performance 4K console with a 1TB SSD.", pricePence: 49999, packageSize: "l" },
  { retailerProductId: "5812657", slug: "xbox-series-s-console", name: "Microsoft Xbox Series S", category: "Gaming", summary: "Fast-moving compact Xbox console for same-day gaming orders.", pricePence: 42999, packageSize: "l", ratingAverage: 4.6, ratingCount: 20000, lastPulledAt: LAST_GOOGLE_SHOPPING_PULL },
  { retailerProductId: "1235953", slug: "xbox-series-s-1tb", name: "Microsoft Xbox Series S 1TB", category: "Gaming", summary: "Higher-storage Xbox Series S console for digital games.", pricePence: 51999, packageSize: "l", ratingAverage: 4.8, ratingCount: 324, lastPulledAt: LAST_GOOGLE_SHOPPING_PULL },
  { retailerProductId: "9539345", slug: "xbox-series-x-console", name: "Microsoft Xbox Series X Console", category: "Gaming", summary: "Premium Xbox console with strong review demand.", pricePence: 66999, packageSize: "l", ratingAverage: 4.8, ratingCount: 6600, lastPulledAt: LAST_GOOGLE_SHOPPING_PULL },
  { retailerProductId: "8916921", slug: "apple-watch-series-11-46mm", name: "Apple Watch Series 11 GPS 46mm", category: "Wearables", summary: "Large-screen Apple smartwatch for health, fitness and calls.", pricePence: 39900, packageSize: "s" },
  { retailerProductId: "8916529", slug: "apple-watch-series-11-cellular-42mm", name: "Apple Watch Series 11 Cellular 42mm", category: "Wearables", summary: "Cellular Apple smartwatch with health and fitness tracking.", pricePence: 46900, packageSize: "s" },
  { retailerProductId: "7700286", slug: "samsung-galaxy-watch-ultra-2025", name: "Samsung Galaxy Watch Ultra", category: "Wearables", summary: "Rugged premium smartwatch with GPS and health tracking.", pricePence: 25900, packageSize: "s" },
  { retailerProductId: "7700262", slug: "samsung-galaxy-watch8-classic", name: "Samsung Galaxy Watch8 Classic", category: "Wearables", summary: "Popular premium Samsung smartwatch with classic styling.", pricePence: 35920, packageSize: "s", ratingAverage: 4.6, ratingCount: 9300, lastPulledAt: LAST_GOOGLE_SHOPPING_PULL },
  { retailerProductId: "7465583", slug: "apple-ipad-air-11-512gb", name: "Apple iPad Air 11-inch 512GB", category: "Tablets", summary: "Powerful, portable iPad Air with generous storage.", pricePence: 71920, packageSize: "m" },
  { retailerProductId: "8912183", slug: "apple-macbook-air-m4-512gb", name: "Apple MacBook Air M4 512GB", category: "Laptops", summary: "Thin M4 MacBook Air for mobile work and creative projects.", pricePence: 97900, packageSize: "m" },
  { retailerProductId: "8761310", slug: "apple-ipad-a16-128gb", name: "Apple iPad 11-inch A16 128GB", category: "Tablets", summary: "Versatile everyday iPad for entertainment, study and work.", pricePence: 42900, packageSize: "m" },
  { retailerProductId: "8761341", slug: "apple-ipad-a16-cellular-128gb", name: "Apple iPad A16 Cellular 128GB", category: "Tablets", summary: "Cellular 11-inch iPad for connected work away from Wi-Fi.", pricePence: 57900, packageSize: "m" },
  { retailerProductId: "7331806", slug: "samsung-tab-s10-fe-128gb", name: "Samsung Galaxy Tab S10 FE 128GB", category: "Tablets", summary: "Creative Android tablet with an included S Pen.", pricePence: 49900, packageSize: "m" },
  { retailerProductId: "7331813", slug: "samsung-tab-s10-fe-256gb", name: "Samsung Galaxy Tab S10 FE 256GB", category: "Tablets", summary: "Higher-capacity Galaxy tablet with S Pen support.", pricePence: 59900, packageSize: "m" },
  { retailerProductId: "7331820", slug: "samsung-tab-s10-fe-plus-128gb", name: "Samsung Galaxy Tab S10 FE+ 128GB", category: "Tablets", summary: "Large 13.1-inch Android tablet for work and creativity.", pricePence: 54900, packageSize: "m" },
  { retailerProductId: "7331837", slug: "samsung-tab-s10-fe-plus-256gb", name: "Samsung Galaxy Tab S10 FE+ 256GB", category: "Tablets", summary: "Large-screen Galaxy tablet with 256GB storage.", pricePence: 62900, packageSize: "m" },
  { retailerProductId: "4013440", slug: "gopro-hero13-black", name: "GoPro HERO13 Black", category: "Cameras", summary: "Compact flagship action camera for travel and sport.", pricePence: 32999, packageSize: "s" },
  { retailerProductId: "4197971", slug: "gopro-hero13-creator-edition", name: "GoPro HERO13 Creator Edition", category: "Cameras", summary: "Creator-focused GoPro bundle for mobile production.", pricePence: 49999, packageSize: "m" },
  { retailerProductId: "8926588", slug: "dji-osmo-pocket-3", name: "DJI Osmo Pocket 3", category: "Cameras", summary: "Pocket-sized stabilised camera for smooth 4K video.", pricePence: 30900, packageSize: "s" },
  { retailerProductId: "3424559", slug: "dji-osmo-pocket-3-creator-combo", name: "DJI Osmo Pocket 3 Creator Combo", category: "Cameras", summary: "Complete pocket camera bundle for creators and travel.", pricePence: 49900, packageSize: "m" },
  { retailerProductId: "2650788", slug: "canon-eos-r50-kit", name: "Canon EOS R50 Camera Kit", category: "Cameras", summary: "Compact mirrorless camera with an 18-45mm lens.", pricePence: 75999, packageSize: "m" },
  { retailerProductId: "4746188", slug: "meta-quest-3-512gb", name: "Meta Quest 3 512GB", category: "Gaming", summary: "Standalone mixed-reality headset with 512GB storage.", pricePence: 46999, packageSize: "m" },
  { retailerProductId: "4079604", slug: "meta-quest-3s-headset", name: "Meta Quest 3S Headset", category: "Gaming", summary: "Fast-moving mixed-reality headset for entertainment and gifting.", pricePence: 31999, packageSize: "m", ratingAverage: 4.5, ratingCount: 12000, lastPulledAt: LAST_GOOGLE_SHOPPING_PULL },
  { retailerProductId: "9528954", slug: "meta-fury-ai-glasses", name: "Meta Fury AI Glasses", category: "Wearables", summary: "Trending AI smart glasses for hands-free capture and audio.", pricePence: 26900, packageSize: "s", ratingAverage: 4.1, ratingCount: 29, lastPulledAt: LAST_GOOGLE_SHOPPING_PULL },
  { retailerProductId: "7731200", slug: "dyson-airwrap-origin", name: "Dyson Airwrap Origin", category: "Beauty Tech", summary: "Premium multi-styler using controlled airflow rather than extreme heat.", pricePence: 39999, packageSize: "m" },
  { retailerProductId: "8396819", slug: "dyson-supersonic-nural", name: "Dyson Supersonic Nural Hair Dryer", category: "Beauty Tech", summary: "Intelligent premium hair dryer with scalp protection.", pricePence: 32999, packageSize: "m" },
  { retailerProductId: "7719806", slug: "shark-flexstyle-5-in-1", name: "Shark FlexStyle 5-in-1", category: "Beauty Tech", summary: "Versatile air styler and dryer with five attachments.", pricePence: 22999, packageSize: "m" },
  { retailerProductId: "7761768", slug: "shark-flexstyle-glacial-blue", name: "Shark FlexStyle 6-in-1 Glacial Blue", category: "Beauty Tech", summary: "Limited-edition six-piece styling and drying system.", pricePence: 32999, packageSize: "m" },
  { retailerProductId: "4725666", slug: "dyson-v15-detect-absolute", name: "Dyson V15 Detect Absolute", category: "Home Tech", summary: "Powerful cordless vacuum with illuminated dust detection.", pricePence: 64999, packageSize: "xl" },
  { retailerProductId: "8775399", slug: "dyson-v15-detect-submarine", name: "Dyson V15 Detect Submarine", category: "Home Tech", summary: "Premium wet-and-dry cordless cleaning system.", pricePence: 74999, packageSize: "xl" },
  { retailerProductId: "3180343", slug: "sonos-move-2-black", name: "Sonos Move 2", category: "Premium Audio", summary: "Portable Sonos speaker with Wi-Fi, Bluetooth and long battery life.", pricePence: 34900, packageSize: "l" },
  { retailerProductId: "7761287", slug: "sage-barista-express-impress", name: "Sage Barista Express Impress", category: "Kitchen Tech", summary: "Assisted manual espresso machine with an integrated grinder.", pricePence: 59995, packageSize: "xl" },
  { retailerProductId: "1933877", slug: "sage-barista-pro", name: "Sage Barista Pro", category: "Kitchen Tech", summary: "Fast-heating espresso machine with grinder and guided controls.", pricePence: 72995, packageSize: "xl" }
];

// Send247 only exposes four generic parcel categories (Documents, Other,
// Food, Returns) — general retail merchandise maps to "Other".
const PACKAGE_CATEGORY_ID = "7e100416-a6c1-4df4-a63e-7731afa78b94";

function deliveryFeePence(packageSize: Product["packageSize"]) {
  return { s: 600, m: 700, l: 900, xl: 1200 }[packageSize];
}

export const sourcedProducts: Product[] = candidates.map((candidate) => {
  const productUrl = `https://www.argos.co.uk/product/${candidate.retailerProductId}`;
  const imageUrl = `https://media.4rgos.it/s/Argos/${candidate.retailerProductId}_R_SET?$Main768$=&h=720&w=720`;

  return {
    id: candidate.slug,
    slug: candidate.slug,
    name: candidate.name,
    category: candidate.category,
    summary: candidate.summary,
    description: `${candidate.summary} The retailer product page is retained so price and London pickup availability can be checked before checkout.`,
    image: imageUrl,
    ratingAverage: candidate.ratingAverage,
    ratingCount: candidate.ratingCount,
    lastPulledAt: candidate.lastPulledAt,
    active: true,
    defaultPricePence: candidate.pricePence,
    deliveryFeePence: deliveryFeePence(candidate.packageSize),
    packageSize: candidate.packageSize,
    packageCategoryId: PACKAGE_CATEGORY_ID,
    sources: [
      {
        storeId: "argos",
        branchIds: [],
        retailerProductId: candidate.retailerProductId,
        productUrl,
        imageUrl,
        ratingAverage: candidate.ratingAverage,
        ratingCount: candidate.ratingCount,
        lastPulledAt: candidate.lastPulledAt,
        priority: 1,
        enabled: true,
      },
    ],
  };
});
