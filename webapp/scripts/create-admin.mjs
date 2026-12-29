#!/usr/bin/env node
import crypto from "crypto";
import fs from "fs";
import path from "path";

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a.startsWith("--") && i + 1 < argv.length) {
      out[a.slice(2)] = argv[i + 1];
      i += 1;
    }
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
const email = (args.email || "").trim().toLowerCase();
const password = args.password || "";
const displayName = (args.name || "Quản trị viên").trim();

if (!email || !email.includes("@")) {
  console.error(
    "Cách dùng: node webapp/scripts/create-admin.mjs --email admin@domain.com --password <mat_khau>=6+_ky_tu [--name \"Ten\"]"
  );
  process.exit(1);
}

const dataDir =
  process.env.AUDIT_DATA_DIR || path.join(process.cwd(), "webapp", ".data");
const usersFile = path.join(dataDir, "users.json");

fs.mkdirSync(dataDir, { recursive: true });
let users = [];
if (fs.existsSync(usersFile)) {
  try {
    const parsed = JSON.parse(fs.readFileSync(usersFile, "utf8"));
    if (Array.isArray(parsed)) users = parsed;
  } catch {
    users = [];
  }
}

function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(pw, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

const existingIdx = users.findIndex((u) => u.email === email);
if (existingIdx !== -1) {
  users[existingIdx].role = "admin";
  users[existingIdx].locked = false;
  if (password.length >= 6) {
    users[existingIdx].passwordHash = hashPassword(password);
  }
  fs.writeFileSync(usersFile, JSON.stringify(users, null, 2), "utf8");
  console.log(`Đã nâng quyền Admin cho tài khoản: ${email}`);
  process.exit(0);
}

if (password.length < 6) {
  console.error("Lỗi: Mật khẩu cho tài khoản admin mới phải có tối thiểu 6 ký tự.");
  process.exit(1);
}

users.push({
  id: crypto.randomUUID(),
  email,
  displayName,
  role: "admin",
  locked: false,
  createdAt: new Date().toISOString(),
  passwordHash: hashPassword(password),
});

fs.writeFileSync(usersFile, JSON.stringify(users, null, 2), "utf8");
console.log(`Đã tạo tài khoản Admin mới: ${email}`);
