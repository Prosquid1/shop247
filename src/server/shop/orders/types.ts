import type { QuoteSnapshot } from "../quote";

export type ShopOrderStatus = "payment_required" | "paid" | "cancelled";

export type ShopPaymentStatus = "payment_required" | "paid" | "failed";

export type ShopOrderCustomer = {
  name: string;
  phone: string;
  email?: string;
};

export type ShopOrderDelivery = {
  addressLine1: string;
  postcode: string;
  note?: string;
  lat: number;
  lng: number;
};

export type ShopOrderItem = {
  slug: string;
  quantity: number;
  productId: string;
  productName: string;
  unitPricePence: number;
};

export type PrivateFulfilmentItem = {
  productId: string;
  quantity: number;
  source: {
    storeId: string;
    branchId: string;
    retailerProductId: string;
  } | null;
};

export type ShopOrder = {
  id: string;
  accessTokenHash: string;
  idempotencyKey: string;
  status: ShopOrderStatus;
  paymentStatus: ShopPaymentStatus;
  customer: ShopOrderCustomer;
  delivery: ShopOrderDelivery;
  items: ShopOrderItem[];
  privateFulfilment: PrivateFulfilmentItem[];
  quoteSnapshot: QuoteSnapshot;
  totalPence: number;
  currency: "gbp";
  failureReason?: string;
  createdAt: string;
  updatedAt: string;
};

export type CreateShopOrder = Omit<
  ShopOrder,
  "failureReason" | "createdAt" | "updatedAt"
>;

export type ShopOrderPatch = Partial<
  Pick<ShopOrder, "status" | "paymentStatus" | "failureReason">
>;
