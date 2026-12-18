import "@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "@supabase/server";

const BUCKET_NAME = "lost-found-photos";
const MAX_FILE_SIZE = 5 * 1024 * 1024;

const CATEGORIES = [
  "lost_item",
  "found_item",
  "missing_person_child",
  "missing_parent",
];

function reply(message: string, status = 200, data = {}) {
  return Response.json(
    { success: status < 400, message, ...data },
    { status },
  );
}

function getExtension(type: string): string {
  const extensions: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
  };

  return extensions[type] || "jpg";
}

async function uploadPhoto(
  supabase: any,
  file: File,
): Promise<string> {
  const extension = getExtension(file.type);
  const path = `flaming-security/${crypto.randomUUID()}.${extension}`;

  const { error } = await supabase.storage
    .from(BUCKET_NAME)
    .upload(path, file, {
      contentType: file.type,
      cacheControl: "0",
      upsert: false,
    });

  if (error) {
    console.error("Supabase photo upload error:", error);
    throw new Error("Photo upload failed.");
  }

  return path;
}

async function deletePhoto(
  supabase: any,
  path: string,
) {
  const { error } = await supabase.storage
    .from(BUCKET_NAME)
    .remove([path]);

  if (error) {
    console.error("Photo cleanup error:", error);
  }
}

