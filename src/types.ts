export type EventType = "sale" | "return" | "restock" | "stock_snapshot";

export interface InventoryEvent {
  sku: string;
  channel: string;
  type: EventType;
  quantity: number;
  timestamp: string;
}

export interface SkuConfig {
  sku: string;
  primaryChannel: string;
  unitCost: number;
}

export interface InventoryState {
  sku: string;
  currentStock: number;
  latestSnapshotTimestamp: string | null;
}

export interface SkuAnalysis {
  sku: string;
  currentStock: number;
  dailySalesRate: number;
  daysOfStockRemaining: number | null;
  atRisk: boolean;
  priorityScore: number | null;
  recommendedReorderQuantity: number;
  recommendedReorderCost: number;
  recommendReorder: boolean;
  reorderQuantity: number;
  reorderCost: number;
}

export type ValidationResult =
  | {
      valid: true;
      event: InventoryEvent;
    }
  | {
      valid: false;
      reason: string;
    };
