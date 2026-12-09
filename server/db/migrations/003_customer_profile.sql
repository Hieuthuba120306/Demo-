-- Customer profile captured at registration: split name, phone and terms acceptance.
-- Columns stay NULL-able so accounts created before this migration (and admins) remain valid.
ALTER TABLE users
  ADD COLUMN last_name VARCHAR(100) NULL AFTER name,
  ADD COLUMN first_name VARCHAR(50) NULL AFTER last_name,
  ADD COLUMN phone VARCHAR(20) NULL AFTER email,
  ADD COLUMN terms_accepted_at DATETIME(3) NULL AFTER is_active;
-- Billing address entered at registration lives beside shipping addresses, tagged by type and country.
ALTER TABLE addresses
  ADD COLUMN address_type VARCHAR(16) NOT NULL DEFAULT 'SHIPPING' AFTER user_id,
  ADD COLUMN country_code CHAR(2) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'VN' AFTER province,
  ADD CONSTRAINT chk_addresses_type CHECK (address_type IN ('SHIPPING','BILLING')),
  ADD CONSTRAINT chk_addresses_country CHECK (REGEXP_LIKE(country_code, '^[A-Z]{2}$', 'c'));
