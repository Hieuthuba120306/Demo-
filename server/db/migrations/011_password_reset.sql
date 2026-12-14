ALTER TABLE users
  ADD COLUMN reset_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD COLUMN reset_expires_at DATETIME(3) NULL;
