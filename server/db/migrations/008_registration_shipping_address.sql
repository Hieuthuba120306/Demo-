-- Preserve existing shipping addresses. Use the earliest registration address
-- only for accounts that do not have any shipping address yet.
INSERT INTO addresses
  (id,user_id,address_type,recipient_name,phone,address_line,ward,province,country_code,is_default)
SELECT UUID(),billing.user_id,'SHIPPING',billing.recipient_name,billing.phone,
       billing.address_line,billing.ward,billing.province,billing.country_code,TRUE
FROM (
  SELECT user_id,recipient_name,phone,address_line,ward,province,country_code,
         ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY created_at,id) AS position
  FROM addresses
  WHERE address_type='BILLING'
) AS billing
LEFT JOIN addresses AS shipping
  ON shipping.user_id=billing.user_id AND shipping.address_type='SHIPPING'
WHERE billing.position=1 AND shipping.id IS NULL;
