/**
 * Wallet-signed auth (SIWE-style) with server-side sessions and roles.
 *
 * Flow:
 *   1. POST /api/auth/nonce  { address }        -> one-time nonce + human message
 *   2. wallet signs the message (EIP-191 personal_sign)
 *   3. POST /api/auth/verify { address, nonce, signature } -> HttpOnly session cookie + Bearer token
 *
 * Roles come ONLY from server allowlists (env):
 *   SECURITY_LEAD_ADDRESSES=0xabc,0xdef
 *   FINANCE_ADDRESSES=0x123,0x456
 * Any other wallet signs in as USER (can submit reports, cannot triage/pay).
 * A demo sign-in endpoint exists only when PONGO_DEMO_MODE=1 (explicit opt-in) and
 * issues fixed server-side demo addresses - the client still cannot pick arbitrary roles.
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { ethers } from "ethers";
import { prisma } from "./db";
import { forbidden, unauthorized } from "./errors";

export type Role = "SECURITY_LEAD" | "FINANCE" | "USER";
export type SessionInfo = { id: string; address: string; role: Role };

export const SESSION_COOKIE = "pongo_session";
const NONCE_TTL_MS = 5 * 60_000;
const SESSION_TTL_MS = 12 * 60 * 60_000;
const DEMO_LEAD = "0x1111111111111111111111111111111111111111";
const DEMO_FINANCE = "0x2222222222222222222222222222222222222222";

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (s && s.length >= 16) return s;
  if (process.env.NODE_ENV !== "production") return "pongo-dev-session-secret-change-me";
  throw new Error("SESSION_SECRET (>= 16 chars) is required in production");
}

function sign(id: string): string {
  return createHmac("sha256", secret()).update(id).digest("hex");
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

function allowlist(name: string): Set<string> {
  return new Set(
    (process.env[name] ?? "")
      .split(",")
      .map((a) => a.trim().toLowerCase())
      .filter((a) => /^0x[a-f0-9]{40}$/.test(a)),
  );
}

export function isAddress(v: string): boolean {
  return /^0x[a-fA-F0-9]{40}$/.test(v);
}

/** Role resolved from server allowlists. An address listed in both is treated as misconfigured and denied staff roles. */
export function roleForAddress(address: string): Role {
  const a = address.toLowerCase();
  const lead = allowlist("SECURITY_LEAD_ADDRESSES").has(a);
  const finance = allowlist("FINANCE_ADDRESSES").has(a);
  if (lead && finance) {
    console.error("[auth] address listed in both SECURITY_LEAD_ADDRESSES and FINANCE_ADDRESSES - denying staff role");
    return "USER";
  }
  if (lead) return "SECURITY_LEAD";
  if (finance) return "FINANCE";
  return "USER";
}

export function loginMessage(address: string, nonce: string, issuedAtIso: string, domain = "pongo"): string {
  return [
    `${domain} wants you to sign in with your BNB wallet:`,
    address.toLowerCase(),
    "",
    `Nonce: ${nonce}`,
    `Issued At: ${issuedAtIso}`,
    "Chain ID: 56",
  ].join("\n");
}

export async function issueNonce(address: string): Promise<{ nonce: string; message: string; expiresAt: string }> {
  if (!isAddress(address)) throw unauthorized("BAD_ADDRESS", "invalid EVM address");
  const nonce = randomBytes(16).toString("hex");
  const expiresAt = new Date(Date.now() + NONCE_TTL_MS);
  const record = await prisma.authNonce.create({ data: { nonce, address: address.toLowerCase(), expiresAt } });
  return { nonce, message: loginMessage(address, nonce, record.createdAt.toISOString()), expiresAt: expiresAt.toISOString() };
}

async function createSession(address: string, role: Role): Promise<{ token: string; expiresAt: string }> {
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  const s = await prisma.session.create({ data: { address: address.toLowerCase(), role, expiresAt } });
  return { token: `${s.id}.${sign(s.id)}`, expiresAt: expiresAt.toISOString() };
}

