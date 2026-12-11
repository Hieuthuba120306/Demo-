ALTER TABLE products ADD COLUMN original_price BIGINT NULL CHECK (original_price > 0);

UPDATE products
SET original_price = price, price = GREATEST(1, ROUND(price * 0.70))
WHERE original_price IS NULL AND slug IN (
  'marble-run', 'solar-rover', 'tangram', 'origami-set', 'bead-jewelry',
  'stencil-art', 'weaving-loom', 'animal-memory', 'picture-domino', 'ludo-game'
);

UPDATE products
SET original_price = price, price = GREATEST(1, ROUND(price * 0.65))
WHERE original_price IS NULL AND slug IN (
  'north-pole-post-combo', 'santa-gift-cableway', 'christmas-village-craft',
  'christmas-gift-delivery', 'gingerbread-workshop-combo', 'gingerbread-kitchen-scale',
  'gingerbread-cookie-craft', 'gingerbread-order-game', 'aurora-station-combo',
  'aurora-color-slider', 'winter-constellation-board', 'star-shadow-lantern'
);
