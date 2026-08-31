import type {
  InventoryEvent,
  InventoryState,
  SkuConfig,
  ValidationResult,
} from "./types.js";

const EVENT_TYPES = new Set(["sale", "return", "restock", "stock_snapshot"]);

export function isKnownSku(
  sku: string,
  catalog: Record<string, SkuConfig>,
): boolean {
  return Boolean(catalog[sku]);
}

export function validateEvent(raw: unknown): ValidationResult {
  if (typeof raw !== "object" || raw === null) {
    return {
      valid: false,
      reason: "Event must be an object",
    };
  }

  const event = raw as Record<string, unknown>;

  if (typeof event.sku !== "string" || !event.sku.trim()) {
    return {
      valid: false,
      reason: "Invalid SKU",
    };
  }

  if (typeof event.channel !== "string" || !event.channel.trim()) {
    return {
      valid: false,
      reason: "Invalid channel",
    };
  }

  if (typeof event.type !== "string" || !EVENT_TYPES.has(event.type)) {
    return {
      valid: false,
      reason: "Invalid event type",
    };
  }

  if (
    typeof event.quantity !== "number" ||
    !Number.isFinite(event.quantity) ||
    event.quantity < 0
  ) {
    return {
      valid: false,
      reason: "Invalid quantity",
    };
  }

  if (
    typeof event.timestamp !== "string" ||
    Number.isNaN(Date.parse(event.timestamp))
  ) {
    return {
      valid: false,
      reason: "Invalid timestamp",
    };
  }

  return {
    valid: true,
    event: {
      sku: event.sku,
      channel: event.channel,
      type: event.type as InventoryEvent["type"],
      quantity: event.quantity,
      timestamp: event.timestamp,
    },
  };
}

export function reconstructInventory(
  events: InventoryEvent[],
  catalog: Record<string, SkuConfig>,
): InventoryState[] {
  const eventsBySku = new Map<string, InventoryEvent[]>();

  for (const event of events) {
    if (!isKnownSku(event.sku, catalog)) {
      continue;
    }

    const existing = eventsBySku.get(event.sku) ?? [];

    existing.push(event);
    eventsBySku.set(event.sku, existing);
  }

  const result: InventoryState[] = [];

  for (const sku of Object.keys(catalog)) {
    const skuEvents = eventsBySku.get(sku) ?? [];

    skuEvents.sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));

    let currentStock = 0;
    let latestSnapshotTimestamp: string | null = null;
    let snapshotIndex = -1;

    for (let i = skuEvents.length - 1; i >= 0; i--) {
      if (skuEvents[i].type === "stock_snapshot") {
        snapshotIndex = i;
        break;
      }
    }

    if (snapshotIndex >= 0) {
      currentStock = skuEvents[snapshotIndex].quantity;
      latestSnapshotTimestamp = skuEvents[snapshotIndex].timestamp;

      for (let i = snapshotIndex + 1; i < skuEvents.length; i++) {
        currentStock += inventoryDelta(skuEvents[i]);
      }
    } else {
      for (const event of skuEvents) {
        currentStock += inventoryDelta(event);
      }
    }

    result.push({
      sku,
      currentStock: Math.max(0, currentStock),
      latestSnapshotTimestamp,
    });
  }

  return result;
}

function inventoryDelta(event: InventoryEvent): number {
  switch (event.type) {
    case "sale":
      return -event.quantity;
    case "return":
      return event.quantity;
    case "restock":
      return event.quantity;
    case "stock_snapshot":
      return 0;
  }
}
