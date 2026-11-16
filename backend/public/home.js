const homeHeading = document.getElementById("homeHeading");
const homeDescription = document.getElementById("homeDescription");

const homeName = document.getElementById("homeName");
const homeEmail = document.getElementById("homeEmail");
const homeRole = document.getElementById("homeRole");
const homeId = document.getElementById("homeId");

const profileInformation = document.getElementById("profileInformation");

const applicantProfile = document.getElementById("applicantProfile");
const employerProfile = document.getElementById("employerProfile");

const homeBirthDate = document.getElementById("homeBirthDate");
const homePhone = document.getElementById("homePhone");
const homeLocation = document.getElementById("homeLocation");
const homePreferredJob = document.getElementById("homePreferredJob");

const homeCompany = document.getElementById("homeCompany");
const homeCompanyLocation = document.getElementById("homeCompanyLocation");

const applicantDashboard = document.getElementById("applicantDashboard");
const employerDashboard = document.getElementById("employerDashboard");

const backButton = document.getElementById("backButton");

// Retrieve the authentication token saved during login.
const token = sessionStorage.getItem("authToken");

// Redirect to login if no token exists.
if (!token) {
  window.location.replace("/");
} else {
  loadHomePage();
}

// Retrieve the current user's information from the backend.
async function loadHomePage() {
  try {
    const response = await fetch("/api/me", {
      method: "GET",
      headers: {
        "Authorization": "Bearer " + token
      }
    });

    if (response.status === 401) {
      sessionStorage.clear();
      window.location.replace("/");
      return;
    }

    if (!response.ok) {
      throw new Error("Unable to retrieve account information.");
    }

    const data = await response.json();

    displayAccountInformation(data);

  } catch (error) {
    console.error("Home page error:", error);
    homeHeading.textContent = "Unable to load your account.";
    homeDescription.textContent =
      "Please try refreshing the page or signing in again.";
  }
}

// Display shared account information and the correct dashboard.
function displayAccountInformation(data) {
  const user = data.user;
  const profile = data.profile || {};

  homeHeading.textContent = "Welcome, " + user.name + "!";

  homeName.textContent = "Name: " + user.name;
  homeEmail.textContent = "Email: " + user.email;
  homeRole.textContent =
    "Account Type: " +
    (user.role === "employer" ? "Employer" : "Job Applicant");
  homeId.textContent = "Account ID: " + user.id;

  profileInformation.hidden = false;

  if (user.role === "applicant") {
    applicantDashboard.hidden = false;
    employerDashboard.hidden = true;

    applicantProfile.hidden = false;
    employerProfile.hidden = true;

    homeDescription.textContent =
      "Find job opportunities and manage your applications.";

    homeBirthDate.textContent =
      "Birth Date: " + (profile.birth_date || "Not provided");

    homePhone.textContent =
      "Phone: " + (profile.phone_number || "Not provided");

    homeLocation.textContent =
      "Location: " + (profile.location || "Not provided");

    homePreferredJob.textContent =
      "Preferred Job: " +
      (data.applicant?.preferred_job || "Not provided");

  } else if (user.role === "employer") {
    employerDashboard.hidden = false;
    applicantDashboard.hidden = true;

    employerProfile.hidden = false;
    applicantProfile.hidden = true;

    homeDescription.textContent =
      "Manage your company's job listings and applications.";

    homeCompany.textContent =
      "Company: " +
      (data.employer?.company_name || "Not provided");

    homeCompanyLocation.textContent =
      "Company Location: " +
      (data.employer?.company_location || "Not provided");

  } else {
    throw new Error("Unrecognized account type.");
  }
}

// Return to the login page.
backButton.addEventListener("click", function() {
  window.location.href = "/";
});