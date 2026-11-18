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

    if (data.user?.role === "employer") {
      await loadEmployerApplications();
    }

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

// Load applications only for listings owned by the signed-in employer.
async function loadEmployerApplications() {
  const container = document.getElementById("employerApplications");
  if (!container) return;
  container.replaceChildren();

  try {
    const listingsResponse = await fetch("/api/my/listings", {
      headers: { "Authorization": "Bearer " + token }
    });
    const listingsData = await listingsResponse.json();
    if (!listingsResponse.ok) {
      throw new Error(listingsData.error || "Could not load your job listings.");
    }

    const listings = listingsData.listings || [];
    if (listings.length === 0) {
      container.textContent = "You have not created any job listings yet.";
      return;
    }

    for (const listing of listings) {
      const response = await fetch(`/api/listings/${listing.id}/applications`, {
        headers: { "Authorization": "Bearer " + token }
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || `Could not load applicants for ${listing.title}.`);
      }

      const listingSection = document.createElement("section");
      listingSection.className = "employer-listing-applications";
      const heading = document.createElement("h4");
      heading.textContent = listing.title;
      listingSection.appendChild(heading);

      const applications = data.applications || [];
      if (applications.length === 0) {
        const empty = document.createElement("p");
        empty.textContent = "No applications received yet.";
        listingSection.appendChild(empty);
      }

      for (const application of applications) {
        const applicant = document.createElement("div");
        applicant.className = "employer-applicant";

        const details = document.createElement("div");
        const name = document.createElement("strong");
        name.textContent = application.name || "Applicant";
        const email = document.createElement("p");
        email.textContent = application.email || "No email provided";
        const status = document.createElement("p");
        status.textContent = "Status: " + application.status;
        details.append(name, email, status);
        applicant.appendChild(details);

        if (application.has_resume) {
          const download = document.createElement("button");
          download.type = "button";
          download.className = "button button-secondary";
          download.textContent = "Download resume";
          download.addEventListener("click", () => downloadApplicantResume(application.application_id, download));
          applicant.appendChild(download);
        } else {
          const noResume = document.createElement("span");
          noResume.textContent = "No resume uploaded";
          applicant.appendChild(noResume);
        }

        listingSection.appendChild(applicant);
      }

      container.appendChild(listingSection);
    }
  } catch (error) {
    console.error("Employer applications error:", error);
    container.textContent = error.message || "Could not load applications.";
  }
}

// The API requires a bearer token, so fetch the private file before triggering download.
async function downloadApplicantResume(applicationId, button) {
  const originalText = button.textContent;
  button.disabled = true;
  button.textContent = "Downloading...";

  try {
    const response = await fetch(`/api/applications/${applicationId}/resume`, {
      headers: { "Authorization": "Bearer " + token }
    });
    if (!response.ok) {
      let message = "Could not download this resume.";
      try {
        const data = await response.json();
        message = data.error || message;
      } catch (_) {}
      throw new Error(message);
    }

    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const disposition = response.headers.get("Content-Disposition") || "";
    const filename = disposition.match(/filename="?([^";]+)"?/i);
    link.href = objectUrl;
    link.download = filename ? filename[1] : "applicant-resume";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  } catch (error) {
    alert(error.message || "Could not download this resume.");
  } finally {
    button.disabled = false;
    button.textContent = originalText;
  }
}

