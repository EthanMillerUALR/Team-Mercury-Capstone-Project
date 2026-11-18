const token = sessionStorage.getItem("authToken");

if (!token) {
  window.location.replace("/");
}

const profileStatus = document.getElementById("profileStatus");
const profileForm = document.getElementById("profileForm");
const saveButton = document.getElementById("saveButton");
const message = document.getElementById("message");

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

let role = "";
let saved = {};
let busy = false;

function showMessage(text, type) {
  message.textContent = text;
  message.className = "message" + (type ? " " + type : "");
}

function textValue(value) {
  return value == null ? "" : String(value);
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

function showProfile(data) {
  const user = data.user;
  const profile = data.profile || {};

  role = user.role;
  saved = {
    name: textValue(user.name),
    phone_number: textValue(profile.phone_number),
    location: textValue(profile.location),
    birth_date: textValue(profile.birth_date)
  };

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
  } else if (role === "employer") {
    const employer = data.employer || {};
    saved.company_name = textValue(employer.company_name);
    saved.company_location = textValue(employer.company_location);
    companyNameInput.value = saved.company_name;
    companyLocationInput.value = saved.company_location;
    companyNameInput.required = true;
    employerFields.hidden = false;
    applicantFields.hidden = true;
  }

  profileStatus.hidden = true;
  profileForm.hidden = false;
}

async function loadProfile() {
  try {
    const response = await fetch("/api/me", {
      headers: { "Authorization": "Bearer " + token }
    });

    if (response.status === 401) {
      sessionStorage.clear();
      window.location.replace("/");
      return;
    }

    if (!response.ok) {
      throw new Error("Unable to load profile.");
    }

    showProfile(await response.json());
  } catch (error) {
    console.error("Profile load error:", error);
    profileStatus.textContent = "Unable to load your profile. Please refresh the page.";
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
    const response = await fetch("/api/profile", {
      method: "PUT",
      headers: {
        "Authorization": "Bearer " + token,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(changes)
    });

    const data = await response.json();

    if (!response.ok) {
      showMessage(data.error || "Could not save your profile.", "error");
      return;
    }

    saved = Object.assign({}, saved, values);
    sessionStorage.setItem("userName", saved.name);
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

if (token) loadProfile();
