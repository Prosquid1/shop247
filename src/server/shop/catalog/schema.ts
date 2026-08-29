import { z } from "zod";

const imageAssetSchema = z.union([z.string().url(), z.string().regex(/^\/.+/)]);

export const storeSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  adapter: z.enum(["manual", "http-json"]),
  enabled: z.boolean(),
  availabilityEndpoint: z.string().url().optional(),
  authTokenEnv: z
    .string()
    .regex(/^[A-Z0-9_]+$/)
    .optional(),
  branches: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string().min(1),
      phoneNumber: z.string().min(7),
      street: z.string().min(3),
      city: z.string().min(2),
      state: z.string().min(2),
      country: z.string().min(2),
      postcode: z.string().min(2),
      lat: z.number(),
      lng: z.number(),
      pickupMinutes: z.number().int().positive(),
    }),
  ),
});

export const productSourceSchema = z.object({
  storeId: z.string().min(1),
  branchIds: z.array(z.string().min(1)),
  retailerProductId: z.string().min(1),
  productUrl: z.string().url(),
  imageUrl: imageAssetSchema,
  ratingAverage: z.number().min(0).max(5).optional(),
  ratingCount: z.number().int().nonnegative().optional(),
  lastPulledAt: z.string().datetime().optional(),
  priority: z.number().int().positive(),
  enabled: z.boolean(),
  manualInStock: z.boolean().optional(),
  manualPricePence: z.number().int().nonnegative().optional(),
});

export const productSchema = z.object({
  id: z.string().min(1),
  slug: z.string().min(1),
  name: z.string().min(1),
  category: z.string().min(1),
  summary: z.string().min(1),
  description: z.string().min(1),
  image: imageAssetSchema,
  ratingAverage: z.number().min(0).max(5).optional(),
  ratingCount: z.number().int().nonnegative().optional(),
  lastPulledAt: z.string().datetime().optional(),
  active: z.boolean(),
  defaultPricePence: z.number().int().nonnegative(),
  deliveryFeePence: z.number().int().nonnegative(),
  packageSize: z.enum(["s", "m", "l", "xl"]),
  packageCategoryId: z.string().min(1),
  sources: z.array(productSourceSchema).default([]),
});

export const catalogSchema = z.object({
  stores: z.array(storeSchema).default([]),
  products: z.array(productSchema),
});

export type Store = z.infer<typeof storeSchema>;
export type Product = z.infer<typeof productSchema>;
export type ProductSource = z.infer<typeof productSourceSchema>;
export type Catalog = z.infer<typeof catalogSchema>;
