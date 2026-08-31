import type { SkuConfig } from "./types.js";

export const REORDER_LEAD_TIME_DAYS = 14;

export const WEEKLY_REORDER_BUDGET = 20000;

export const SALES_LOOKBACK_DAYS = 30;

export const SKU_CATALOG: Record<string, SkuConfig> = {
  "SKU-101": {
    sku: "SKU-101",
    primaryChannel: "shopify",
    unitCost: 200,
  },

  "SKU-102": {
    sku: "SKU-102",
    primaryChannel: "amazon",
    unitCost: 150,
  },

  "SKU-103": {
    sku: "SKU-103",
    primaryChannel: "flipkart",
    unitCost: 80,
  },

  "SKU-104": {
    sku: "SKU-104",
    primaryChannel: "shopify",
    unitCost: 500,
  },
};
