import { forbidden } from "./errors";
import { isRole, type Role } from "./constants";

export type Actor = { role: Role; address: string | null };

/**
 * Auth MVP Tahap 2: role dikirim lewat header `x-actor-role` (+ opsional `x-actor-address`).
 * shortcut: belum ada verifikasi tanda tangan wallet — diganti session wallet-signed di Tahap 3/4.
 * Semua aksi role-gated tetap dicatat ke approval_logs.
 */
export function resolveActor(req: Request): Actor {
  const role = req.headers.get("x-actor-role") ?? "";
  const address = req.headers.get("x-actor-address");
  if (!isRole(role)) throw forbidden("ROLE_REQUIRED", "header x-actor-role wajib: SECURITY_LEAD | FINANCE");
  if (address && !/^0x[a-fA-F0-9]{40}$/.test(address)) throw forbidden("BAD_ACTOR_ADDRESS", "x-actor-address bukan alamat EVM");
  return { role, address: address ?? null };
}
