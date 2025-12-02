// utils/auth.ts
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "./supabase/server";

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export async function getUserWithRoles(req: NextRequest) {
  const supabase = createClient(); // this uses the user's session

  const {
    data: { user },
    error: userError,
  } = await (await supabase).auth.getUser();

  if (userError || !user) return null;

  const { data: rolesData, error: rolesError } = await (await supabase)
    .from("user_roles")
    .select("roles(role_type)")
    .eq("user_id", user.id);

  if (rolesError || !rolesData) return null;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const roles = rolesData.map((r: any) => r.roles.role_type);
  return { user, roles };
}

export async function isUserSuperAdmin(req: NextRequest) {
  const result = await getUserWithRoles(req);
  if (!result) return false;

  return result.roles.includes("superadmin");
}

export async function isMarketingRole(req: NextRequest) {
    const result = await getUserWithRoles(req);
    if (!result) return false;
    return result.roles.includes("marketing");
}

export async function withAdminAuth(
  req: NextRequest,
  handler: (req: NextRequest) => Promise<Response>
) {
  const isSuperAdmin = await isUserSuperAdmin(req);
  const isMarketing = await isMarketingRole(req);

  if (!isSuperAdmin && !isMarketing) {
    return NextResponse.json(
      { error: "Unauthorized: Super Admin access required" },
      { status: 403 }
    );
  }

  return handler(req);
}
