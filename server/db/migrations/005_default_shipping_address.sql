ALTER TABLE addresses
  ADD COLUMN is_default BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN default_shipping_owner CHAR(36) CHARACTER SET ascii COLLATE ascii_bin
    GENERATED ALWAYS AS (CASE WHEN is_default THEN user_id ELSE NULL END) VIRTUAL,
  ADD CONSTRAINT uq_addresses_default_shipping_owner UNIQUE (default_shipping_owner),
  ADD CONSTRAINT chk_addresses_shipping_default CHECK (NOT is_default OR address_type='SHIPPING');
