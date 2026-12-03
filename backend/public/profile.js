const token = sessionStorage.getItem("authToken");

if (!token) {
  window.location.replace("/");
}

const profileStatus = document.getElementById("profileStatus");
const profileContent = document.getElementById("profileContent");
const profileHeading = document.getElementById("profileHeading");
const profileMessage = document.getElementById("profileMessage");

const profileCompleteness = document.getElementById("profileCompleteness");
const completenessLabel = document.getElementById("completenessLabel");
const completenessCount = document.getElementById("completenessCount");
const completenessBar = document.getElementById("completenessBar");

const profileForm = document.getElementById("profileForm");
const saveButton = document.getElementById("saveButton");

const nameInput = document.getElementById("name");
const emailInput = document.getElementById("email");
const roleInput = document.getElementById("role");
const phoneInput = document.getElementById("phone");
const locationInput = document.getElementById("location");
const birthDateInput = document.getElementById("birthDate");
const preferredJobInput = document.getElementById("preferredJob");
const companyNameInput = document.getElementById("companyName");
const companyLocationInput = document.getElementById("companyLocation");

const applicantFields = document.getElementById("applicantFields");
const employerFields = document.getElementById("employerFields");

const profilePicture = document.getElementById("profilePicture");
const pictureFallback = document.getElementById("profilePictureFallback");
const pictureFile = document.getElementById("pictureFile");
const pictureFileName = document.getElementById("pictureFileName");
const removePictureButton = document.getElementById("removePictureButton");

const resumeSection = document.getElementById("resumeSection");
const resumeFile = document.getElementById("resumeFile");
const resumeFileName = document.getElementById("resumeFileName");
const downloadResumeButton = document.getElementById("downloadResumeButton");
const removeResumeButton = document.getElementById("removeResumeButton");

const activitySection = document.getElementById("activitySection");
const activityHeading = document.getElementById("activityHeading");
const activityDescription = document.getElementById("activityDescription");
const activityList = document.getElementById("activityList");

let role = "";
let saved = {};
let hasPicture = false;
let hasResume = false;
let busy = false;

function showMessage(text, type = "") {
  profileMessage.textContent = text;
  profileMessage.className = "message" + (type ? " " + type : "");
}

function textValue(value) {
  return value == null ? "" : String(value);
}

function filled(value) {
  return Boolean(textValue(value).trim());
}

async function apiFetch(url, options = {}) {
  const headers = new Headers(options.headers || {});
  headers.set("Authorization", "Bearer " + token);
  return fetch(url, { ...options, headers });
}

function currentValues() {
  const values = {
    name: nameInput.value.trim(),
    phone_number: phoneInput.value.trim(),
    location: locationInput.value.trim(),
    birth_date: birthDateInput.value
  };

  if (role === "applicant") {
    values.preferred_job = preferredJobInput.value.trim();
  } else if (role === "employer") {
    values.company_name = companyNameInput.value.trim();
    values.company_location = companyLocationInput.value.trim();
  }

  return values;
}

function updateCompleteness() {
  const checks = [
    filled(nameInput.value),
    filled(phoneInput.value),
    filled(locationInput.value),
    filled(birthDateInput.value),
    hasPicture
  ];

  if (role === "applicant") {
    checks.push(filled(preferredJobInput.value), hasResume);
  } else if (role === "employer") {
    checks.push(filled(companyNameInput.value), filled(companyLocationInput.value));
  }

  const total = checks.length;
  const done = checks.filter(Boolean).length;
  const percent = total === 0 ? 0 : Math.round((done / total) * 100);

  completenessCount.textContent = done + "/" + total;
  completenessBar.style.width = percent + "%";
  completenessLabel.textContent =
    percent === 100 ? "Profile complete" : "Profile completeness";
  profileCompleteness.hidden = false;
}

async function loadPicture(hasPath, userName) {
  hasPicture = false;
  pictureFileName.textContent = "No picture selected.";
  removePictureButton.hidden = true;
  profilePicture.hidden = true;
  pictureFallback.hidden = false;

  const initial = (userName || "").trim().charAt(0).toUpperCase();
  pictureFallback.textContent = initial || "?";

  if (!hasPath) return;

  const imageResponse = await apiFetch("/api/profile/picture");
  if (!imageResponse.ok) return;

  if (profilePicture.dataset.objectUrl) {
    URL.revokeObjectURL(profilePicture.dataset.objectUrl);
  }

  const objectUrl = URL.createObjectURL(await imageResponse.blob());
  profilePicture.dataset.objectUrl = objectUrl;
  profilePicture.src = objectUrl;
  profilePicture.hidden = false;
  pictureFallback.hidden = true;
  removePictureButton.hidden = false;
  pictureFileName.textContent = "A profile picture is currently uploaded.";
  hasPicture = true;
}

