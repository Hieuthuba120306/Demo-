-- Opaque keys/codes must retain case sensitivity independently of catalogue search collation.
ALTER TABLE idempotency_keys
  MODIFY `key` VARCHAR(120) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  MODIFY request_hash VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL;
ALTER TABLE sessions
  MODIFY token_hash VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  MODIFY csrf_token VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL;
ALTER TABLE orders MODIFY order_code VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL;
ALTER TABLE payments
  MODIFY payment_code VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  MODIFY provider_reference VARCHAR(120) COLLATE utf8mb4_0900_bin;
ALTER TABLE shipments
  MODIFY request_key VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  MODIFY tracking_number VARCHAR(120) COLLATE utf8mb4_0900_bin,
  MODIFY provider_reference VARCHAR(120) COLLATE utf8mb4_0900_bin;
ALTER TABLE shipping_events MODIFY event_key VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL;
ALTER TABLE shipping_quotes MODIFY fingerprint VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL;
ALTER TABLE auth_rate_limits MODIFY bucket_key VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL;
