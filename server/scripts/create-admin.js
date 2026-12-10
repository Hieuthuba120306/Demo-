import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { z } from "zod";
import { createPool } from "../src/db.js";
import { hashPassword } from "../src/security.js";
if (!process.stdin.isTTY)
  throw new Error("Use an interactive terminal to create an Admin safely.");
let muted = false;
const output = new Writable({
  write(chunk, _encoding, callback) {
    if (!muted) process.stdout.write(chunk);
    callback();
  },
});
const prompt = createInterface({
  input: process.stdin,
  output,
  terminal: true,
});
const pool = createPool(process.env.DATABASE_URL);
try {
  const email = z
    .email()
    .parse((await prompt.question("Admin email: ")).trim().toLowerCase());
  const name = z
    .string()
    .trim()
    .min(1)
    .max(100)
    .parse(await prompt.question("Name: "));
  process.stdout.write("Password (at least 12 characters, hidden): ");
  muted = true;
  const password = z
    .string()
    .min(12)
    .max(128)
    .parse(await prompt.question(""));
  muted = false;
  process.stdout.write("\n");
  await pool.query(
    "INSERT INTO users(email,name,password_hash,role) VALUES(?,?,?,'ADMIN')",
    [email, name, await hashPassword(password)],
  );
  console.log("Admin created.");
} finally {
  muted = false;
  prompt.close();
  await pool.end();
}
