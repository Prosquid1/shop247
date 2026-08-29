export const MIN_PRODUCT_PRICE_PENCE = 20_000;

export function meetsMinimumProductPrice(pricePence: number) {
  return (
    Number.isInteger(pricePence) && pricePence >= MIN_PRODUCT_PRICE_PENCE
  );
}
