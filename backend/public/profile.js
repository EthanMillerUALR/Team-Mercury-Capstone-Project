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

const navProfilePicture = document.getElementById("navProfilePicture");
const navProfileFallback = document.getElementById("navProfileFallback");

const resumeSection = document.getElementById("resumeSection");
const resumeFile = document.getElementById("resumeFile");
const resumeFileName = document.getElementById("resumeFileName");
const downloadResumeButton = document.getElementById("downloadResumeButton");
const removeResumeButton = document.getElementById("removeResumeButton");

let role = "";
let saved = {};
let hasPicture = false;
let hasResume = false;
let busy = false;
let currentPictureUrl = "";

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

function nameInitial(userName) {
  return (userName || "").trim().charAt(0).toUpperCase() || "?";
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

function setAvatarFallback(userName) {
  const initial = nameInitial(userName);
  pictureFallback.textContent = initial;
  navProfileFallback.textContent = initial;
}

function clearPictureDisplay() {
  if (currentPictureUrl) {
    URL.revokeObjectURL(currentPictureUrl);
    currentPictureUrl = "";
  }

  profilePicture.removeAttribute("src");
  profilePicture.hidden = true;
  pictureFallback.hidden = false;

  navProfilePicture.removeAttribute("src");
  navProfilePicture.hidden = true;
  navProfileFallback.hidden = false;

  hasPicture = false;
  pictureFileName.textContent = "No picture selected.";
  removePictureButton.hidden = true;
}

function showPicture(objectUrl) {
  currentPictureUrl = objectUrl;

  profilePicture.src = objectUrl;
  profilePicture.hidden = false;
  pictureFallback.hidden = true;

  navProfilePicture.src = objectUrl;
  navProfilePicture.hidden = false;
  navProfileFallback.hidden = true;

  hasPicture = true;
  pictureFileName.textContent = "A profile picture is currently uploaded.";
  removePictureButton.hidden = false;
}

async function loadPicture(hasPath, userName) {
  clearPictureDisplay();
  setAvatarFallback(userName);

  if (!hasPath) return;

  const imageResponse = await apiFetch("/api/profile/picture");
  if (!imageResponse.ok) return;

  showPicture(URL.createObjectURL(await imageResponse.blob()));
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

  profileHeading.textContent = saved.name
    ? saved.name + "'s Profile"
    : "My Profile";

  nameInput.value = saved.name;
  emailInput.value = textValue(user.email);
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
    await loadPicture(
      Boolean(data.profile && data.profile.picture_path),
      data.user && data.user.name
    );
    updateCompleteness();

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
    setAvatarFallback(saved.name);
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

nameInput.addEventListener("input", function() {
  if (!hasPicture) setAvatarFallback(nameInput.value);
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
      clearPictureDisplay();
      setAvatarFallback(saved.name || nameInput.value);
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
