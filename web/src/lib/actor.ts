import { forbidden } from "./errors";
import { isRole, type Role } from "./constants";

export type Actor = { role: Role; address: string | null };

/**
 * Stage 2 MVP auth: role is sent via the `x-actor-role` header (+ optional `x-actor-address`).
 * shortcut: no wallet-signature verification yet — replaced by a wallet-signed session in Stage 4 audit.
 * Every role-gated action is still written to approval_logs.
 */
export function resolveActor(req: Request): Actor {
  const role = req.headers.get("x-actor-role") ?? "";
  const address = req.headers.get("x-actor-address");
  if (!isRole(role)) throw forbidden("ROLE_REQUIRED", "required header x-actor-role: SECURITY_LEAD | FINANCE");
  if (address && !/^0x[a-fA-F0-9]{40}$/.test(address)) throw forbidden("BAD_ACTOR_ADDRESS", "x-actor-address is not an EVM address");
  return { role, address: address ?? null };
}
