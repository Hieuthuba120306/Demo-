-- External sign-in (Google). Accounts created through Google have no password.
ALTER TABLE users MODIFY password_hash VARCHAR(255) NULL;
CREATE TABLE IF NOT EXISTS `user_identities` (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY DEFAULT (UUID()),
  user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  provider VARCHAR(16) NOT NULL CHECK (provider IN ('GOOGLE')),
  provider_subject VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  email VARCHAR(254) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  last_login_at DATETIME(3) NULL,
  UNIQUE KEY uq_user_identities_subject (provider, provider_subject),
  UNIQUE KEY uq_user_identities_user_provider (user_id, provider),
  CONSTRAINT fk_user_identities_user_id FOREIGN KEY (`user_id`) REFERENCES `users`(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