function showProfileForm(data) {
  const user = data.user;
  const profile = data.profile || {};

  role = user.role;
  saved = {
    name: textValue(user.name),
    phone_number: textValue(profile.phone_number),
    location: textValue(profile.location),
    birth_date: textValue(profile.birth_date)
  };

  profileHeading.textContent = "My Profile";
  if (saved.name) {
    profileHeading.textContent = saved.name + "'s Profile";
  }

  nameInput.value = saved.name;
  emailInput.value = textValue(user.email);
  roleInput.value = role === "employer" ? "Employer" : "Job Applicant";
  phoneInput.value = saved.phone_number;
  locationInput.value = saved.location;
  birthDateInput.value = saved.birth_date;

  if (role === "applicant") {
    saved.preferred_job = textValue(data.applicant && data.applicant.preferred_job);
    preferredJobInput.value = saved.preferred_job;
    applicantFields.hidden = false;
    employerFields.hidden = true;
    companyNameInput.required = false;
    resumeSection.hidden = false;

    hasResume = Boolean(data.applicant && data.applicant.resume_path);
    if (hasResume) {
      resumeFileName.textContent = "A resume is currently uploaded.";
      downloadResumeButton.hidden = false;
      removeResumeButton.hidden = false;
    } else {
      resumeFileName.textContent = "No resume uploaded.";
      downloadResumeButton.hidden = true;
      removeResumeButton.hidden = true;
    }
  } else if (role === "employer") {
    const employer = data.employer || {};
    saved.company_name = textValue(employer.company_name);
    saved.company_location = textValue(employer.company_location);
    companyNameInput.value = saved.company_name;
    companyLocationInput.value = saved.company_location;
    companyNameInput.required = true;
    employerFields.hidden = false;
    applicantFields.hidden = true;
    resumeSection.hidden = true;
    hasResume = false;
  }
}

async function loadActivity() {
  activityList.replaceChildren();
  activitySection.hidden = true;

  try {
    if (role === "applicant") {
      activityHeading.textContent = "My applications";
      activityDescription.textContent =
        "Jobs you have applied to and their current status.";

      const response = await apiFetch("/api/my/applications");
      if (!response.ok) return;
      const data = await response.json();
      const applications = Array.isArray(data.applications) ? data.applications : [];

      activitySection.hidden = false;

      if (applications.length === 0) {
        activityList.textContent = "You have not applied to any jobs yet.";
        return;
      }

      applications.slice(0, 5).forEach(function(item) {
        const card = document.createElement("article");
        card.className = "profile-activity-card";

        const title = document.createElement("h3");
        title.textContent = item.listing_title || "Untitled listing";

        const company = document.createElement("p");
        company.textContent = item.company_name || "Company not listed";

        const meta = document.createElement("p");
        meta.className = "profile-activity-meta";
        meta.textContent =
          "Status: " +
          (item.status || "submitted") +
          (item.applied_at ? " · Applied " + item.applied_at : "");

        card.append(title, company, meta);
        activityList.appendChild(card);
      });
      return;
    }

    if (role === "employer") {
      activityHeading.textContent = "My job listings";
      activityDescription.textContent =
        "Listings associated with your company account.";

      const response = await apiFetch("/api/my/listings");
      if (!response.ok) return;
      const data = await response.json();
      const listings = Array.isArray(data.listings) ? data.listings : [];

      activitySection.hidden = false;

      if (listings.length === 0) {
        activityList.textContent = "You have not created any job listings yet.";
        return;
      }

      listings.slice(0, 5).forEach(function(item) {
        const card = document.createElement("article");
        card.className = "profile-activity-card";

        const title = document.createElement("h3");
        title.textContent = item.title || "Untitled listing";

        const details = document.createElement("p");
        details.textContent = item.pay_rate
          ? "Pay: " + item.pay_rate
          : "Pay not listed";

        const meta = document.createElement("p");
        meta.className = "profile-activity-meta";
        meta.textContent = item.created_at
          ? "Posted " + item.created_at
          : "Posted date unavailable";

        card.append(title, details, meta);
        activityList.appendChild(card);
      });
    }
  } catch (error) {
    console.error("Activity load error:", error);
  }
}

async function loadProfile() {
  try {
    const response = await apiFetch("/api/me");
    if (response.status === 401) {
      sessionStorage.clear();
      window.location.replace("/");
      return;
    }
    if (!response.ok) throw new Error("Could not load profile information.");

    const data = await response.json();
    showProfileForm(data);
    await loadPicture(Boolean(data.profile && data.profile.picture_path), data.user && data.user.name);
    updateCompleteness();
    await loadActivity();

    profileStatus.hidden = true;
    profileContent.hidden = false;
  } catch (error) {
    console.error("Profile load error:", error);
    profileStatus.textContent = "Unable to load your profile. Please refresh the page.";
    showMessage(error.message || "Could not load your profile.", "error");
  }
}

