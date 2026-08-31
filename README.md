# Inventory Reorder Recommendation

## Overview

This is my solution for the inventory reorder assignment.

The goal of the problem is to look at the inventory events for each SKU and answer two questions:

1. Is the current stock likely to run out before a new supplier order can arrive?
2. If multiple SKUs need attention, which ones should we actually reorder this week when we only have a ₹20,000 budget?

I implemented the solution in TypeScript. The application is intentionally kept as a script without a database, API, or UI since those were not required for the assignment.

---

## Tech Stack

- TypeScript
- Node.js
- Vitest for tests
- tsx for running TypeScript directly

---

## Project Structure

```text
inventory-reorder/
│
├── data/
│   └── inventory_events.json
│
├── src/
│   ├── main.ts
│   ├── inventory.ts
│   ├── analysis.ts
│   ├── config.ts
│   └── types.ts
│
├── tests/
│   └── analysis.test.ts
│
├── package.json
├── package-lock.json
├── tsconfig.json
└── README.md
```

### What each file does

- `main.ts` - entry point of the application.
- `inventory.ts` - validates the input events and works out the current inventory from snapshots and subsequent events.
- `analysis.ts` - contains the main inventory analysis, risk calculation, reorder calculation and budget allocation.
- `config.ts` - contains the SKU catalog and fixed business parameters.
- `types.ts` - TypeScript domain types.
- `tests/` - tests for the important business rules.

---

# How to Run

## Prerequisites

Node.js 22+ and npm are required.

## Install dependencies

From the project directory:

```bash
npm install
```

## Run the solution

```bash
npm start
```

The script reads the inventory events from "data/inventory_events.json" and prints the reorder recommendations as JSON.

## Run tests

```bash
npm test
```

## Run TypeScript type checking

```bash
npm run typecheck
```

---

# How I Approached the Problem

I broke the problem into a few separate steps rather than trying to calculate everything in one pass.

Raw Events
↓
Validate Events
↓
Find Latest Stock Snapshot
↓
Apply Events After Snapshot
↓
Calculate Sales Rate
↓
Calculate Days of Stock
↓
Identify At-Risk SKUs
↓
Calculate Required Reorder
↓
Prioritize SKUs
↓
Allocate ₹20,000 Budget

This separation also makes the individual parts easier to test.

---

# Assumptions & Design Decisions

The assignment leaves a few things open, especially around what exactly qualifies as "at risk" and how to prioritize products when the budget is limited. I have made the following assumptions.

## 1. What I consider "at risk"

I consider a SKU to be at risk if its current stock is expected to run out before the supplier's 14-day lead time is over.

I calculate:

days_of_stock_remaining = current_stock / average_daily_sales

A SKU is considered at risk when: days_of_stock_remaining < 14

For example, if a product has 80 units available and sells approximately 10 units per day: 80 / 10 = 8 days of stock

Since 8 days is less than the 14-day supplier lead time, the SKU is flagged as at risk.

I did not add a separate safety-stock buffer because the assignment doesn't provide one.

---

## 2. Sales rate

I use a 30-day lookback period to calculate the average daily sales rate.

average_daily_sales = sales during the last 30 days / 30

I chose 30 days because it gives enough history to avoid making the decision based on one or two sales events, while still keeping the calculation reasonably recent.

The value is configurable rather than hard-coded inside the calculation.

Returns are treated as inventory coming back into stock and restocks increase the available inventory.

---

## 3. How I use stock snapshots

A `stock_snapshot` is treated as the actual stock level at that point in time.

It is not treated as an additional stock movement.

For example:

```text
2026-08-16 → stock_snapshot = 180
2026-08-17 → sale = 30
2026-08-20 → sale = 30
```

The resulting stock would be: 180 - 30 - 30 = 120

I use the latest available snapshot as the starting point and apply valid events that occurred after that snapshot.

This is important because replaying all historical sales from the beginning would double-count inventory that is already represented by the snapshot.

---

## 4. Handling malformed events

The input contains a few malformed events, so I validate events before using them.

An event is skipped if required information is missing or invalid, for example:

- missing timestamp
- invalid timestamp
- non-numeric quantity
- invalid event structure

For the supplied data, three events are skipped:

- SKU-101 event with a missing timestamp
- SKU-102 event with `quantity: "N/A"`
- SKU-104 event with `timestamp: "not-a-date"`

The rest of the data continues to be processed normally.

A malformed event should not cause the entire inventory analysis to fail.

---

## 5. Reorder quantity

Once a SKU is identified as at risk, I calculate how much stock would be required to cover demand during the 14-day lead time.

lead_time_demand = average_daily_sales × 14

Then:

recommended_reorder_quantity = max(0, lead_time_demand - current_stock)

For example, for SKU-101:

