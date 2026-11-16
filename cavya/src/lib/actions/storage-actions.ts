"use server";

import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/admin";

const BUCKET = "pdf-uploads";
const ALLOWED_FOLDERS = ["style-guides", "glossary", "analyser"] as const;
type UploadFolder = (typeof ALLOWED_FOLDERS)[number];

/**
 * Issues a one-time signed upload URL for the current user.
 * The service-role key stays on the server; the browser only receives
 * a short-lived token scoped to a single object path.
 */
export async function createSignedFileUpload(
  folder: UploadFolder,
  originalFileName: string
): Promise<{ path: string; token: string; publicUrl: string }> {
  if (!ALLOWED_FOLDERS.includes(folder)) {
    throw new Error("Invalid upload folder");
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    throw new Error("Unauthorized");
  }

  const fileExt = (originalFileName.split(".").pop() || "bin").replace(
    /[^a-zA-Z0-9]/g,
    ""
  );
  const path = `${folder}/${user.id}-${Date.now()}.${fileExt}`;

  const admin = createAdminClient();
  const { data, error } = await admin.storage
    .from(BUCKET)
    .createSignedUploadUrl(path);

  if (error || !data) {
    console.error("Error creating signed upload URL:", error);
    throw new Error("Failed to prepare file upload");
  }

  const {
    data: { publicUrl },
  } = admin.storage.from(BUCKET).getPublicUrl(path);

  return { path: data.path, token: data.token, publicUrl };
}
