import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const allowedOrigins = [
  "https://flamingsecurity.com",
  "https://www.flamingsecurity.com",
   "https://flamingsecurity.com.ng",
   "https://www.flamingsecurity.com.ng",
  "https://security-website-jynx-biodata-expan-flax.vercel.app",
  "https://security-website-fawn.vercel.app",
];

const getCorsHeaders = (origin: string | null) => {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };

  if (origin && allowedOrigins.includes(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
  }

  return headers;
};

async function hashToken(token: string): Promise<string> {
  const data = new TextEncoder().encode(token);
  const hash = await crypto.subtle.digest("SHA-256", data);

  return Array.from(new Uint8Array(hash))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

Deno.serve(async (req) => {
  const origin = req.headers.get("Origin");
  const corsHeaders = getCorsHeaders(origin);

  const respond = (body: Record<string, unknown>, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json",
      },
    });

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    if (req.method !== "POST") {
      return respond({ error: "Method not allowed." }, 405);
    }

    if (!origin || !allowedOrigins.includes(origin)) {
      return respond({ error: "Origin not allowed." }, 403);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !serviceKey) {
      return respond({ error: "Server configuration error." }, 500);
    }

    const supabase = createClient(supabaseUrl, serviceKey);

    const form = await req.formData();

    const token = form.get("token");
    const biodataValue = form.get("biodata");
    const welfareValue = form.get("welfare");
    const photo = form.get("passport_photo");

    if (
      typeof token !== "string" ||
      !/^[a-f0-9]{64}$/i.test(token)
    ) {
      return respond({ error: "Invalid invitation link." }, 400);
    }

    if (
      typeof biodataValue !== "string" ||
      typeof welfareValue !== "string"
    ) {
      return respond({
        error: "Biodata and welfare information are required.",
      }, 400);
    }

    let biodata: Record<string, unknown>;
    let welfare: Record<string, unknown>;

    try {
      biodata = JSON.parse(biodataValue);
      welfare = JSON.parse(welfareValue);

      if (
        !biodata ||
        typeof biodata !== "object" ||
        Array.isArray(biodata) ||
        !welfare ||
        typeof welfare !== "object" ||
        Array.isArray(welfare)
      ) {
        return respond({
          error: "Invalid biodata or welfare information.",
        }, 400);
      }
    } catch {
      return respond({
        error: "Invalid biodata or welfare information.",
      }, 400);
    }

    if (
      welfare.welfare_consent !== true &&
      welfare.welfare_consent !== "true"
    ) {
      return respond({
        error: "Welfare consent is required.",
      }, 400);
    }

    if (
      !photo ||
      typeof photo === "string" ||
      typeof photo.size !== "number"
    ) {
      return respond({
        error: "Passport photograph is required.",
      }, 400);
    }

    if (photo.size < 1 || photo.size > 5 * 1024 * 1024) {
      return respond({
        error: "Passport photograph must not exceed 5 MB.",
      }, 400);
    }

    const allowedTypes: Record<string, string> = {
      "image/jpeg": "jpg",
      "image/png": "png",
      "image/webp": "webp",
    };

    const extension = allowedTypes[photo.type];

    if (!extension) {
      return respond({
        error: "Only JPEG, PNG and WebP photographs are accepted.",
      }, 400);
    }

    const tokenHash = await hashToken(token);

    const { data: invitation, error: invitationError } = await supabase
      .from("biodata_invitations")
      .select("id, operative_id, expires_at, used_at, revoked_at")
      .eq("token_hash", tokenHash)
      .maybeSingle();

    if (invitationError || !invitation) {
      return respond({ error: "Invalid invitation." }, 400);
    }

    if (
      invitation.used_at ||
      invitation.revoked_at ||
      new Date(invitation.expires_at).getTime() <= Date.now()
    ) {
      return respond({
        error: "This invitation has expired or already been used.",
      }, 400);
    }

    const { data: operative, error: operativeError } = await supabase
      .from("operatives")
      .select("id, status")
      .eq("id", invitation.operative_id)
      .maybeSingle();

    if (
      operativeError ||
      !operative ||
      operative.status !== "approved"
    ) {
      return respond({
        error: "This applicant is not approved.",
      }, 403);
    }

    const photoPath =
      `${operative.id}/${crypto.randomUUID()}.${extension}`;

    const { error: uploadError } = await supabase.storage
      .from("operative-passports")
      .upload(photoPath, photo, {
        contentType: photo.type,
        upsert: false,
      });

    if (uploadError) {
      console.error("Photo upload error:", uploadError);

      return respond({
        error: "Could not upload passport photograph.",
      }, 500);
    }

    const { data: operativeId, error: saveError } = await supabase.rpc(
      "complete_operative_biodata",
      {
        p_token_hash: tokenHash,
        p_biodata: biodata,
        p_welfare: welfare,
        p_passport_photo_path: photoPath,
      },
    );

    if (saveError) {
      console.error("Biodata and welfare save error:", saveError);

      const { error: cleanupError } = await supabase.storage
        .from("operative-passports")
        .remove([photoPath]);

      if (cleanupError) {
        console.error("Photo cleanup error:", cleanupError);
      }

      return respond({
        error: "Your information could not be saved. Check your invitation and try again.",
      }, 400);
    }

    return respond({
      message: "Your biodata and welfare information have been submitted successfully.",
      operative_id: operativeId,
    });

  } catch (error) {
    console.error("Submission error:", error);

    return respond({
      error: "An unexpected error occurred.",
    }, 500);
  }
});