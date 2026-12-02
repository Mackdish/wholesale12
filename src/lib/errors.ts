/** Human labels for each staff role. */
export const ROLE_LABELS: Record<string, string> = {
  admin: "Admin",
  manager: "Manager",
  cashier: "Cashier",
  storekeeper: "Store Keeper",
  accountant: "Accountant",
};

export function roleLabel(roles: string[]): string {
  if (roles.length === 0) return "No role";
  return roles.map((r) => ROLE_LABELS[r] ?? r).join(", ");
}

/** True when the database refused the action because of the user's role. */
export function isPermissionError(e: unknown): boolean {
  const err = e as { code?: string; message?: string } | null;
  if (!err) return false;
  if (err.code === "42501") return true;
  const msg = (err.message ?? "").toLowerCase().trim();
  return msg.includes("row-level security") || msg.includes("permission denied") || msg === "forbidden";
}

export const PERMISSION_MESSAGE =
  "Your account's role isn't allowed to do this. Check which account you're signed in with (shown at the bottom of the menu), or ask an Admin to change your role.";

/** Turns any error into a message staff can understand. */
export function errorMessage(e: unknown): string {
  if (isPermissionError(e)) return PERMISSION_MESSAGE;
  const msg = (e as { message?: string } | null)?.message;
  return msg || "Something went wrong. Please try again.";
}
