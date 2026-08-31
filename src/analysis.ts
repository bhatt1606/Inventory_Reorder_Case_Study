import type {
  InventoryEvent,
  InventoryState,
  SkuAnalysis,
  SkuConfig,
} from "./types.js";

export function calculateDailySalesRate(
  events: InventoryEvent[],
  asOfDate: Date,
  lookbackDays: number,
): Map<string, number> {
  const salesBySku = new Map<string, number>();

  const windowStart = asOfDate.getTime() - lookbackDays * 24 * 60 * 60 * 1000;

  for (const event of events) {
    if (event.type !== "sale") {
      continue;
    }

    const timestamp = Date.parse(event.timestamp);

    if (timestamp < windowStart || timestamp > asOfDate.getTime()) {
      continue;
    }

    const current = salesBySku.get(event.sku) ?? 0;

    salesBySku.set(event.sku, current + event.quantity);
  }

  const result = new Map<string, number>();

  for (const [sku, totalSales] of salesBySku) {
    result.set(sku, totalSales / lookbackDays);
  }

  return result;
}

export function calculateStockoutRisk(
  inventory: InventoryState[],
  dailySalesRates: Map<string, number>,
  skuCatalog: Record<string, SkuConfig>,
  leadTimeDays: number,
): SkuAnalysis[] {
  return inventory.map((item) => {
    const dailySalesRate = dailySalesRates.get(item.sku) ?? 0;

    const config = skuCatalog[item.sku];

    const daysOfStockRemaining =
      dailySalesRate > 0 ? item.currentStock / dailySalesRate : null;

    const atRisk =
      daysOfStockRemaining !== null && daysOfStockRemaining < leadTimeDays;

    const leadTimeDemand = dailySalesRate * leadTimeDays;

    const recommendedReorderQuantity = atRisk
      ? Math.ceil(Math.max(0, leadTimeDemand - item.currentStock))
      : 0;

    const recommendedReorderCost = recommendedReorderQuantity * config.unitCost;

    const priorityScore =
      atRisk && daysOfStockRemaining !== null
        ? leadTimeDays / daysOfStockRemaining
        : null;

    return {
      sku: item.sku,
      currentStock: item.currentStock,
      dailySalesRate,
      daysOfStockRemaining,
      atRisk,
      priorityScore,
      recommendedReorderQuantity,
      recommendedReorderCost,
      recommendReorder: false,
      reorderQuantity: 0,
      reorderCost: 0,
    };
  });
}

export function allocateReorderBudget(
  analysis: SkuAnalysis[],
  skuCatalog: Record<string, SkuConfig>,
  budget: number,
): SkuAnalysis[] {
  const result = analysis.map((item) => ({
    ...item,
    recommendReorder: false,
    reorderQuantity: 0,
    reorderCost: 0,
  }));

  const resultBySku = new Map(result.map((item) => [item.sku, item]));

  const atRisk = [...result]
    .filter((item) => item.atRisk)
    .sort((a, b) => (b.priorityScore ?? 0) - (a.priorityScore ?? 0));

  let remainingBudget = budget;

  for (const item of atRisk) {
    const config = skuCatalog[item.sku];

    const affordableQuantity = Math.floor(remainingBudget / config.unitCost);

    const reorderQuantity = Math.min(
      item.recommendedReorderQuantity,
      affordableQuantity,
    );

    if (reorderQuantity <= 0) {
      continue;
    }

    const reorderCost = reorderQuantity * config.unitCost;

    const target = resultBySku.get(item.sku);

    if (!target) {
      continue;
    }

    target.recommendReorder = true;
    target.reorderQuantity = reorderQuantity;
    target.reorderCost = reorderCost;

    remainingBudget -= reorderCost;
  }

  return result;
}