export async function verifyLogin(address: string, nonce: string, signature: string) {
  if (!isAddress(address) || !/^0x[a-fA-F0-9]+$/.test(signature)) throw unauthorized("BAD_REQUEST", "invalid address or signature");
  const rec = await prisma.authNonce.findUnique({ where: { nonce } });
  if (!rec || rec.address !== address.toLowerCase()) throw unauthorized("NONCE_INVALID", "unknown nonce");
  if (rec.usedAt) throw unauthorized("NONCE_USED", "nonce already used");
  if (rec.expiresAt.getTime() < Date.now()) throw unauthorized("NONCE_EXPIRED", "nonce expired");

  const message = loginMessage(address, nonce, rec.createdAt.toISOString());
  let recovered: string;
  try {
    recovered = ethers.verifyMessage(message, signature);
  } catch {
    throw unauthorized("SIGNATURE_INVALID", "signature does not match message");
  }
  if (recovered.toLowerCase() !== address.toLowerCase()) throw unauthorized("SIGNATURE_INVALID", "signature does not match address");

  // single-use: only one concurrent verification can consume the nonce
  const consumed = await prisma.authNonce.updateMany({ where: { nonce, usedAt: null }, data: { usedAt: new Date() } });
  if (consumed.count !== 1) throw unauthorized("NONCE_USED", "nonce already used");

  const role = roleForAddress(address);
  const { token, expiresAt } = await createSession(address, role);
  return { token, expiresAt, address: address.toLowerCase(), role };
}

/** Demo sign-in exists ONLY when PONGO_DEMO_MODE=1 (explicit opt-in for local demos/tests). */
export async function demoLogin(roleRaw: string) {
  const { isDemoEnabled } = await import("./env");
  if (!isDemoEnabled()) throw forbidden("DEMO_DISABLED", "demo sign-in is disabled");
  if (roleRaw !== "SECURITY_LEAD" && roleRaw !== "FINANCE") throw forbidden("BAD_DEMO_ROLE", "demo role must be SECURITY_LEAD or FINANCE");
  const address = roleRaw === "FINANCE" ? DEMO_FINANCE : DEMO_LEAD;
  const { token, expiresAt } = await createSession(address, roleRaw);
  return { token, expiresAt, address, role: roleRaw };
}

function readToken(req: Request): string | null {
  const auth = req.headers.get("authorization");
  if (auth?.toLowerCase().startsWith("bearer ")) return auth.slice(7).trim();
  const cookie = req.headers.get("cookie");
  if (!cookie) return null;
  for (const part of cookie.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === SESSION_COOKIE) return v.join("=");
  }
  return null;
}

export async function sessionFromRequest(req: Request): Promise<SessionInfo | null> {
  const token = readToken(req);
  if (!token) return null;
  const [id, sig] = token.split(".");
  if (!id || !sig || !safeEqual(sig, sign(id))) return null;
  const s = await prisma.session.findUnique({ where: { id } });
  if (!s || s.expiresAt.getTime() < Date.now()) return null;
  // Revalidate role against the current allowlist on every request (revoked staff lose access immediately).
  // Demo sessions (explicit PONGO_DEMO_MODE opt-in) are exempt because their addresses are synthetic.
  const isDemoAddr = s.address === DEMO_LEAD || s.address === DEMO_FINANCE;
  if (isDemoAddr) {
    // Demo sessions are only honoured while demo mode is still explicitly enabled.
    const { isDemoEnabled } = await import("./env");
    if (!isDemoEnabled()) return null;
  }
  const current = roleForAddress(s.address);
  if (!isDemoAddr && current !== s.role) {
    if (current === "USER") return null;
    return { id: s.id, address: s.address, role: current };
  }
  return { id: s.id, address: s.address, role: s.role as Role };
}

export async function requireSession(req: Request): Promise<SessionInfo> {
  const s = await sessionFromRequest(req);
  if (!s) throw unauthorized("UNAUTHENTICATED", "wallet sign-in required");
  return s;
}

export async function requireRole(req: Request, ...roles: Role[]): Promise<SessionInfo> {
  const s = await requireSession(req);
  if (!roles.includes(s.role)) throw forbidden("ROLE_NOT_ALLOWED", `role ${s.role} is not allowed to perform this action`);
  return s;
}

export async function revokeSession(req: Request): Promise<void> {
  const token = readToken(req);
  if (!token) return;
  const [id] = token.split(".");
  if (id) await prisma.session.deleteMany({ where: { id } });
}

export function sessionCookie(token: string, maxAgeSec = SESSION_TTL_MS / 1000): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${secure}`;
}

export function clearSessionCookie(): string {
  return sessionCookie("", 0);
}

export const isStaff = (role: string | null | undefined): boolean => role === "SECURITY_LEAD" || role === "FINANCE";
