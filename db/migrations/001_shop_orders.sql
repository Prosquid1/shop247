CREATE TABLE IF NOT EXISTS shop_orders (
  id TEXT PRIMARY KEY,
  access_token_hash TEXT NOT NULL UNIQUE,
  idempotency_key TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL,
  payment_status TEXT NOT NULL,
  customer JSONB NOT NULL,
  delivery JSONB NOT NULL,
  items JSONB NOT NULL,
  private_fulfilment JSONB NOT NULL,
  quote_snapshot JSONB NOT NULL,
  total_pence INTEGER NOT NULL CHECK (total_pence >= 0),
  currency TEXT NOT NULL DEFAULT 'gbp',
  checkout_session_id TEXT,
  checkout_url TEXT,
  payment_intent_id TEXT,
  send247_delivery_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  send247_delivery_statuses JSONB NOT NULL DEFAULT '{}'::jsonb,
  failure_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS shop_orders_status_idx
  ON shop_orders (status, created_at DESC);

ALTER TABLE shop_orders
  ADD COLUMN IF NOT EXISTS send247_delivery_statuses JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS shop_orders_send247_delivery_ids_idx
  ON shop_orders USING GIN (send247_delivery_ids);

CREATE TABLE IF NOT EXISTS shop_order_events (
  id BIGSERIAL PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES shop_orders(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS shop_order_events_order_idx
  ON shop_order_events (order_id, created_at ASC);
