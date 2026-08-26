import { checkAnthropicInventory } from "../anthropic-inventory";
import type { AvailabilityProvider } from "./types";

export const anthropicAvailabilityProvider: AvailabilityProvider = {
  async checkAvailability({ product, source, store, postcode }) {
    return checkAnthropicInventory({
      product,
      source,
      store,
      postcode,
    });
  },
};
