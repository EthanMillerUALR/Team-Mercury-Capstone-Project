
const listingList = document.getElementById("listingList");
const listingMessage = document.getElementById("listingMessage");

const selectedListingTitle = document.getElementById("selectedListingTitle");
const applicantCount = document.getElementById("applicantCount");
const applicationMessage = document.getElementById("applicationMessage");
const applicantList = document.getElementById("applicantList");

const token = sessionStorage.getItem("authToken");

// Redirect to login if the user is not signed in.
if (!token) {
  window.location.replace("/");
}

// Handle authentication errors.
function handleAuthenticationError(response) {
  if (response.status === 401) {
    sessionStorage.clear();
    window.location.replace("/");
    return true;
  }

  return false;
}

// Retrieve the employer's job listings.
async function loadListings() {
  listingMessage.textContent = "Loading your job listings...";

  try {
    const response = await fetch("/api/my/listings", {
      headers: {
        Authorization: "Bearer " + token
      }
    });

    if (handleAuthenticationError(response)) return;

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(data.error || "Could not load your job listings.");
    }

    const listings = data.listings || [];

    listingList.replaceChildren();

    if (listings.length === 0) {
      listingList.textContent = "No job listings available.";
      listingMessage.textContent =
        "You haven't created any job listings yet.";
      return;
    }

    listings.forEach(function(listing) {
      const listingButton = document.createElement("button");

      listingButton.type = "button";
      listingButton.className = "listing-choice-button";
      listingButton.textContent = listing.title;
      listingButton.setAttribute("aria-pressed", "false");

      listingButton.addEventListener("click", function() {
        // Highlight the selected listing.
        document.querySelectorAll(".listing-choice-button").forEach(function(button) {
          button.classList.remove("selected");
          button.setAttribute("aria-pressed", "false");
        });

        listingButton.classList.add("selected");
        listingButton.setAttribute("aria-pressed", "true");

        // Load applicants for this listing.
        loadApplicants(listing.id, listing.title);
      });

      listingList.appendChild(listingButton);
    });

    listingMessage.textContent =
      "Select one of your job listings to review its applicants.";

  } catch (error) {
    console.error("Listing loading error:", error);
    listingMessage.textContent =
      error.message || "Unable to load your job listings.";
  }
}

// Retrieve applicants for the selected listing.
async function loadApplicants(listingId, listingTitle) {

  applicantList.replaceChildren();
  applicantCount.textContent = "";

  if (!listingId) {
    selectedListingTitle.textContent =
      "Select a job listing to view its applicants.";

    applicationMessage.textContent =
      "Select a job listing to get started.";
    return;
  }

  selectedListingTitle.textContent = listingTitle;
  applicationMessage.textContent = "Loading applicants...";

  try {
    const response = await fetch(
      `/api/listings/${listingId}/applications`,
      {
        headers: {
          Authorization: "Bearer " + token
        }
      }
    );

    if (handleAuthenticationError(response)) return;

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(data.error || "Could not load applicants.");
    }

    const applications = data.applications || [];

    applicantCount.textContent =
      applications.length +
      (applications.length === 1 ? " applicant" : " applicants");

    if (applications.length === 0) {
      applicationMessage.textContent =
        "No applications have been submitted for this listing yet.";
      return;
    }

    applicationMessage.textContent = "";

    applications.forEach(function(application) {
      const card = createApplicantCard(application);
      applicantList.appendChild(card);
    });

  } catch (error) {
    console.error("Applicant loading error:", error);
    applicationMessage.textContent =
      error.message || "Unable to load applicants.";
  }
}

// Format an application date.
function formatApplicationDate(dateString) {
  if (!dateString) return "Date unavailable";

  const datePart = dateString.split(" ")[0];
  const parts = datePart.split("-");

  if (parts.length !== 3) return dateString;

  const date = new Date(
    Number(parts[0]),
    Number(parts[1]) - 1,
    Number(parts[2])
  );

  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric"
  });
}

