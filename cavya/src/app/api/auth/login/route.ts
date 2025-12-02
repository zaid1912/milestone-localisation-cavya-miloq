import { getIp } from "@/utils/getIps";
import { createAdminClient } from "@/utils/supabase/admin";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function POST(req: any) {
  try {
    const supabase = createAdminClient();
    const ip = getIp(req);

    const { email, password } = await req.json();

    if (!email || !password) {
      return Response.json(
        { error: "Email and password are required" },
        { status: 400 }
      );
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    console.log("data", data);

    if (error) {
      console.error("Authentication error:", error.message);
      return Response.json({ error: error.message }, { status: 401 });
    }
    const userId = data.user?.id;
    if (userId) {
      const { error: updateError } = await supabase
        .from("user_meta")
        .update({ last_login_ip: ip })
        .eq("id", userId);

      if (updateError) {
        console.error("Failed to update IP address:", updateError.message);
      }
      console.log("supabase", supabase);
    }

    return Response.json({ success: true });
  } catch (err) {
    console.error("Unexpected server error:", err);
    return Response.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
