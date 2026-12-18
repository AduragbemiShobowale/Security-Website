
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const BUCKET_NAME = "lost-found-photos";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const respond = (message: string, status: number) =>
    new Response(JSON.stringify({ error: message }), {
      status,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json",
      },
    });

  try {
    if (req.method !== "POST") {
      return respond("Method not allowed.", 405);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !serviceRoleKey) {
      return respond("Required server secrets are not configured.", 500);
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey);

    // Verify signed-in administrator.
    const jwt = (req.headers.get("Authorization") || "")
      .replace(/^Bearer\s+/i, "");

    const { data: userData, error: userError } = jwt
      ? await supabase.auth.getUser(jwt)
      : { data: { user: null }, error: null };

    if (userError || !userData?.user) {
      return respond("Sign in as an administrator.", 401);
    }

    // Confirm administrator role.
    const { data: admin, error: adminError } = await supabase
      .from("admin_users")
      .select("role")
      .eq("user_id", userData.user.id)
      .in("role", ["admin", "super_admin"])
      .maybeSingle();

    if (adminError) {
      console.error("Admin verification error:", adminError);
      return respond("Unable to verify administrator access.", 500);
    }

    if (!admin) {
      return respond("Administrator access required.", 403);
    }

    // Validate report ID.
    const body = await req.json().catch(() => ({}));
    const reportId = body?.report_id;

    if (
      !reportId ||
      typeof reportId !== "string" ||
      !reportId.trim()
    ) {
      return respond("A valid report ID is required.", 400);
    }

    // Retrieve photo details.
    const { data: report, error } = await supabase
      .from("lost_found_reports")
      .select("photo_url, photo_public_id")
      .eq("id", reportId)
      .maybeSingle();

    if (error) {
      console.error("Report lookup error:", error);
      return respond("Unable to retrieve report.", 500);
    }

    if (!report) {
      return respond("Report not found.", 404);
    }

    const photoPath = report.photo_public_id || report.photo_url;

    if (!photoPath) {
      return respond("This report has no photo.", 404);
    }

    // Only accept paths inside our designated folder.
    if (
      typeof photoPath !== "string" ||
      !photoPath.startsWith("flaming-security/") ||
      photoPath.includes("..") ||
      photoPath.includes("\\") ||
      photoPath.includes("?") ||
      photoPath.includes("#")
    ) {
      return respond(
        "This photo is not stored in the new private storage system.",
        404,
      );
    }

    // Download through the server using the service-role client.
    // This happens only after administrator verification.
    const { data: photo, error: photoError } = await supabase.storage
      .from(BUCKET_NAME)
      .download(photoPath);

    if (photoError || !photo) {
      console.error("Private Storage download error:", photoError);
      return respond("Unable to retrieve the private photo.", 404);
    }

    const contentType = photo.type || "image/jpeg";

    if (
      !["image/jpeg", "image/png", "image/webp"].includes(contentType)
    ) {
      return respond("The stored file is not a valid image.", 415);
    }

    // Return image bytes without exposing a public URL.
    return new Response(photo.stream(), {
      status: 200,
      headers: {
        ...corsHeaders,
        "Content-Type": contentType,
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
      },
    });

  } catch (error) {
    console.error("Private photo function error:", error);
    return respond("An unexpected error occurred.", 500);
  }
});