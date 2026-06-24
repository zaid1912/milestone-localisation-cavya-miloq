import { createAdminClient } from "@/utils/supabase/admin";

// A user is "awaiting confirmation" only when user_meta.email_confirmed is
// explicitly false (a new email/password signup).
export function isUnconfirmedRow(
  row: { email_confirmed?: boolean | null } | null | undefined,
): boolean {
  return row?.email_confirmed === false;
}

// Reads user_meta via the service-role client (bypasses RLS) and reports
// whether this user still needs to confirm their email before being let in.
export async function isAwaitingEmailConfirmation(
  userId: string,
): Promise<boolean> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("user_meta")
    .select("email_confirmed")
    .eq("id", userId)
    .single();

  if (error) return false; // fail open — never block on a read error
  return isUnconfirmedRow(data);
}
