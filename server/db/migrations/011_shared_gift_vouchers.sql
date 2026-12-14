ALTER TABLE gift_draws DROP INDEX voucher_id, ADD INDEX idx_gift_voucher(voucher_id);

INSERT INTO vouchers
  (code,discount_type,discount_value,min_order_amount,max_discount_amount,usage_limit,per_user_limit,starts_at,ends_at,is_active)
VALUES
  ('XMAS-HOP-DO','PERCENT',10,0,NULL,NULL,1,NOW(3),'2100-01-01 00:00:00.000',true),
  ('XMAS-HOP-XANH','PERCENT',20,0,NULL,NULL,1,NOW(3),'2100-01-01 00:00:00.000',true),
  ('XMAS-HOP-BIEN','PERCENT',30,0,NULL,NULL,1,NOW(3),'2100-01-01 00:00:00.000',true)
ON DUPLICATE KEY UPDATE
  discount_type=VALUES(discount_type),
  discount_value=VALUES(discount_value),
  min_order_amount=VALUES(min_order_amount),
  max_discount_amount=VALUES(max_discount_amount),
  usage_limit=VALUES(usage_limit),
  per_user_limit=VALUES(per_user_limit),
  starts_at=VALUES(starts_at),
  ends_at=VALUES(ends_at),
  is_active=VALUES(is_active);
