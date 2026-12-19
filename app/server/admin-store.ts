import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { promisify } from "node:util";
import { defaultScreenSettings, parseScreenSettings, type ScreenSettings } from "../screen-settings";
import { dataDirectory } from "./data-directory";

export const adminCookie = "doodleverse_admin";
export const sessionSeconds = 12 * 60 * 60;

const deriveKey = promisify(scrypt);
const setupFile = join(dataDirectory, "admin-setup-key");
const state = globalThis as typeof globalThis & { doodleVerseAdminDb?: DatabaseSync };

export function database() {
  if (state.doodleVerseAdminDb) return state.doodleVerseAdminDb;
  mkdirSync(dataDirectory, { recursive: true });
  const db = new DatabaseSync(join(dataDirectory, "admin.sqlite"));
  db.exec(`
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS admin_credentials (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      salt TEXT NOT NULL,
      password_hash TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admin_sessions (
      token_hash TEXT PRIMARY KEY,
      expires_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS login_window (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      started_at INTEGER NOT NULL,
      attempts INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS event_screen_settings (
      event TEXT PRIMARY KEY,
      settings TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS doodle_submissions (
      id TEXT PRIMARY KEY,
      event TEXT NOT NULL,
      character TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('pending', 'review', 'approved', 'rejected')),
      reason TEXT NOT NULL DEFAULT ''
    );

    CREATE INDEX IF NOT EXISTS doodle_submissions_review ON doodle_submissions(event, status);

    CREATE TABLE IF NOT EXISTS town_publications (
      sequence INTEGER PRIMARY KEY AUTOINCREMENT,
      event TEXT NOT NULL,
      submission_id TEXT NOT NULL UNIQUE REFERENCES doodle_submissions(id)
    );

    CREATE INDEX IF NOT EXISTS town_publications_event ON town_publications(event, sequence);
  `);
  state.doodleVerseAdminDb = db;
  return db;
}

function hash(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function credentials() {
  return database().prepare("SELECT salt, password_hash FROM admin_credentials WHERE id = 1").get() as
    { salt: string; password_hash: string } | undefined;
}

export function adminConfigured() {
  return !!credentials();
}

export function prepareSetupKey() {
  try {
    return readFileSync(setupFile, "utf8").trim();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  const key = randomBytes(24).toString("hex");
  try {
    writeFileSync(setupFile, key + "\n", { flag: "wx", mode: 0o600 });
    return key;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    return readFileSync(setupFile, "utf8").trim();
  }
}

export async function createPassword(setupKey: string, password: string) {
  if (adminConfigured()) return false;
  const expected = prepareSetupKey();
  if (!timingSafeEqual(Buffer.from(hash(setupKey), "hex"), Buffer.from(hash(expected), "hex"))) return false;

  const salt = randomBytes(16).toString("hex");
  const passwordHash = (await deriveKey(password, salt, 64) as Buffer).toString("hex");
  return database().prepare("INSERT OR IGNORE INTO admin_credentials VALUES (1, ?, ?)")
    .run(salt, passwordHash).changes === 1;
}

export async function verifyPassword(password: string) {
  const stored = credentials();
  if (!stored) return false;
  const candidate = await deriveKey(password, stored.salt, 64) as Buffer;
  return timingSafeEqual(candidate, Buffer.from(stored.password_hash, "hex"));
}

export function permitLoginAttempt() {
  const now = Date.now();
  const result = database().prepare(`
    INSERT INTO login_window VALUES (1, ?, 1)
    ON CONFLICT(id) DO UPDATE SET
      attempts = CASE WHEN started_at <= ? THEN 1 ELSE attempts + 1 END,
      started_at = CASE WHEN started_at <= ? THEN excluded.started_at ELSE started_at END
    WHERE started_at <= ? OR attempts < 8
    RETURNING attempts
  `).get(now, now - 60_000, now - 60_000, now - 60_000);
  return !!result;
}

export function createSession() {
  const token = randomBytes(32).toString("hex");
  const db = database();
  const now = Date.now();
  db.prepare("DELETE FROM admin_sessions WHERE expires_at <= ?").run(now);
  db.prepare("DELETE FROM login_window WHERE id = 1").run();
  db.prepare("INSERT INTO admin_sessions VALUES (?, ?)").run(hash(token), now + sessionSeconds * 1000);
  return token;
}

export function isAdmin(token?: string) {
  if (!token || !/^[\da-f]{64}$/.test(token)) return false;
  return !!database().prepare("SELECT 1 FROM admin_sessions WHERE token_hash = ? AND expires_at > ?").get(hash(token), Date.now());
}

export function deleteSession(token?: string) {
  if (token) database().prepare("DELETE FROM admin_sessions WHERE token_hash = ?").run(hash(token));
}

export function readScreenSettings(event: string): ScreenSettings {
  const row = database().prepare("SELECT settings FROM event_screen_settings WHERE event = ?").get(event);
  return row ? parseScreenSettings(JSON.parse(String(row.settings))) ?? defaultScreenSettings : defaultScreenSettings;
}

export function writeScreenSettings(event: string, settings: ScreenSettings) {
  database().prepare(`
    INSERT INTO event_screen_settings VALUES (?, ?)
    ON CONFLICT(event) DO UPDATE SET settings = excluded.settings
  `).run(event, JSON.stringify(settings));
}
