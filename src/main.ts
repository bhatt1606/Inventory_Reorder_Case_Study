import { readFile } from "node:fs/promises";
import type { InventoryEvent } from "./types.js";
import { validateEvent, reconstructInventory } from "./inventory.js";
import {
  REORDER_LEAD_TIME_DAYS,
  SALES_LOOKBACK_DAYS,
  SKU_CATALOG,
  WEEKLY_REORDER_BUDGET,
} from "./config.js";
import {
  calculateDailySalesRate,
  calculateStockoutRisk,
  allocateReorderBudget,
} from "./analysis.js";

async function main(): Promise<void> {
  const file = await readFile("data/inventory_events.json", "utf-8");

  const rawEvents: unknown = JSON.parse(file);

  if (!Array.isArray(rawEvents)) {
    throw new Error("inventory_events.json must contain an array");
  }

  const validEvents: InventoryEvent[] = [];

  let skippedEvents = 0;

  for (const rawEvent of rawEvents) {
    const result = validateEvent(rawEvent);

    if (!result.valid || !result.event) {
      skippedEvents++;
      continue;
    }

    validEvents.push(result.event);
  }

  const asOfDate = new Date(
    Math.max(...validEvents.map((event) => Date.parse(event.timestamp))),
  );

  const inventory = reconstructInventory(validEvents, SKU_CATALOG);

  const salesRates = calculateDailySalesRate(
    validEvents,
    asOfDate,
    SALES_LOOKBACK_DAYS,
  );

  const riskAnalysis = calculateStockoutRisk(
    inventory,
    salesRates,
    SKU_CATALOG,
    REORDER_LEAD_TIME_DAYS,
  );

  const recommendations = allocateReorderBudget(
    riskAnalysis,
    SKU_CATALOG,
    WEEKLY_REORDER_BUDGET,
  );

  const output = recommendations.map((item) => ({
    sku: item.sku,
    at_risk: item.atRisk,
    current_stock: item.currentStock,
    daily_sales_rate: round(item.dailySalesRate),
    days_of_stock_remaining:
      item.daysOfStockRemaining === null
        ? null
        : round(item.daysOfStockRemaining),
    priority_score:
      item.priorityScore === null ? null : round(item.priorityScore),
    recommended_reorder_quantity: item.recommendedReorderQuantity,
    recommended_reorder_cost: item.recommendedReorderCost,
    recommend_reorder: item.recommendReorder,
    reorder_quantity: item.reorderQuantity,
    reorder_cost: item.reorderCost,
  }));

  console.log(JSON.stringify(output, null, 2));

  console.error(`Skipped malformed events: ${skippedEvents}`);
}

function round(value: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

main().catch((error) => {
  console.error("Failed to process inventory:", error);
  process.exit(1);
});
