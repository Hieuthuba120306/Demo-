import { createPool } from "../src/db.js";
export function createTestPool() {
  const connectionString = process.env.TEST_DATABASE_URL;
  if (
    !connectionString ||
    !new URL(connectionString).pathname.endsWith("_test") ||
    connectionString === process.env.DATABASE_URL
  )
    throw new Error(
      "TEST_DATABASE_URL must point to a separate *_test database",
    );
  return createPool(connectionString);
}
