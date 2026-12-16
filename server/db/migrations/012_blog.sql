-- Blog managed from Admin: topics and posts. Sections are structured JSON, rendered as text only.
CREATE TABLE IF NOT EXISTS blog_topics (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY DEFAULT (UUID()),
  slug VARCHAR(120) NOT NULL UNIQUE,
  name VARCHAR(100) NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS blog_posts (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY DEFAULT (UUID()),
  slug VARCHAR(120) NOT NULL UNIQUE,
  topic_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  title VARCHAR(200) NOT NULL,
  intro VARCHAR(1000) NOT NULL,
  cover_image VARCHAR(300) NOT NULL,
  sections JSON NOT NULL,
  cta_label VARCHAR(100) NULL,
  cta_href VARCHAR(300) NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','PUBLISHED')),
  published_at DATETIME(3) NULL,
  author_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  INDEX idx_blog_posts_listing (status, published_at),
  INDEX idx_blog_posts_topic (topic_id),
  CONSTRAINT fk_blog_posts_topic_id FOREIGN KEY (topic_id) REFERENCES blog_topics(id),
  CONSTRAINT fk_blog_posts_author_id FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