Daily sales = 10
Current stock = 80
Lead time = 14 days

Expected demand during lead time: 10 × 14 = 140

Reorder quantity: 140 - 80 = 60 units

At ₹200 per unit: 60 × ₹200 = ₹12,000

This is the ideal reorder quantity before considering the weekly budget.

---

## 6. How I prioritize the budget

The available weekly budget is ₹20,000, so it may not be possible to fully reorder every at-risk SKU.
I chose to prioritize based on urgency.

The priority score I use is:

priority_score = lead_time_days / days_of_stock_remaining

The higher the score, the more urgent the SKU is relative to the supplier lead time.

For the supplied data:

SKU-101: 14 / 8 = 1.75

SKU-104: 14 / 6.67 ≈ 2.10

So SKU-104 is more urgent and is funded first.

I chose this approach because I think the immediate business risk is running out of stock, rather than simply prioritizing products based on unit price or absolute reorder cost.

---

## 7. Partial reorders

If there isn't enough budget to fully fund the next SKU, I allow a partial reorder rather than skipping the SKU completely.

For example:

SKU-104 requires ₹11,000

Budget: ₹20,000 - ₹11,000 = ₹9,000 remaining

SKU-101 ideally requires ₹12,000.

However, at ₹200 per unit, the remaining ₹9,000 can purchase: ₹9,000 / ₹200 = 45 units

So the output shows:

Ideal reorder quantity = 60
Funded reorder quantity = 45

I think showing both values is useful for the operations team because it makes the budget constraint visible instead of hiding it.

---

## 8. Why I don't reorder SKUs that aren't at risk

I don't use the entire ₹20,000 budget just because it is available.
If a SKU has enough stock to cover the supplier lead time, I leave it out of the reorder allocation.
This keeps the budget focused on the immediate stockout risk.

---

## 9. Analysis date

The analysis uses the timestamp of the latest valid event in the supplied dataset as the effective "today" date.
For this dataset, the latest valid event is on: 2026-08-26
I chose this instead of using the machine's current date because it keeps the result deterministic.
If I used the actual system date, the result could change depending on when the evaluator runs the program.

---

## 10. Time Complexity

Let:

- `N` = number of inventory events
- `S` = number of SKUs

Event validation and aggregation are approximately: O(N)

Events need to be ordered for inventory reconstruction, giving approximately: O(N log N)

The final SKU analysis is: O(S)

and sorting at-risk SKUs for budget allocation is: O(S log S)

So the overall complexity is approximately: O(N log N + S log S)

Space complexity is: O(N + S)

---

## 11. Question I Would Ask the PM / Ops Team

The main question I would clarify is:

**Should the reorder calculation include safety stock in addition to the 14-day supplier lead time?**

For example, if a SKU is expected to sell 140 units during the 14-day lead time, should we order exactly enough to cover those 140 units, or should we maintain an additional buffer such as 20%?

I have not added a safety-stock buffer in this implementation because the assignment doesn't specify one.

---

# Output

For the supplied dataset, the important results are:

| SKU     | Current Stock | Sales/Day | Days of Stock | At Risk | Ideal Reorder | Funded Reorder |
| ------- | ------------: | --------: | ------------: | ------- | ------------: | -------------: |
| SKU-101 |            80 |        10 |             8 | Yes     |            60 |             45 |
| SKU-102 |           500 |         2 |           250 | No      |             0 |              0 |
| SKU-103 |           192 |         8 |            24 | No      |             0 |              0 |
| SKU-104 |            20 |         3 |          6.67 | Yes     |            22 |             22 |

The ₹20,000 weekly budget is allocated as:

```text
SKU-104 → ₹11,000
SKU-101 → ₹9,000
-----------------
Total    → ₹20,000
```

SKU-104 is funded first because it has the higher urgency score.

SKU-101 is also at risk, but the remaining budget only allows a partial reorder of 45 units instead of the ideal 60 units.

---

# Tests

The test suite covers the core business rules, including:

- SKU with plenty of stock is not flagged
- SKU with low stock and steady sales is flagged
- Malformed events are skipped without crashing
- Missing timestamp is handled
- Invalid quantity is handled
- Invalid timestamp is handled
- Stock snapshots are used as stock levels rather than increments
- Sales after a snapshot affect current stock
- Restocks increase inventory
- Returns increase inventory
- Sales velocity is calculated correctly
- At-risk SKUs are prioritized by urgency
- Reorder budget is not exceeded
- Partial reorder is supported when the remaining budget is insufficient

---

# Notes

I intentionally kept the implementation small and focused on the requirements in the assignment.

If this were being developed further for production, some areas I would expect to clarify or extend would be:

- Safety stock
- Supplier-specific lead times
- Minimum order quantities
- Supplier availability
- More robust demand forecasting