profileForm.addEventListener("submit", async function(event) {
  event.preventDefault();
  if (busy) return;

  const values = currentValues();

  if (!values.name || values.name.length > 100) {
    showMessage("Please enter your name (maximum 100 characters).", "error");
    return;
  }

  if (values.birth_date && !/^\d{4}-\d{2}-\d{2}$/.test(values.birth_date)) {
    showMessage("Birth date must look like YYYY-MM-DD.", "error");
    return;
  }

  if (role === "employer" && !values.company_name) {
    showMessage("Please enter your company name.", "error");
    return;
  }

  const changes = {};
  Object.keys(values).forEach(function(key) {
    if (values[key] !== saved[key]) changes[key] = values[key];
  });

  if (Object.keys(changes).length === 0) {
    showMessage("No changes to save.", "success");
    return;
  }

  busy = true;
  saveButton.disabled = true;
  saveButton.textContent = "Saving...";
  showMessage("");

  try {
    const response = await apiFetch("/api/profile", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(changes)
    });

    const data = await response.json();
    if (!response.ok) {
      showMessage(data.error || "Could not save your profile.", "error");
      return;
    }

    saved = Object.assign({}, saved, values);
    sessionStorage.setItem("userName", saved.name);
    profileHeading.textContent = saved.name
      ? saved.name + "'s Profile"
      : "My Profile";
    pictureFallback.textContent =
      saved.name.trim().charAt(0).toUpperCase() || "?";
    updateCompleteness();
    showMessage("Profile saved.", "success");
  } catch (error) {
    console.error("Profile save error:", error);
    showMessage("Could not connect to the server. Please try again.", "error");
  } finally {
    busy = false;
    saveButton.disabled = false;
    saveButton.textContent = "Save changes";
  }
});

["phone", "location", "birthDate", "preferredJob", "companyName", "companyLocation", "name"]
  .forEach(function(id) {
    const input = document.getElementById(id);
    if (!input) return;
    input.addEventListener("input", updateCompleteness);
    input.addEventListener("change", updateCompleteness);
  });

async function uploadFile(endpoint, file, label) {
  if (!file) return;
  const form = new FormData();
  form.append("file", file);
  showMessage("Uploading " + label.toLowerCase() + "...");

  try {
    const response = await apiFetch(endpoint, { method: "POST", body: form });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Upload failed.");
    showMessage(label + " uploaded successfully.", "success");
    await loadProfile();
  } catch (error) {
    showMessage(error.message || "Upload failed. Please try again.", "error");
  }
}

pictureFile.addEventListener("change", function() {
  const file = pictureFile.files[0];
  if (!file) return;
  pictureFileName.textContent = file.name;
  uploadFile("/api/profile/picture", file, "Profile picture");
  pictureFile.value = "";
});

resumeFile.addEventListener("change", function() {
  const file = resumeFile.files[0];
  if (!file) return;
  resumeFileName.textContent = file.name;
  uploadFile("/api/profile/resume", file, "Resume");
  resumeFile.value = "";
});

async function removeFile(endpoint, label) {
  if (!window.confirm("Remove your current " + label.toLowerCase() + "?")) return;

  try {
    const response = await apiFetch(endpoint, { method: "DELETE" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not remove file.");

    if (label === "Profile picture") {
      if (profilePicture.dataset.objectUrl) {
        URL.revokeObjectURL(profilePicture.dataset.objectUrl);
      }
      delete profilePicture.dataset.objectUrl;
      profilePicture.removeAttribute("src");
      profilePicture.hidden = true;
      pictureFallback.hidden = false;
      removePictureButton.hidden = true;
      pictureFileName.textContent = "No picture selected.";
      hasPicture = false;
    } else {
      resumeFileName.textContent = "No resume uploaded.";
      downloadResumeButton.hidden = true;
      removeResumeButton.hidden = true;
      hasResume = false;
    }

    updateCompleteness();
    showMessage(label + " removed.", "success");
  } catch (error) {
    showMessage(error.message || "Could not remove file.", "error");
  }
}

removePictureButton.addEventListener("click", function() {
  removeFile("/api/profile/picture", "Profile picture");
});

removeResumeButton.addEventListener("click", function() {
  removeFile("/api/profile/resume", "Resume");
});

downloadResumeButton.addEventListener("click", async function() {
  try {
    const response = await apiFetch("/api/profile/resume");
    if (!response.ok) {
      const data = await response.json();
      throw new Error(data.error || "Could not download resume.");
    }

    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement("a");
    link.href = url;
    const disposition = response.headers.get("Content-Disposition") || "";
    const filename = disposition.match(/filename="?([^";]+)"?/i);
    link.download = filename ? filename[1] : "resume";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  } catch (error) {
    showMessage(error.message || "Could not download resume.", "error");
  }
});

if (token) loadProfile();
