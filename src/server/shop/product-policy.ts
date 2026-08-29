export const MIN_PRODUCT_PRICE_PENCE = 0;

export function meetsMinimumProductPrice(pricePence: number) {
  return (
    Number.isInteger(pricePence) && pricePence >= MIN_PRODUCT_PRICE_PENCE
  );
}
