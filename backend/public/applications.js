
const applicationList = document.getElementById("applicationList");
const applicationMessage = document.getElementById("applicationMessage");

const totalApplications = document.getElementById("totalApplications");
const reviewedApplications = document.getElementById("reviewedApplications");
const acceptedApplications = document.getElementById("acceptedApplications");

const refreshApplications = document.getElementById("refreshApplications");

const token = sessionStorage.getItem("authToken");

// Redirect to login if the user is not signed in.
if (!token) {
  window.location.replace("/");
}

// Convert application statuses into readable labels.
function getStatusLabel(status) {
  const statuses = {
    submitted: "Submitted",
    reviewed: "Reviewed",
    accepted: "Accepted",
    rejected: "Rejected"
  };

  return statuses[status] || "Unknown";
}

// Format the date an application was submitted.
function formatApplicationDate(dateString) {
  if (!dateString) return "Date unavailable";

  // SQLite dates are stored in YYYY-MM-DD HH:MM:SS format.
  const datePart = dateString.split(" ")[0];
  const parts = datePart.split("-");

  if (parts.length !== 3) {
    return dateString;
  }

  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);

  const date = new Date(year, month - 1, day);

  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric"
  });
}

// Update the application statistics.
function updateApplicationStatistics(applications) {
  totalApplications.textContent = applications.length;

  reviewedApplications.textContent =
    applications.filter(application =>
      application.status === "reviewed"
    ).length;

  acceptedApplications.textContent =
    applications.filter(application =>
      application.status === "accepted"
    ).length;
}

// Create an individual application card.
function createApplicationCard(application) {
  const card = document.createElement("article");
  card.className = "application-card";

  // Job title
  const title = document.createElement("h3");
  title.textContent = application.listing_title || "Untitled position";

  // Employer name
  const company = document.createElement("p");
  company.className = "application-company";
  company.textContent = application.company_name || "Employer not specified";

  // Date submitted
  const date = document.createElement("p");
  date.className = "application-date";
  date.textContent =
    "Applied on: " + formatApplicationDate(application.applied_at);

  // Application status
  const statusContainer = document.createElement("div");
  statusContainer.className = "application-status-container";

  const statusLabel = document.createElement("span");
  statusLabel.className =
    "application-status " + application.status;

  statusLabel.textContent = getStatusLabel(application.status);

  statusContainer.appendChild(statusLabel);

  // Additional explanation for the current status.
  const statusDescription = document.createElement("p");
  statusDescription.className = "application-status-description";

  const descriptions = {
    submitted: "Your application has been sent and is waiting for review.",
    reviewed: "The employer has reviewed your application.",
    accepted: "Your application has been accepted!",
    rejected: "The employer has decided not to move forward with your application."
  };

  statusDescription.textContent =
    descriptions[application.status] || "Status information unavailable.";

  card.append(
    title,
    company,
    date,
    statusContainer,
    statusDescription
  );

  return card;
}

// Retrieve the applicant's submitted applications.
async function loadApplications() {
  applicationList.replaceChildren();

  applicationMessage.textContent = "Loading your applications...";

  refreshApplications.disabled = true;
  refreshApplications.textContent = "Loading...";

  try {
    const response = await fetch("/api/my/applications", {
      headers: {
        Authorization: "Bearer " + token
      }
    });

    const data = await response.json().catch(() => ({}));

    if (response.status === 401) {
      sessionStorage.clear();
      window.location.replace("/");
      return;
    }

    if (response.status === 403) {
      throw new Error("This page is only available to applicant accounts.");
    }

    if (!response.ok) {
      throw new Error(
        data.error || "Unable to retrieve your applications."
      );
    }

    const applications = data.applications || [];

    // Sort by the most recently changed status.
    // Fall back to applied_at for older applications.
    applications.sort(function(a, b) {
      const dateA = new Date(
        (a.status_updated_at || a.applied_at).replace(" ", "T")
      );

      const dateB = new Date(
        (b.status_updated_at || b.applied_at).replace(" ", "T")
      );

      return dateB - dateA;
    });

    // Update the statistics.
    updateApplicationStatistics(applications);

    // Handle applicants who have not applied to any jobs.
    if (applications.length === 0) {
      applicationMessage.textContent =
        "You haven't applied to any jobs yet. Browse available listings to get started!";

      return;
    }

    applicationMessage.textContent = "";

    // Display each application.
    applications.forEach(application => {
      const card = createApplicationCard(application);
      applicationList.appendChild(card);
    });

  } catch (error) {
    console.error("Application loading error:", error);

    applicationMessage.textContent =
      error.message || "Something went wrong while loading your applications.";

    totalApplications.textContent = "0";
    reviewedApplications.textContent = "0";
    acceptedApplications.textContent = "0";

  } finally {
    refreshApplications.disabled = false;
    refreshApplications.textContent = "Refresh";
  }
}

// Refresh the application list when requested.
refreshApplications.addEventListener("click", loadApplications);

// Load applications when the page opens.
loadApplications();