// Create an applicant card.
function createApplicantCard(application) {
  const card = document.createElement("article");
  card.className = "applicant-review-card";

  const name = document.createElement("h3");
  name.textContent = application.name || "Applicant";

  const email = document.createElement("p");
  email.textContent =
    "Email: " + (application.email || "Not provided");

  const preferredJob = document.createElement("p");
  preferredJob.textContent =
    "Preferred Job: " + (application.preferred_job || "Not provided");

  const appliedDate = document.createElement("p");
  appliedDate.textContent =
    "Applied: " + formatApplicationDate(application.applied_at);

  const resumeArea = document.createElement("div");
  resumeArea.className = "applicant-resume-area";

  if (application.has_resume) {
    // Button for viewing the resume.
    const viewButton = document.createElement("button");
    viewButton.type = "button";
    viewButton.className = "button button-primary";
    viewButton.textContent = "View Resume";

    viewButton.addEventListener("click", function() {
        viewApplicantResume(application.application_id, viewButton);
    });

    // Button for downloading the resume.
    const downloadButton = document.createElement("button");
    downloadButton.type = "button";
    downloadButton.className = "button button-secondary";
    downloadButton.textContent = "Download Resume";

    downloadButton.addEventListener("click", function() {
        downloadApplicantResume(application.application_id, downloadButton);
    });

    resumeArea.append(viewButton, downloadButton);
    } else {
    const noResume = document.createElement("p");
    noResume.textContent = "No resume uploaded.";
    resumeArea.appendChild(noResume);
  }

  const statusSection = document.createElement("div");
  statusSection.className = "applicant-status-controls";

  const statusLabel = document.createElement("label");
  statusLabel.textContent = "Application Status";

  const statusSelect = document.createElement("select");

  const statuses = [
    { value: "submitted", label: "Submitted" },
    { value: "reviewed", label: "Reviewed" },
    { value: "accepted", label: "Accepted" },
    { value: "rejected", label: "Rejected" }
  ];

  statuses.forEach(function(status) {
    statusSelect.add(
      new Option(status.label, status.value)
    );
  });

  statusSelect.value = application.status;

  const saveButton = document.createElement("button");
  saveButton.type = "button";
  saveButton.className = "button button-primary";
  saveButton.textContent = "Save Status";

  const statusMessage = document.createElement("p");
  statusMessage.className = "applicant-status-message";
  statusMessage.setAttribute("role", "status");

  statusLabel.appendChild(statusSelect);

  saveButton.addEventListener("click", function() {
    updateApplicationStatus(
      application.application_id,
      statusSelect,
      saveButton,
      statusMessage
    );
  });

  statusSection.append(
    statusLabel,
    saveButton,
    statusMessage
  );

  card.append(
    name,
    email,
    preferredJob,
    appliedDate,
    resumeArea,
    statusSection
  );

  return card;
}

// Save an applicant's updated status.
async function updateApplicationStatus(
  applicationId,
  statusSelect,
  saveButton,
  statusMessage
) {
  const newStatus = statusSelect.value;

  saveButton.disabled = true;
  statusSelect.disabled = true;
  saveButton.textContent = "Saving...";
  statusMessage.textContent = "";

  try {
    const response = await fetch(
      `/api/applications/${applicationId}/status`,
      {
        method: "PUT",
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          status: newStatus
        })
      }
    );

    if (handleAuthenticationError(response)) return;

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(data.error || "Could not update application status.");
    }

    statusMessage.textContent = "Application status updated successfully.";

  } catch (error) {
    console.error("Status update error:", error);
    statusMessage.textContent =
      error.message || "Unable to update application status.";

  } finally {
    saveButton.disabled = false;
    statusSelect.disabled = false;
    saveButton.textContent = "Save Status";
  }
}

// Open an applicant's private resume in a new browser tab.
async function viewApplicantResume(applicationId, button) {
  // Open the tab immediately so the browser does not block the popup.
  const previewWindow = window.open("about:blank", "_blank");

  if (!previewWindow) {
    alert("Please allow popups to view applicant resumes.");
    return;
  }

  previewWindow.opener = null;

  const originalText = button.textContent;

  button.disabled = true;
  button.textContent = "Opening...";

  try {
    const response = await fetch(
      `/api/applications/${applicationId}/resume`,
      {
        headers: {
          Authorization: "Bearer " + token
        }
      }
    );

    if (handleAuthenticationError(response)) {
      previewWindow.close();
      return;
    }

    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || "Could not open this resume.");
    }

    const blob = await response.blob();

    // Currently, the browser preview supports PDF files.
    if (blob.type !== "application/pdf") {
      throw new Error(
        "This resume cannot be previewed in the browser. Please download it instead."
      );
    }

    const objectUrl = URL.createObjectURL(blob);

    previewWindow.location.href = objectUrl;

  } catch (error) {
    console.error("Resume preview error:", error);

    previewWindow.close();

    alert(error.message || "Could not open this resume.");

  } finally {
    button.disabled = false;
    button.textContent = originalText;
  }
}

// Download an applicant's private resume.
async function downloadApplicantResume(applicationId, button) {
  const originalText = button.textContent;

  button.disabled = true;
  button.textContent = "Downloading...";

  try {
    const response = await fetch(
      `/api/applications/${applicationId}/resume`,
      {
        headers: {
          Authorization: "Bearer " + token
        }
      }
    );

    if (handleAuthenticationError(response)) return;

    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || "Could not download this resume.");
    }

    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);

    const link = document.createElement("a");
    const disposition =
      response.headers.get("Content-Disposition") || "";

    const filename = disposition.match(/filename="?([^";]+)"?/i);

    link.href = objectUrl;
    link.download = filename ? filename[1] : "applicant-resume";

    document.body.appendChild(link);
    link.click();
    link.remove();

    setTimeout(function() {
      URL.revokeObjectURL(objectUrl);
    }, 1000);

  } catch (error) {
    alert(error.message || "Could not download this resume.");

  } finally {
    button.disabled = false;
    button.textContent = originalText;
  }
}

// Start the page.
if (token) {
  loadListings();
}
