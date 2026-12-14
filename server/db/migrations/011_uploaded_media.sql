-- Optional persistent media storage for serverless hosting; local Docker keeps files.
CREATE TABLE IF NOT EXISTS uploaded_media (
  path VARCHAR(300) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  mime_type VARCHAR(40) NOT NULL,
  size INT NOT NULL CHECK (size BETWEEN 1 AND 4194304),
  content MEDIUMBLOB NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
