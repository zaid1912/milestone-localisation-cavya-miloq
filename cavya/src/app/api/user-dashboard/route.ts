import { NextRequest, NextResponse } from "next/server";
import { User } from "@/types/user-dashboard.types";
import { createAdminClient } from "@/utils/supabase/admin";

/**
 * GET handler for fetching users data
 */
export async function GET(req: NextRequest) {
  try {
    const supabase = createAdminClient();
    const searchParams = req.nextUrl.searchParams;
    const limit = parseInt(searchParams.get("limit") || "100");
    const offset = parseInt(searchParams.get("offset") || "0");
    const status = searchParams.get("status"); // "paid" | "free" | null
    const search = searchParams.get("search")?.toLowerCase();

    // Fetch ALL users (max 1000 — can paginate here if needed for scale)
    const allUsers = [];
    let page = 1;
    const perPage = 100;

    while (true) {
      const { data, error } = await supabase.auth.admin.listUsers({
        page,
        perPage,
      });

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }

      allUsers.push(...data.users);
      if (data.users.length < perPage) break;
      page++;
    }

    // Apply search filter
    const filteredAuthUsers = allUsers.filter((authUser) => {
      const email = authUser.email?.toLowerCase() || "";
      const firstName = authUser.user_metadata?.first_name?.toLowerCase() || "";
      const lastName = authUser.user_metadata?.last_name?.toLowerCase() || "";
      const name = authUser.user_metadata?.name?.toLowerCase() || "";
      if (!search) return true;
      return (
        email.includes(search) ||
        name.includes(search) ||
        firstName.includes(search) ||
        lastName.includes(search)
      );
    });

    // Fetch and format metadata, payments, etc.
    const formattedUsers = await Promise.all(
      filteredAuthUsers.map(async (authUser) => {
        const userId = authUser.id;

        const { data: userMeta } = await supabase
          .from("user_meta")
          .select("*")
          .eq("id", userId)
          .single();
        type RoleResponse = { roles: { role_type: "superadmin" | "user" } };

        // Fetch user roles
        const { data: rolesData, error: rolesError } = (await supabase
          .from("user_roles")
          .select("roles(role_type)")
          .eq("user_id", userId)) as {
          data: RoleResponse[] | null;
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          error: any;
        };
        if (rolesError) {
          console.error("Error fetching user roles:", rolesError);
          return null; // Skip this user if there's an error
        }
        const roles = rolesData?.map((r) => r.roles.role_type) || [];
        const role = roles.includes("superadmin") ? "superadmin" : "user";
        const isAdmin = role.includes("superadmin");
        const { data: transactions } = await supabase
          .from("transactions")
          .select("*")
          .eq("user_id", userId);

        const amountSpent =
          transactions?.reduce((sum, tx) => sum + tx.amount, 0) || 0;
        const user: User = {
          id: userId,
          first_name:
            authUser.user_metadata?.first_name ||
            authUser.user_metadata?.name ||
            `User ${userId.substring(0, 6)}`,
          last_name: authUser.user_metadata?.last_name || "",
          email: authUser.email || "",
          credits: userMeta?.credits || 0,
          ip: userMeta?.last_login_ip,
          status: amountSpent > 0 ? "paid" : "free",
          signUpDate: new Date(authUser.created_at).toISOString().split("T")[0],
          emailVerified: authUser.email_confirmed_at !== null,
          authProvider: authUser.app_metadata?.provider || "email",
          amountSpent,
          isAdmin: isAdmin,
          marketingEnabled: userMeta?.email_opt_in || false,
          userRoleLabel: userMeta?.user_role_label || undefined,
          paymentHistory:
            transactions?.map((tx) => ({
              date: new Date(tx.created_at).toISOString().split("T")[0],
              amount: tx.amount,
              description: tx.package_name || "Payment",
            })) || [],
        };

        return user;
      })
    );

    // Final filter by `status`
    const statusFilteredUsers = status
      ? formattedUsers.filter((user) => user!.status === status)
      : formattedUsers;

    // Apply pagination AFTER filtering
    const paginatedUsers = statusFilteredUsers.slice(offset, offset + limit);

    return NextResponse.json({
      users: paginatedUsers,
      total: statusFilteredUsers.length,
      page: Math.floor(offset / limit) + 1,
      totalPages: Math.ceil(statusFilteredUsers.length / limit),
    });
  } catch (error) {
    console.error("Error fetching users:", error);
    return NextResponse.json(
      { error: "Failed to fetch users" },
      { status: 500 }
    );
  }
}
export async function PATCH(req: NextRequest) {
  try {
    const supabase = createAdminClient();
    const body = await req.json();
    const { id, first_name, last_name, isAdmin, marketingEnabled } = body;

    if (!id) {
      return NextResponse.json(
        { error: "Missing required field: id" },
        { status: 400 }
      );
    }

    // Update user metadata
    const { error: updateUserError } = await supabase.auth.admin.updateUserById(
      id,
      {
        user_metadata: {
          first_name,
          last_name,
        },
      }
    );

    if (updateUserError) {
      console.error("User update error:", updateUserError);
      return NextResponse.json(
        { error: updateUserError.message },
        { status: 500 }
      );
    }

    // Update admin role if necessary
    if (typeof isAdmin === "boolean") {
      // Fetch the correct role_id based on the boolean value
      const { data: role, error: roleError } = await supabase
        .from("roles")
        .select("role_id")
        .eq("role_type", isAdmin ? "superadmin" : "user")
        .single();

      if (roleError || !role) {
        console.error("Error fetching role:", roleError);
        return NextResponse.json(
          { error: "Failed to find role" },
          { status: 500 }
        );
      }

      // Check if the user already has the target role
      const { data: existingRoles, error: roleFetchError } = await supabase
        .from("user_roles")
        .select("role_id")
        .eq("user_id", id);

      if (roleFetchError) {
        console.error("Error fetching user roles:", roleFetchError);
        return NextResponse.json(
          { error: "Failed to fetch user roles" },
          { status: 500 }
        );
      }

      // Update role if it's different
      if (!existingRoles?.some((r) => r.role_id === role.role_id)) {
        const { error: updateRoleError } = await supabase
          .from("user_roles")
          .update({ role_id: role.role_id })
          .eq("user_id", id);

        if (updateRoleError) {
          console.error("Error updating user role:", updateRoleError);
          return NextResponse.json(
            { error: "Failed to update user role" },
            { status: 500 }
          );
        }
      }
    }

    // Update email marketing opt-in
    if (typeof marketingEnabled === "boolean") {
      const { error: updateMetaError } = await supabase
        .from("user_meta")
        .update({ email_opt_in: marketingEnabled })
        .eq("id", id);

      if (updateMetaError) {
        console.error("Error updating marketing preference:", updateMetaError);
        return NextResponse.json(
          { error: "Failed to update marketing preference" },
          { status: 500 }
        );
      }
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error updating user:", error);
    return NextResponse.json(
      { error: "Failed to update user" },
      { status: 500 }
    );
  }
}
