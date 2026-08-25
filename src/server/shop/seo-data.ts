export const londonAreas = [
  {
    slug: "central-london",
    name: "Central London",
    postcodes: "W1, WC1, WC2, EC1, EC2, EC3 and EC4",
    description:
      "Urgent essentials, gifts and technology delivered across the West End, City of London and nearby central districts.",
  },
  {
    slug: "canary-wharf",
    name: "Canary Wharf",
    postcodes: "E14",
    description:
      "Two-hour product delivery for Canary Wharf offices, apartments, hotels and the Isle of Dogs.",
  },
  {
    slug: "shoreditch",
    name: "Shoreditch",
    postcodes: "E1 and EC2",
    description:
      "Same-day delivery of selected technology, gifts and everyday essentials throughout Shoreditch and nearby East London.",
  },
  {
    slug: "southwark",
    name: "Southwark",
    postcodes: "SE1, SE5, SE15 and SE16",
    description:
      "Fast product delivery around London Bridge, Borough, Bermondsey, Peckham and the wider Southwark area.",
  },
  {
    slug: "greenwich",
    name: "Greenwich",
    postcodes: "SE7, SE8, SE9, SE10 and SE18",
    description:
      "Selected products delivered to homes and workplaces across Greenwich, Woolwich and nearby neighbourhoods.",
  },
  {
    slug: "hackney",
    name: "Hackney",
    postcodes: "E5, E8, E9 and N16",
    description:
      "Two-hour delivery for urgent purchases and last-minute gifts across Hackney, Dalston and London Fields.",
  },
  {
    slug: "westminster",
    name: "Westminster",
    postcodes: "W1, W2, SW1 and NW1",
    description:
      "Rapid delivery to Westminster homes, offices and hotels, subject to live stock and courier availability.",
  },
  {
    slug: "tower-hamlets",
    name: "Tower Hamlets",
    postcodes: "E1, E2, E3 and E14",
    description:
      "Curated products delivered across Whitechapel, Bethnal Green, Bow and Canary Wharf in around two hours.",
  },
] as const;

export function getLondonArea(slug: string) {
  return londonAreas.find((area) => area.slug === slug);
}

export function toCategorySlug(category: string) {
  return category.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}