export default {
  fetch: withSupabase(
    { auth: ["publishable", "secret"] },
    async (req, ctx) => {
      if (req.method !== "POST") {
        return reply("Method not allowed.", 405);
      }

      let uploadedPath: string | null = null;

      try {
        const form = await req.formData();

        const value = (...keys: string[]): string | null => {
          for (const key of keys) {
            const item = form.get(key);

            if (typeof item === "string" && item.trim()) {
              return item.trim();
            }
          }

          return null;
        };

        const getPhoto = (...keys: string[]): File | null => {
          for (const key of keys) {
            const item = form.get(key);

            if (item instanceof File && item.size > 0) {
              return item;
            }
          }

          return null;
        };

        const dateValue = (...keys: string[]): string | null => {
          const raw = value(...keys);

          if (!raw) return null;

          const date = new Date(raw);

          if (Number.isNaN(date.getTime())) {
            throw new Error("Enter a valid date.");
          }

          return date.toISOString();
        };

        const category = value("category");

        if (!category || !CATEGORIES.includes(category)) {
          return reply("Select a valid report category.", 400);
        }

        const reporterName = value("reporter_name", "reporterName");
        const reporterPhone = value("reporter_phone", "reporterPhone");

        if (!reporterName || !reporterPhone) {
          return reply("Reporter name and phone are required.", 400);
        }

        if (reporterName.length > 150 || reporterPhone.length > 40) {
          return reply("Reporter information is too long.", 400);
        }

        const reporterEmail = value("reporter_email", "reporterEmail");

        const report: Record<string, unknown> = {
          category,
          reporter_name: reporterName,
          reporter_phone: reporterPhone,
          reporter_email: reporterEmail,
          photo_url: null,
          photo_public_id: null,
        };

        let photo: File | null = null;

        if (category === "lost_item") {
          const itemName = value("lostItemName", "item_name");
          const description = value(
            "lostItemDescription",
            "description",
          );

          if (!itemName || !description) {
            return reply(
              "Enter the lost item's name and description.",
              400,
            );
          }

          report.item_name = itemName;
          report.item_type = value("lostItemType", "item_type");
          report.item_brand = value("lostItemBrand", "item_brand");
          report.item_color = value("lostItemColour", "item_color");
          report.identifying_marks = value(
            "lostItemMarks",
            "identifying_marks",
          );
          report.description = description;
          report.lost_location = value("lostLocation", "lost_location");
          report.lost_date = dateValue("lostDate", "lost_date");

          photo = getPhoto("lostItemPhoto", "photo");
        }

        if (category === "found_item") {
          const itemName = value("foundItemName", "item_name");
          const description = value(
            "foundItemDescription",
            "description",
          );
          const foundLocation = value(
            "foundLocation",
            "found_location",
          );

          if (!itemName || !description || !foundLocation) {
            return reply(
              "Enter the found item's name, description and location.",
              400,
            );
          }

          report.item_name = itemName;
          report.item_type = value("foundItemType", "item_type");
          report.item_brand = value("foundItemBrand", "item_brand");
          report.item_color = value("foundItemColour", "item_color");
          report.identifying_marks = value(
            "foundItemMarks",
            "identifying_marks",
          );
          report.description = description;
          report.found_location = foundLocation;
          report.found_date = dateValue("foundDate", "found_date");

          photo = getPhoto("foundItemPhoto", "photo");
        }

        if (
          category === "missing_person_child" ||
          category === "missing_parent"
        ) {
          const isParent = category === "missing_parent";

          const name = isParent
            ? value("parentName", "subject_name")
            : value("personName", "subject_name");

          const ageValue = isParent
            ? value("parentAge", "subject_age")
            : value("personAge", "subject_age");

          const gender = isParent
            ? value("parentGender", "gender")
            : value("personGender", "gender");

          const clothing = isParent
            ? value("parentClothing", "clothing_description")
            : value("personClothing", "clothing_description");

          const appearance = isParent
            ? value("parentAppearance", "physical_description")
            : value("personAppearance", "physical_description");

          const location = isParent
            ? value("parentLocation", "last_seen_location")
            : value("personLocation", "last_seen_location");

          const date = isParent
            ? dateValue("parentDate", "last_seen_date")
            : dateValue("personDate", "last_seen_date");

          if (!name || !appearance || !location) {
            return reply(
              "Enter the person's name, appearance and last seen location.",
              400,
            );
          }

          let age: number | null = null;

          if (ageValue) {
            age = Number(ageValue);

            if (!Number.isInteger(age) || age < 0 || age > 120) {
              return reply("Enter a valid age.", 400);
            }
          }

          report.subject_name = name;
          report.subject_age = age;
          report.gender = gender;
          report.physical_description = appearance;
          report.clothing_description = clothing;
          report.last_seen_location = location;
          report.last_seen_date = date;

          report.relationship_to_person = value(
            "relationship",
            "relationship_to_person",
          );

          photo = isParent
            ? getPhoto("parentPhoto", "photo")
            : getPhoto("personPhoto", "photo");
        }

        if (photo) {
          if (
            !["image/jpeg", "image/png", "image/webp"].includes(photo.type)
          ) {
            return reply(
              "Only JPG, PNG and WebP photos are allowed.",
              400,
            );
          }

          if (photo.size > MAX_FILE_SIZE) {
            return reply("Photo must not exceed 5MB.", 400);
          }

          uploadedPath = await uploadPhoto(
            ctx.supabaseAdmin,
            photo,
          );

          // Store the private Storage path, not a public URL.
          report.photo_url = uploadedPath;
          report.photo_public_id = uploadedPath;
        }

        console.log("REPORT FIELD CHECK:", {
          category: report.category,
          item_name: report.item_name,
          item_type: report.item_type,
          item_brand: report.item_brand,
          description: report.description,
          lost_location: report.lost_location,
        });

        const { data, error } = await ctx.supabaseAdmin
          .from("lost_found_reports")
          .insert(report)
          .select("reference_number")
          .single();

        if (error) {
          console.error("Database error:", error);

          if (uploadedPath) {
            await deletePhoto(ctx.supabaseAdmin, uploadedPath);
          }

          return reply("Unable to submit your report.", 500);
        }

        return reply(
          "Your report was submitted successfully.",
          201,
          { reference_number: data.reference_number },
        );

      } catch (error) {
        console.error("Submission error:", error);

        if (uploadedPath) {
          await deletePhoto(ctx.supabaseAdmin, uploadedPath);
        }

        return reply(
          error instanceof Error
            ? error.message
            : "Something went wrong. Please try again.",
          500,
        );
      }
    },
  ),
};