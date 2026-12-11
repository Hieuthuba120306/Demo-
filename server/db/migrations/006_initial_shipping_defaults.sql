UPDATE addresses AS address
JOIN (
  SELECT id,
         ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY is_default DESC, created_at, id) AS position
  FROM addresses
  WHERE address_type='SHIPPING'
) AS ranked ON ranked.id=address.id AND ranked.position=1
SET address.is_default=TRUE
WHERE NOT address.is_default;
