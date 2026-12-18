
document.addEventListener("DOMContentLoaded", () => {
  const form = document.getElementById("lostFoundForm");
  const category = document.getElementById("category");
  const submitButton = document.getElementById("submitReport");
  const message = document.getElementById("reportMessage");

  if (!form || !category || !submitButton || !message) {
    console.error("Lost & Found: Required form elements are missing.");
    return;
  }

  const sections = {
    lost_item: document.getElementById("lostItemFields"),
    found_item: document.getElementById("foundItemFields"),
    missing_person_child: document.getElementById("missingPersonFields"),
    missing_parent: document.getElementById("missingParentFields")
  };

  const reporterFields = document.getElementById("reporterFields");
  const submitArea = document.getElementById("submitArea");
  const relationshipField = document.getElementById("relationshipField");

  const requiredFields = {
    lost_item: ["lostItemName", "lostItemDescription"],
    found_item: ["foundItemName", "foundItemDescription", "foundLocation"],
    missing_person_child: ["personName", "personAppearance", "personLocation"],
    missing_parent: ["parentName", "parentAppearance", "parentLocation"]
  };

  function updateCategory(clearMessage = true) {
    const selected = category.value;

    Object.entries(sections).forEach(([key, section]) => {
      if (!section) return;

      const isActive = key === selected;

      section.hidden = !isActive;

      section.querySelectorAll("input, select, textarea").forEach(field => {
        field.disabled = !isActive;
        field.required = false;
      });
    });

    const hasSelection = Boolean(sections[selected]);

    if (reporterFields) {
      reporterFields.hidden = !hasSelection;

      reporterFields.querySelectorAll("input, select, textarea").forEach(field => {
        field.disabled = !hasSelection;
      });
    }

    if (submitArea) {
      submitArea.hidden = !hasSelection;
    }

    const isMissingPerson =
      selected === "missing_person_child" ||
      selected === "missing_parent";

    if (relationshipField) {
      relationshipField.hidden = !isMissingPerson;

      relationshipField.querySelectorAll("input, select, textarea").forEach(field => {
        field.disabled = !isMissingPerson;
      });
    }

    if (requiredFields[selected]) {
      requiredFields[selected].forEach(id => {
        const field = document.getElementById(id);
        if (field) field.required = true;
      });
    }

    if (clearMessage) {
      message.textContent = "";
      message.classList.remove("success");
    }
  }

  category.addEventListener("change", () => updateCategory());

  updateCategory();

  function buildSubmission() {
    const data = new FormData();
    const selected = category.value;

    function addField(id, fieldName) {
      const field = document.getElementById(id);

      if (!field || field.disabled) return;

      if (field.type === "file") {
        if (field.files && field.files.length > 0) {
          data.append(fieldName, field.files[0]);
        }
        return;
      }

      if (field.value.trim()) {
        data.append(fieldName, field.value.trim());
      }
    }

    data.append("category", selected);

    addField("reporterName", "reporter_name");
    addField("reporterPhone", "reporter_phone");
    addField("reporterEmail", "reporter_email");

    if (selected === "lost_item") {
      addField("lostItemName", "lostItemName");
      addField("lostItemType", "lostItemType");
      addField("lostItemBrand", "lostItemBrand");
      addField("lostItemColour", "lostItemColour");
      addField("lostItemMarks", "lostItemMarks");
      addField("lostItemDescription", "lostItemDescription");
      addField("lostLocation", "lostLocation");
      addField("lostDate", "lostDate");
      addField("lostItemPhoto", "lostItemPhoto");
    }

    if (selected === "found_item") {
      addField("foundItemName", "foundItemName");
      addField("foundItemType", "foundItemType");
      addField("foundItemBrand", "foundItemBrand");
      addField("foundItemColour", "foundItemColour");
      addField("foundItemMarks", "foundItemMarks");
      addField("foundItemDescription", "foundItemDescription");
      addField("foundLocation", "foundLocation");
      addField("foundDate", "foundDate");
      addField("foundItemPhoto", "foundItemPhoto");
    }

    if (selected === "missing_person_child") {
      addField("personName", "personName");
      addField("personAge", "personAge");
      addField("personGender", "personGender");
      addField("personClothing", "personClothing");
      addField("personAppearance", "personAppearance");
      addField("personLocation", "personLocation");
      addField("personDate", "personDate");
      addField("personPhoto", "personPhoto");
      addField("relationship", "relationship");
    }

    if (selected === "missing_parent") {
      addField("parentName", "parentName");
      addField("parentAge", "parentAge");
      addField("parentGender", "parentGender");
      addField("parentClothing", "parentClothing");
      addField("parentAppearance", "parentAppearance");
      addField("parentLocation", "parentLocation");
      addField("parentDate", "parentDate");
      addField("parentPhoto", "parentPhoto");
      addField("relationship", "relationship");
    }

    return data;
  }

  form.addEventListener("submit", async event => {
    event.preventDefault();

    if (!category.value || !sections[category.value]) {
      message.textContent = "Please select a report category.";
      return;
    }

    if (!form.reportValidity()) return;

    if (!window.supabaseClient || !window.supabaseClient.functions) {
      message.textContent = "Connection error. Please refresh and try again.";
      return;
    }

    const selectedCategory = category.value;
    const originalButtonText = submitButton.textContent;

    submitButton.disabled = true;
    submitButton.textContent = "Submitting...";
    message.textContent = "Submitting your report. Please wait.";
    message.classList.remove("success");

    try {
      const submission = buildSubmission();

      const { data, error } =
        await window.supabaseClient.functions.invoke(
          "submit-lost-found-report",
          { body: submission }
        );

      if (error) {
        console.error("Supabase submission error:", error);
        throw new Error(
          error.message || "Unable to submit your report. Please try again."
        );
      }

      if (!data || !data.success) {
        throw new Error(
          data?.message || "Your report could not be submitted."
        );
      }

      if (!data.reference_number) {
        console.error("Submission response missing reference number:", data);
        throw new Error(
          "Your report was submitted, but the reference number was not returned. Please contact the administrator."
        );
      }

      // Reset fields but retain the selected category.
      form.reset();
      category.value = selectedCategory;

      // Keep the form area visible for the confirmation.
      updateCategory(false);

      message.textContent =
        `${data.message || "Your report was submitted successfully."} Reference number: ${data.reference_number}`;

      message.classList.add("success");

      window.scrollTo({
        top: message.getBoundingClientRect().top + window.scrollY - 120,
        behavior: "smooth"
      });

    } catch (error) {
      console.error("Report submission failed:", error);

      message.textContent =
        error.message || "Something went wrong. Please try again.";

      message.classList.remove("success");

    } finally {
      submitButton.disabled = false;
      submitButton.textContent = originalButtonText;
    }
  });

  // Mobile navigation.
  const navToggle = document.querySelector(".nav-toggle");
  const navLinks = document.querySelector(".nav-links");

  if (navToggle && navLinks) {
    navToggle.addEventListener("click", () => {
      const isOpen = navLinks.classList.toggle("active");
      navToggle.setAttribute("aria-expanded", String(isOpen));
    });
  }

  // Footer year.
  const year = document.getElementById("year");

  if (year) {
    year.textContent = new Date().getFullYear();
  }
});