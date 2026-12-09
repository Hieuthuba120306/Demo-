-- MySQL 8.4 / InnoDB. DDL statements are individually atomic, not transactionally rollbackable.

-- UTC DATETIME(3), utf8mb4, explicit foreign keys and generated active-payment uniqueness.

CREATE TABLE IF NOT EXISTS `users` (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY DEFAULT (UUID()),
  email VARCHAR(254) NOT NULL UNIQUE CHECK (CAST(email AS BINARY) = CAST(lower(trim(email)) AS BINARY)),
  password_hash VARCHAR(255) NOT NULL,
  name VARCHAR(200) NOT NULL,
  role VARCHAR(16) NOT NULL DEFAULT 'CUSTOMER' CHECK (role IN ('CUSTOMER','ADMIN')),
  is_active BOOLEAN NOT NULL DEFAULT true CHECK (is_active IN (0,1)),
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `sessions` (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY DEFAULT (UUID()),
  user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  token_hash VARCHAR(64) NOT NULL UNIQUE,
  csrf_token VARCHAR(64) NOT NULL,
  expires_at DATETIME(3) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_sessions_1 (user_id),
  INDEX idx_sessions_2 (expires_at),
  CONSTRAINT fk_sessions_user_id FOREIGN KEY (`user_id`) REFERENCES `users`(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `addresses` (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY DEFAULT (UUID()),
  user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  recipient_name VARCHAR(100) NOT NULL,
  phone VARCHAR(20) NOT NULL,
  address_line VARCHAR(200) NOT NULL,
  ward VARCHAR(100) NOT NULL,
  province VARCHAR(100) NOT NULL,
  carrier_codes JSON NOT NULL DEFAULT (JSON_OBJECT()),
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  INDEX idx_addresses_1 (user_id),
  CONSTRAINT fk_addresses_user_id FOREIGN KEY (`user_id`) REFERENCES `users`(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `categories` (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY DEFAULT (UUID()),
  slug VARCHAR(120) NOT NULL UNIQUE,
  name VARCHAR(200) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true CHECK (is_active IN (0,1)),
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `products` (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY DEFAULT (UUID()),
  category_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  slug VARCHAR(120) NOT NULL UNIQUE,
  name VARCHAR(200) NOT NULL,
  summary VARCHAR(2000) NOT NULL DEFAULT '',
  price bigint NOT NULL CHECK (price BETWEEN 1 AND 9007199254740991),
  stock integer NOT NULL DEFAULT 0 CHECK (stock >= 0),
  weight integer CHECK (weight BETWEEN 1 AND 100000),
  length integer CHECK (length BETWEEN 1 AND 200),
  width integer CHECK (width BETWEEN 1 AND 200),
  height integer CHECK (height BETWEEN 1 AND 200),
  details JSON NOT NULL DEFAULT (JSON_OBJECT()),
  is_active BOOLEAN NOT NULL DEFAULT true CHECK (is_active IN (0,1)),
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  INDEX idx_products_1 (category_id, is_active, price),
  CONSTRAINT fk_products_category_id FOREIGN KEY (`category_id`) REFERENCES `categories`(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `product_images` (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY DEFAULT (UUID()),
  product_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  path VARCHAR(300) NOT NULL,
  alt VARCHAR(300) NOT NULL DEFAULT '',
  position integer NOT NULL CHECK (position >= 0),
  UNIQUE(product_id, position),
  CONSTRAINT fk_product_images_product_id FOREIGN KEY (`product_id`) REFERENCES `products`(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `carts` (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY DEFAULT (UUID()),
  user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_carts_user_id FOREIGN KEY (`user_id`) REFERENCES `users`(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `cart_items` (
  cart_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  product_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 99),
  PRIMARY KEY(cart_id, product_id),
  INDEX idx_cart_items_1 (product_id),
  CONSTRAINT fk_cart_items_cart_id FOREIGN KEY (`cart_id`) REFERENCES `carts`(id) ON DELETE CASCADE,
  CONSTRAINT fk_cart_items_product_id FOREIGN KEY (`product_id`) REFERENCES `products`(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `vouchers` (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY DEFAULT (UUID()),
  code VARCHAR(40) NOT NULL UNIQUE CHECK(CAST(code AS BINARY) = CAST(upper(trim(code)) AS BINARY)),
  discount_type VARCHAR(16) NOT NULL CHECK(discount_type IN ('PERCENT','FIXED')),
  discount_value bigint NOT NULL CHECK(discount_value BETWEEN 1 AND 9007199254740991),
  min_order_amount bigint NOT NULL DEFAULT 0 CHECK(min_order_amount BETWEEN 0 AND 9007199254740991),
  max_discount_amount bigint CHECK(max_discount_amount BETWEEN 1 AND 9007199254740991),
  usage_limit integer CHECK(usage_limit > 0),
  per_user_limit integer CHECK(per_user_limit > 0),
  starts_at DATETIME(3) NOT NULL,
  ends_at DATETIME(3) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true CHECK (is_active IN (0,1)),
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CHECK(starts_at < ends_at),
  CHECK(discount_type <> 'PERCENT' OR discount_value <= 100)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `orders` (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY DEFAULT (UUID()),
  user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  voucher_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin,
  voucher_code TEXT,
  order_code VARCHAR(64) NOT NULL UNIQUE,
  status VARCHAR(32) NOT NULL DEFAULT 'PENDING_PAYMENT' CHECK(status IN ('PENDING_PAYMENT','CONFIRMED','PROCESSING','SHIPPED','DELIVERED','CANCELLED','EXPIRED')),
  shipping_address JSON NOT NULL,
  shipping_method VARCHAR(32) NOT NULL DEFAULT 'MANUAL',
  shipping_quote JSON NOT NULL DEFAULT (JSON_OBJECT()),
  subtotal bigint NOT NULL CHECK(subtotal BETWEEN 1 AND 9007199254740991),
  discount_amount bigint NOT NULL DEFAULT 0,
  CHECK(discount_amount >= 0 AND discount_amount <= subtotal),
  shipping_fee bigint NOT NULL CHECK(shipping_fee BETWEEN 0 AND 9007199254740991),
  total bigint NOT NULL CHECK(total BETWEEN 1 AND 9007199254740991),
  expires_at DATETIME(3) NOT NULL,
  cancelled_at DATETIME(3),
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CHECK(total = subtotal - discount_amount + shipping_fee),
  INDEX idx_orders_1 (user_id, created_at DESC),
  INDEX idx_orders_2 (voucher_id),
  INDEX idx_orders_3 (status, expires_at),
  CONSTRAINT fk_orders_user_id FOREIGN KEY (`user_id`) REFERENCES `users`(id) ON DELETE RESTRICT,
  CONSTRAINT fk_orders_voucher_id FOREIGN KEY (`voucher_id`) REFERENCES `vouchers`(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `order_items` (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY DEFAULT (UUID()),
  order_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  product_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  product_name VARCHAR(200) NOT NULL,
  product_slug VARCHAR(120) NOT NULL,
  image VARCHAR(300),
  unit_price bigint NOT NULL CHECK(unit_price BETWEEN 1 AND 9007199254740991),
  quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 99),
  line_total bigint NOT NULL CHECK(line_total BETWEEN 1 AND 9007199254740991),
  UNIQUE(order_id, product_id),
  CHECK(line_total = unit_price * quantity),
  INDEX idx_order_items_1 (product_id),
  CONSTRAINT fk_order_items_order_id FOREIGN KEY (`order_id`) REFERENCES `orders`(id) ON DELETE RESTRICT,
  CONSTRAINT fk_order_items_product_id FOREIGN KEY (`product_id`) REFERENCES `products`(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `payments` (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY DEFAULT (UUID()),
  order_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  provider VARCHAR(32) NOT NULL DEFAULT 'SEPAY' CHECK(provider='SEPAY'),
  payment_code VARCHAR(64) NOT NULL UNIQUE,
  provider_reference VARCHAR(120),
  amount bigint NOT NULL CHECK(amount BETWEEN 1 AND 9007199254740991),
  status VARCHAR(32) NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','PAID','EXPIRED','CANCELLED','NEEDS_REVIEW','REFUNDED')),
  bank VARCHAR(100) NOT NULL,
  gateway VARCHAR(100) NOT NULL,
  account_number VARCHAR(100) NOT NULL,
  account_name VARCHAR(200) NOT NULL,
  transfer_content VARCHAR(255) NOT NULL,
  paid_at DATETIME(3),
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE(provider, provider_reference),
  active_order_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin GENERATED ALWAYS AS (CASE WHEN status IN ('PENDING','PAID') THEN order_id ELSE NULL END) STORED,
  UNIQUE KEY uq_payments_active_order (active_order_id),
  INDEX idx_payments_1 (order_id),
  CONSTRAINT fk_payments_order_id FOREIGN KEY (`order_id`) REFERENCES `orders`(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `payment_events` (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY DEFAULT (UUID()),
  payment_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin,
  provider VARCHAR(32) NOT NULL DEFAULT 'SEPAY',
  provider_event_id VARCHAR(40) NOT NULL,
  processing_status VARCHAR(32) NOT NULL CHECK(processing_status IN ('RECEIVED','PROCESSED','IGNORED','NEEDS_REVIEW')),
  received_amount bigint NOT NULL CHECK(received_amount BETWEEN 0 AND 9007199254740991),
  reason VARCHAR(255),
  payload JSON NOT NULL,
  received_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  processed_at DATETIME(3),
  UNIQUE(provider, provider_event_id),
  INDEX idx_payment_events_1 (payment_id),
  INDEX idx_payment_events_2 (processing_status, received_at),
  CONSTRAINT fk_payment_events_payment_id FOREIGN KEY (`payment_id`) REFERENCES `payments`(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `shipments` (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY DEFAULT (UUID()),
  order_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
  carrier VARCHAR(32) NOT NULL DEFAULT 'MANUAL',
  tracking_number VARCHAR(120),
  status VARCHAR(32) NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','CREATING','UNKNOWN','SHIPPED','DELIVERED','FAILED')),
  provider_status VARCHAR(80),
  provider_reference VARCHAR(120),
  request_key VARCHAR(64) NOT NULL UNIQUE,
  shipped_at DATETIME(3),
  delivered_at DATETIME(3),
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  provider_updated_at DATETIME(3),
  CONSTRAINT fk_shipments_order_id FOREIGN KEY (`order_id`) REFERENCES `orders`(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `reviews` (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY DEFAULT (UUID()),
  user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  product_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  rating integer NOT NULL CHECK(rating BETWEEN 1 AND 5),
  title VARCHAR(200) NOT NULL,
  comment TEXT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE(user_id, product_id),
  INDEX idx_reviews_1 (product_id, created_at DESC),
  CONSTRAINT fk_reviews_user_id FOREIGN KEY (`user_id`) REFERENCES `users`(id) ON DELETE RESTRICT,
  CONSTRAINT fk_reviews_product_id FOREIGN KEY (`product_id`) REFERENCES `products`(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `voucher_redemptions` (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY DEFAULT (UUID()),
  voucher_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  order_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
  status VARCHAR(32) NOT NULL DEFAULT 'RESERVED' CHECK(status IN ('RESERVED','CONSUMED','RELEASED')),
  discount_amount bigint NOT NULL CHECK(discount_amount BETWEEN 0 AND 9007199254740991),
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  INDEX idx_voucher_redemptions_1 (voucher_id, user_id, status),
  INDEX idx_voucher_redemptions_2 (user_id),
  CONSTRAINT fk_voucher_redemptions_voucher_id FOREIGN KEY (`voucher_id`) REFERENCES `vouchers`(id) ON DELETE RESTRICT,
  CONSTRAINT fk_voucher_redemptions_user_id FOREIGN KEY (`user_id`) REFERENCES `users`(id) ON DELETE RESTRICT,
  CONSTRAINT fk_voucher_redemptions_order_id FOREIGN KEY (`order_id`) REFERENCES `orders`(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `idempotency_keys` (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY DEFAULT (UUID()),
  user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  scope VARCHAR(32) NOT NULL CHECK(scope IN ('CHECKOUT','CART_MERGE')),
  `key` VARCHAR(120) NOT NULL,
  request_hash VARCHAR(64) NOT NULL,
  order_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin,
  result JSON,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE(user_id, scope, `key`),
  INDEX idx_idempotency_keys_1 (order_id),
  CONSTRAINT fk_idempotency_keys_user_id FOREIGN KEY (`user_id`) REFERENCES `users`(id) ON DELETE RESTRICT,
  CONSTRAINT fk_idempotency_keys_order_id FOREIGN KEY (`order_id`) REFERENCES `orders`(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `auth_rate_limits` (
  bucket_key VARCHAR(64) PRIMARY KEY,
  window_start DATETIME(3) NOT NULL,
  attempts integer NOT NULL CHECK(attempts >= 0),
  expires_at DATETIME(3) NOT NULL,
  INDEX idx_auth_rate_limits_1 (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `shipping_quotes` (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY DEFAULT (UUID()),
  user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  carrier VARCHAR(32) NOT NULL CHECK(carrier IN ('GHN','GHTK','VIETTEL_POST')),
  fingerprint VARCHAR(64) NOT NULL,
  fee bigint NOT NULL CHECK(fee BETWEEN 0 AND 10000000),
  parcel JSON NOT NULL,
  expires_at DATETIME(3) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_shipping_quotes_1 (user_id),
  INDEX idx_shipping_quotes_2 (expires_at),
  CONSTRAINT fk_shipping_quotes_user_id FOREIGN KEY (`user_id`) REFERENCES `users`(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `shipping_events` (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY DEFAULT (UUID()),
  shipment_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin,
  carrier VARCHAR(32) NOT NULL,
  event_key VARCHAR(64) NOT NULL,
  payload JSON NOT NULL,
  received_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE(carrier,event_key),
  INDEX idx_shipping_events_1 (shipment_id),
  CONSTRAINT fk_shipping_events_shipment_id FOREIGN KEY (`shipment_id`) REFERENCES `shipments`(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
