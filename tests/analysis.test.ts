import { describe, expect, it } from "vitest";
import { SKU_CATALOG } from "../src/config.js";
import { reconstructInventory, validateEvent } from "../src/inventory.js";
import {
  allocateReorderBudget,
  calculateDailySalesRate,
  calculateStockoutRisk,
} from "../src/analysis.js";
import type {
  InventoryEvent,
  InventoryState,
  SkuAnalysis,
} from "../src/types.js";

describe("Event validation", () => {
  it("skips malformed quantity without crashing", () => {
    const result = validateEvent({
      sku: "SKU-102",
      channel: "amazon",
      type: "sale",
      quantity: "N/A",
      timestamp: "2026-08-18T09:00:00Z",
    });

    expect(result.valid).toBe(false);
  });

  it("skips malformed timestamp without crashing", () => {
    const result = validateEvent({
      sku: "SKU-104",
      channel: "shopify",
      type: "sale",
      quantity: 9,
      timestamp: "not-a-date",
    });

    expect(result.valid).toBe(false);
  });
});

describe("Stockout risk", () => {
  it("does not flag a SKU with plenty of stock", () => {
    const inventory: InventoryState[] = [
      {
        sku: "SKU-102",
        currentStock: 500,
        latestSnapshotTimestamp: "2026-08-26T23:00:00Z",
      },
    ];

    const salesRates = new Map([["SKU-102", 1.6]]);

    const result = calculateStockoutRisk(
      inventory,
      salesRates,
      SKU_CATALOG,
      14,
    );

    expect(result[0].atRisk).toBe(false);

    expect(result[0].daysOfStockRemaining).toBeCloseTo(312.5);

    expect(result[0].recommendedReorderQuantity).toBe(0);
  });
});

it("flags a SKU that will run out before lead time", () => {
  const inventory: InventoryState[] = [
    {
      sku: "SKU-101",
      currentStock: 80,
      latestSnapshotTimestamp: "2026-08-26T23:00:00Z",
    },
  ];

  const salesRates = new Map([["SKU-101", 10]]);

  const result = calculateStockoutRisk(inventory, salesRates, SKU_CATALOG, 14);

  expect(result[0].atRisk).toBe(true);

  expect(result[0].daysOfStockRemaining).toBe(8);

  expect(result[0].recommendedReorderQuantity).toBe(60);

  expect(result[0].recommendedReorderCost).toBe(12_000);
});

it("does not flag a SKU with no observed sales", () => {
  const inventory: InventoryState[] = [
    {
      sku: "SKU-102",
      currentStock: 500,
      latestSnapshotTimestamp: "2026-08-26T23:00:00Z",
    },
  ];

  const salesRates = new Map<string, number>();

  const result = calculateStockoutRisk(inventory, salesRates, SKU_CATALOG, 14);

  expect(result[0].daysOfStockRemaining).toBeNull();

  expect(result[0].atRisk).toBe(false);

  expect(result[0].recommendedReorderQuantity).toBe(0);
});

describe("Inventory reconstruction", () => {
  it("uses the latest snapshot as the starting point", () => {
    const events: InventoryEvent[] = [
      {
        sku: "SKU-101",
        channel: "shopify",
        type: "stock_snapshot",
        quantity: 380,
        timestamp: "2026-07-27T23:00:00Z",
      },
      {
        sku: "SKU-101",
        channel: "shopify",
        type: "sale",
        quantity: 30,
        timestamp: "2026-07-30T09:00:00Z",
      },
      {
        sku: "SKU-101",
        channel: "shopify",
        type: "stock_snapshot",
        quantity: 280,
        timestamp: "2026-08-06T23:00:00Z",
      },
      {
        sku: "SKU-101",
        channel: "shopify",
        type: "sale",
        quantity: 30,
        timestamp: "2026-08-08T09:00:00Z",
      },
    ];

    const result = reconstructInventory(events, SKU_CATALOG);

    expect(result[0].currentStock).toBe(250);
  });
});

it("applies returns and restocks after the latest snapshot", () => {
  const events: InventoryEvent[] = [
    {
      sku: "SKU-101",
      channel: "shopify",
      type: "stock_snapshot",
      quantity: 100,
      timestamp: "2026-08-20T00:00:00Z",
    },
    {
      sku: "SKU-101",
      channel: "shopify",
      type: "sale",
      quantity: 20,
      timestamp: "2026-08-21T00:00:00Z",
    },
    {
      sku: "SKU-101",
      channel: "shopify",
      type: "return",
      quantity: 5,
      timestamp: "2026-08-22T00:00:00Z",
    },
    {
      sku: "SKU-101",
      channel: "shopify",
      type: "restock",
      quantity: 30,
      timestamp: "2026-08-23T00:00:00Z",
    },
  ];

  const result = reconstructInventory(events, SKU_CATALOG);

  expect(result[0].currentStock).toBe(115);
});

