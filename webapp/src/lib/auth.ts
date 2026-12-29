import crypto from "crypto";
import fs from "fs";
import path from "path";
import { getDb, getDbDataDir } from "./db";
import type { AuthUser, UserRole } from "./types";

export const SESSION_COOKIE_NAME = "ds_session";

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_WINDOW_MS = 5 * 60 * 1000; // 5 minutes

interface FailedLoginBucket {
  count: number;
  lockedUntil: number;
}

const failedLoginBuckets = new Map<string, FailedLoginBucket>();

interface UserRow {
  id: string;
  email: string;
  display_name: string;
  role: UserRole;
  locked: number;
  password_hash: string;
  created_at: string;
}

export function getDataDir(): string {
  return getDbDataDir();
}

function getSessionSecret(): string {
  if (
    process.env.AUTH_SESSION_SECRET &&
    process.env.AUTH_SESSION_SECRET.length >= 16
  ) {
    return process.env.AUTH_SESSION_SECRET;
  }
  const secretPath = path.join(getDataDir(), "auth-secret.key");
  if (fs.existsSync(secretPath)) {
    return fs.readFileSync(secretPath, "utf8").trim();
  }
  fs.mkdirSync(getDataDir(), { recursive: true });
  const generated = crypto.randomBytes(32).toString("hex");
  fs.writeFileSync(secretPath, generated, "utf8");
  return generated;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hashHex] = stored.split(":");
  if (!salt || !hashHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hashHex, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function toPublicUser(u: UserRow): AuthUser {
  return {
    id: u.id,
    email: u.email,
    displayName: u.display_name,
    role: u.role,
    locked: Boolean(u.locked),
    createdAt: u.created_at,
  };
}

export function resetLoginFailuresForTest(): void {
  failedLoginBuckets.clear();
}

export function registerUser(params: {
  email: string;
  password: string;
  displayName: string;
}): { ok: true; user: AuthUser } | { ok: false; error: string } {
  const email = params.email.trim().toLowerCase();
  const displayName = params.displayName.trim() || email.split("@")[0] || "Khách";
  const db = getDb();

  // Registration ALWAYS creates a guest/member ("user") account; admin must be created via server CLI
  const role: UserRole = "user";
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const passwordHash = hashPassword(params.password);

  try {
    db.prepare(
      `INSERT INTO users (id, email, display_name, role, locked, password_hash, created_at)
       VALUES (?, ?, ?, ?, 0, ?, ?)`
    ).run(id, email, displayName, role, passwordHash, createdAt);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("UNIQUE")) {
      // Do not reveal whether the email already exists
      return {
        ok: false,
        error:
          "Không thể hoàn tất đăng ký với thông tin này. Nếu bạn đã có tài khoản, hãy đăng nhập hoặc dùng Quên mật khẩu.",
      };
    }
    throw err;
  }

  return {
    ok: true,
    user: { id, email, displayName, role, locked: false, createdAt },
  };
}

export function authenticateUser(params: {
  email: string;
  password: string;
}):
  | { ok: true; user: AuthUser }
  | { ok: false; error: string; status: 401 | 403 | 429 } {
  const email = params.email.trim().toLowerCase();
  const now = Date.now();
  const bucket = failedLoginBuckets.get(email);
  if (bucket && bucket.lockedUntil > now) {
    const waitSec = Math.max(1, Math.ceil((bucket.lockedUntil - now) / 1000));
    return {
      ok: false,
      status: 429,
      error: `Tài khoản tạm thời bị giới hạn do nhập sai nhiều lần. Vui lòng thử lại sau ${waitSec} giây.`,
    };
  }

  const db = getDb();
  const found = db
    .prepare("SELECT * FROM users WHERE email = ?")
    .get(email) as UserRow | undefined;

  if (!found || !verifyPassword(params.password, found.password_hash)) {
    const prevCount = bucket && bucket.lockedUntil <= now ? bucket.count : 0;
    const nextCount = prevCount + 1;
    if (nextCount >= MAX_FAILED_ATTEMPTS) {
      failedLoginBuckets.set(email, {
        count: 0,
        lockedUntil: now + LOCKOUT_WINDOW_MS,
      });
      return {
        ok: false,
        status: 429,
        error:
          "Bạn đã nhập sai mật khẩu quá 5 lần. Vui lòng thử lại sau 5 phút.",
      };
    }
    failedLoginBuckets.set(email, { count: nextCount, lockedUntil: 0 });
    return {
      ok: false,
      status: 401,
      error: "Email hoặc mật khẩu không chính xác.",
    };
  }

  if (found.locked) {
    return {
      ok: false,
      status: 403,
      error: "Tài khoản này đã bị quản trị viên khoá.",
    };
  }

  failedLoginBuckets.delete(email);
  return { ok: true, user: toPublicUser(found) };
}

export function changeUserPassword(params: {
  userId: string;
  currentPassword: string;
  newPassword: string;
}): { ok: true } | { ok: false; error: string } {
  const db = getDb();
  const found = db
    .prepare("SELECT * FROM users WHERE id = ?")
    .get(params.userId) as UserRow | undefined;
  if (!found) {
    return { ok: false, error: "Không tìm thấy tài khoản." };
  }
  if (!verifyPassword(params.currentPassword, found.password_hash)) {
    return { ok: false, error: "Mật khẩu hiện tại không chính xác." };
  }
  db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(
    hashPassword(params.newPassword),
    params.userId
  );
  return { ok: true };
}

export function signSessionToken(user: AuthUser): string {
  const payload = Buffer.from(
    JSON.stringify({
      sub: user.id,
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
    })
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string | undefined): AuthUser | null {
  if (!token || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;

  const expectedSig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (
    sigBuf.length !== expBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expBuf)
  ) {
    return null;
  }

  try {
    const decoded = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8")
    ) as { sub?: string; exp?: number };
    if (!decoded.sub || !decoded.exp || decoded.exp < Date.now()) {
      return null;
    }
    const db = getDb();
    const found = db
      .prepare("SELECT * FROM users WHERE id = ?")
      .get(decoded.sub) as UserRow | undefined;
    if (!found || found.locked) return null;
    return toPublicUser(found);
  } catch {
    return null;
  }
}

export function listAllUsers(): AuthUser[] {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM users ORDER BY created_at ASC")
    .all() as unknown as UserRow[];
  return rows.map(toPublicUser);
}

export function updateUserAdmin(
  targetUserId: string,
  updates: { role?: UserRole; locked?: boolean }
): { ok: true; user: AuthUser } | { ok: false; error: string } {
  const db = getDb();
  const found = db
    .prepare("SELECT * FROM users WHERE id = ?")
    .get(targetUserId) as UserRow | undefined;
  if (!found) {
    return { ok: false, error: "Không tìm thấy người dùng." };
  }
  const nextRole = updates.role !== undefined ? updates.role : found.role;
  const nextLocked =
    updates.locked !== undefined ? (updates.locked ? 1 : 0) : found.locked;
  db.prepare("UPDATE users SET role = ?, locked = ? WHERE id = ?").run(
    nextRole,
    nextLocked,
    targetUserId
  );
  const updated = db
    .prepare("SELECT * FROM users WHERE id = ?")
    .get(targetUserId) as unknown as UserRow;
  return { ok: true, user: toPublicUser(updated) };
}

export function deleteUserAccount(userId: string): boolean {
  const db = getDb();
  const info = db.prepare("DELETE FROM users WHERE id = ?").run(userId);
  return info.changes > 0;
}
