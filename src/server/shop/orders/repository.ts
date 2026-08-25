import { Pool } from "pg";

import type { CreateShopOrder, ShopOrder, ShopOrderPatch } from "./types";

type StoredEvent = {
  orderId: string;
  eventType: string;
  payload: Record<string, unknown>;
  createdAt: string;
};

type MemoryState = {
  orders: Map<string, ShopOrder>;
  events: StoredEvent[];
};

const globalState = globalThis as typeof globalThis & {
  shopOrderMemoryState?: MemoryState;
  shopPostgresPool?: Pool;
};

function getMemoryState(): MemoryState {
  globalState.shopOrderMemoryState ??= {
    orders: new Map(),
    events: [],
  };

  return globalState.shopOrderMemoryState;
}

function getPool() {
  if (!process.env.DATABASE_URL) {
    return null;
  }

  globalState.shopPostgresPool ??= new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl:
      process.env.DATABASE_SSL === "false"
        ? undefined
        : { rejectUnauthorized: false },
    max: 5,
  });

  return globalState.shopPostgresPool;
}

function fromRow(row: Record<string, unknown>): ShopOrder {
  return {
    id: String(row.id),
    accessTokenHash: String(row.access_token_hash),
    idempotencyKey: String(row.idempotency_key),
    status: row.status as ShopOrder["status"],
    paymentStatus: row.payment_status as ShopOrder["paymentStatus"],
    customer: row.customer as ShopOrder["customer"],
    delivery: row.delivery as ShopOrder["delivery"],
    items: row.items as ShopOrder["items"],
    privateFulfilment: row.private_fulfilment as ShopOrder["privateFulfilment"],
    quoteSnapshot: row.quote_snapshot as ShopOrder["quoteSnapshot"],
    totalPence: Number(row.total_pence),
    currency: "gbp",
    failureReason: row.failure_reason ? String(row.failure_reason) : undefined,
    createdAt: new Date(String(row.created_at)).toISOString(),
    updatedAt: new Date(String(row.updated_at)).toISOString(),
  };
}

export function assertPersistentStoreConfigured() {
  if (process.env.NODE_ENV === "production" && !process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required in production.");
  }
}

export async function createOrder(input: CreateShopOrder): Promise<ShopOrder> {
  assertPersistentStoreConfigured();
  const pool = getPool();
  const now = new Date().toISOString();
  const order: ShopOrder = { ...input, createdAt: now, updatedAt: now };

  if (!pool) {
    const state = getMemoryState();
    const duplicate = Array.from(state.orders.values()).find(
      (item) => item.idempotencyKey === input.idempotencyKey,
    );
    if (duplicate) return duplicate;
    state.orders.set(order.id, order);
    return order;
  }

  const result = await pool.query(
    `INSERT INTO shop_orders (
      id, access_token_hash, idempotency_key, status, payment_status,
      customer, delivery, items, private_fulfilment, quote_snapshot,
      total_pence, currency
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
    ON CONFLICT (idempotency_key) DO UPDATE SET updated_at = shop_orders.updated_at
    RETURNING *`,
    [
      order.id,
      order.accessTokenHash,
      order.idempotencyKey,
      order.status,
      order.paymentStatus,
      JSON.stringify(order.customer),
      JSON.stringify(order.delivery),
      JSON.stringify(order.items),
      JSON.stringify(order.privateFulfilment),
      JSON.stringify(order.quoteSnapshot),
      order.totalPence,
      order.currency,
    ],
  );

  return fromRow(result.rows[0]);
}

export async function findOrderById(id: string): Promise<ShopOrder | null> {
  const pool = getPool();
  if (!pool) return getMemoryState().orders.get(id) ?? null;
  const result = await pool.query("SELECT * FROM shop_orders WHERE id = $1", [
    id,
  ]);
  return result.rows[0] ? fromRow(result.rows[0]) : null;
}

export async function findOrderByIdempotencyKey(
  key: string,
): Promise<ShopOrder | null> {
  const pool = getPool();
  if (!pool) {
    return (
      Array.from(getMemoryState().orders.values()).find(
        (item) => item.idempotencyKey === key,
      ) ?? null
    );
  }
  const result = await pool.query(
    "SELECT * FROM shop_orders WHERE idempotency_key = $1",
    [key],
  );
  return result.rows[0] ? fromRow(result.rows[0]) : null;
}

export async function findOrderByAccessTokenHash(
  hash: string,
): Promise<ShopOrder | null> {
  const pool = getPool();
  if (!pool) {
    return (
      Array.from(getMemoryState().orders.values()).find(
        (item) => item.accessTokenHash === hash,
      ) ?? null
    );
  }
  const result = await pool.query(
    "SELECT * FROM shop_orders WHERE access_token_hash = $1",
    [hash],
  );
  return result.rows[0] ? fromRow(result.rows[0]) : null;
}

export async function updateOrder(id: string, patch: ShopOrderPatch) {
  const pool = getPool();
  if (!pool) {
    const state = getMemoryState();
    const current = state.orders.get(id);
    if (!current) return null;
    const updated = {
      ...current,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    state.orders.set(id, updated);
    return updated;
  }

  const columns: Record<keyof ShopOrderPatch, string> = {
    status: "status",
    paymentStatus: "payment_status",
    failureReason: "failure_reason",
  };
  const entries = Object.entries(patch).filter(
    ([, value]) => value !== undefined,
  ) as Array<[keyof ShopOrderPatch, string]>;
  if (!entries.length) return findOrderById(id);
  const assignments = entries.map(
    ([key], index) => `${columns[key]} = $${index + 2}`,
  );
  const result = await pool.query(
    `UPDATE shop_orders SET ${assignments.join(", ")}, updated_at = NOW()
     WHERE id = $1 RETURNING *`,
    [id, ...entries.map(([, value]) => value)],
  );
  return result.rows[0] ? fromRow(result.rows[0]) : null;
}

export async function appendOrderEvent(
  orderId: string,
  eventType: string,
  payload: Record<string, unknown> = {},
) {
  const pool = getPool();
  if (!pool) {
    getMemoryState().events.push({
      orderId,
      eventType,
      payload,
      createdAt: new Date().toISOString(),
    });
    return;
  }
  await pool.query(
    `INSERT INTO shop_order_events (order_id, event_type, payload)
     VALUES ($1, $2, $3)`,
    [orderId, eventType, JSON.stringify(payload)],
  );
}