describe("Sales velocity", () => {
  it("calculates average daily sales over the lookback window", () => {
    const events: InventoryEvent[] = [
      {
        sku: "SKU-101",
        channel: "shopify",
        type: "sale",
        quantity: 30,
        timestamp: "2026-08-10T00:00:00Z",
      },
      {
        sku: "SKU-101",
        channel: "shopify",
        type: "sale",
        quantity: 30,
        timestamp: "2026-08-20T00:00:00Z",
      },
      {
        sku: "SKU-101",
        channel: "shopify",
        type: "sale",
        quantity: 30,
        timestamp: "2026-08-26T00:00:00Z",
      },
    ];

    const result = calculateDailySalesRate(
      events,
      new Date("2026-08-27T00:00:00Z"),
      30,
    );

    expect(result.get("SKU-101")).toBe(3);
  });
});

it("ignores sales outside the lookback window", () => {
  const events: InventoryEvent[] = [
    {
      sku: "SKU-101",
      channel: "shopify",
      type: "sale",
      quantity: 1_000,
      timestamp: "2026-01-01T00:00:00Z",
    },
    {
      sku: "SKU-101",
      channel: "shopify",
      type: "sale",
      quantity: 30,
      timestamp: "2026-08-20T00:00:00Z",
    },
  ];

  const result = calculateDailySalesRate(
    events,
    new Date("2026-08-27T00:00:00Z"),
    30,
  );

  expect(result.get("SKU-101")).toBe(1);
});

describe("Reorder budget allocation", () => {
  it("does not exceed the weekly budget", () => {
    const analysis: SkuAnalysis[] = [
      {
        sku: "SKU-101",
        currentStock: 80,
        dailySalesRate: 10,
        daysOfStockRemaining: 8,
        atRisk: true,
        recommendedReorderQuantity: 60,
        recommendedReorderCost: 12_000,
        priorityScore: 1.75,
        recommendReorder: false,
        reorderQuantity: 0,
        reorderCost: 0,
      },
      {
        sku: "SKU-104",
        currentStock: 20,
        dailySalesRate: 3,
        daysOfStockRemaining: 6.67,
        atRisk: true,
        recommendedReorderQuantity: 22,
        recommendedReorderCost: 11_000,
        priorityScore: 2.1,
        recommendReorder: false,
        reorderQuantity: 0,
        reorderCost: 0,
      },
    ];

    const result = allocateReorderBudget(analysis, SKU_CATALOG, 20_000);

    const totalCost = result.reduce((sum, item) => sum + item.reorderCost, 0);

    expect(totalCost).toBeLessThanOrEqual(20_000);

    expect(totalCost).toBe(20_000);
  });
});

it("funds the more urgent SKU first", () => {
  const analysis: SkuAnalysis[] = [
    {
      sku: "SKU-101",
      currentStock: 80,
      dailySalesRate: 10,
      daysOfStockRemaining: 8,
      atRisk: true,
      recommendedReorderQuantity: 60,
      recommendedReorderCost: 12_000,
      priorityScore: 1.75,
      recommendReorder: false,
      reorderQuantity: 0,
      reorderCost: 0,
    },
    {
      sku: "SKU-104",
      currentStock: 20,
      dailySalesRate: 3,
      daysOfStockRemaining: 6.67,
      atRisk: true,
      recommendedReorderQuantity: 22,
      recommendedReorderCost: 11_000,
      priorityScore: 2.1,
      recommendReorder: false,
      reorderQuantity: 0,
      reorderCost: 0,
    },
  ];

  const result = allocateReorderBudget(analysis, SKU_CATALOG, 20_000);

  const sku101 = result.find((item) => item.sku === "SKU-101");

  const sku104 = result.find((item) => item.sku === "SKU-104");

  expect(sku104?.reorderQuantity).toBe(22);
  expect(sku104?.reorderCost).toBe(11_000);

  expect(sku101?.reorderQuantity).toBe(45);
  expect(sku101?.reorderCost).toBe(9_000);
});
