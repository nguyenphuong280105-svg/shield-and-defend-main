import crypto from "crypto";
import fs from "fs";
import path from "path";
import type { AuthUser, UserRole } from "./types";

export const SESSION_COOKIE_NAME = "ds_session";

interface StoredUser extends AuthUser {
  passwordHash: string;
}

function getDataDir(): string {
  return process.env.AUDIT_DATA_DIR || path.join(process.cwd(), ".data");
}

function getUsersFilePath(): string {
  return path.join(getDataDir(), "users.json");
}

function getSessionSecret(): string {
  if (process.env.AUTH_SESSION_SECRET && process.env.AUTH_SESSION_SECRET.length >= 16) {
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

function readUsers(): StoredUser[] {
  const filePath = getUsersFilePath();
  if (!fs.existsSync(filePath)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
    return Array.isArray(parsed) ? (parsed as StoredUser[]) : [];
  } catch {
    return [];
  }
}

function writeUsers(users: StoredUser[]): void {
  fs.mkdirSync(getDataDir(), { recursive: true });
  fs.writeFileSync(getUsersFilePath(), JSON.stringify(users, null, 2), "utf8");
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const [salt, hashHex] = stored.split(":");
  if (!salt || !hashHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hashHex, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function toPublicUser(u: StoredUser): AuthUser {
  return {
    id: u.id,
    email: u.email,
    displayName: u.displayName,
    role: u.role,
    createdAt: u.createdAt,
  };
}

export function registerUser(params: {
  email: string;
  password: string;
  displayName: string;
}): { ok: true; user: AuthUser } | { ok: false; error: string } {
  const email = params.email.trim().toLowerCase();
  const displayName = params.displayName.trim();
  const users = readUsers();

  if (users.some((u) => u.email === email)) {
    return { ok: false, error: "Email này đã được đăng ký." };
  }

  // First user registered on this instance becomes admin so RBAC can be managed without hardcoded credentials
  const role: UserRole = users.length === 0 ? "admin" : "user";
  const newUser: StoredUser = {
    id: crypto.randomUUID(),
    email,
    displayName: displayName || email.split("@")[0] || "User",
    role,
    createdAt: new Date().toISOString(),
    passwordHash: hashPassword(params.password),
  };

  users.push(newUser);
  writeUsers(users);
  return { ok: true, user: toPublicUser(newUser) };
}

export function authenticateUser(params: {
  email: string;
  password: string;
}): { ok: true; user: AuthUser } | { ok: false; error: string } {
  const email = params.email.trim().toLowerCase();
  const users = readUsers();
  const found = users.find((u) => u.email === email);
  if (!found || !verifyPassword(params.password, found.passwordHash)) {
    return { ok: false, error: "Email hoặc mật khẩu không chính xác." };
  }
  return { ok: true, user: toPublicUser(found) };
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
    const users = readUsers();
    const found = users.find((u) => u.id === decoded.sub);
    return found ? toPublicUser(found) : null;
  } catch {
    return null;
  }
}

export function listAllUsers(): AuthUser[] {
  return readUsers().map(toPublicUser);
}

export function updateUserRole(
  targetUserId: string,
  role: UserRole
): { ok: true; user: AuthUser } | { ok: false; error: string } {
  const users = readUsers();
  const idx = users.findIndex((u) => u.id === targetUserId);
  if (idx === -1) {
    return { ok: false, error: "Không tìm thấy người dùng." };
  }
  users[idx].role = role;
  writeUsers(users);
  return { ok: true, user: toPublicUser(users[idx]) };
}

export function deleteUserAccount(userId: string): boolean {
  const users = readUsers();
  const next = users.filter((u) => u.id !== userId);
  if (next.length === users.length) return false;
  writeUsers(next);
  return true;
}
