const jobList = document.getElementById("jobList");
const jobSearch = document.getElementById("jobSearch");
const jobLocation = document.getElementById("jobLocation");
const beginnerFilter = document.getElementById("beginnerFilter");
const jobCount = document.getElementById("jobCount");
const jobSearchForm = document.getElementById("jobSearchForm");
const preferredJobFilter = document.getElementById("preferredJobFilter");
const preferredJobMessage = document.getElementById("preferredJobMessage");

let preferredJob = "";
let jobs = [];

let isApplicant = false;
let appliedListingIds = new Set();

// Determines whether a listing appears beginner-friendly.
function isBeginnerFriendly(job) {
  const credentials = (job.credentials || "").toLowerCase();

  const beginnerKeywords = [
    "no experience",
    "no previous experience",
    "entry-level",
    "entry level",
    "training provided",
    "train",
    "beginner",
    "willing to learn",
    "internship"
  ];

  return beginnerKeywords.some(function(keyword) {
    return credentials.includes(keyword);
  });
}

// Loads listings from the backend using the search parameters.
async function loadJobs() {
  try {
    const params = new URLSearchParams();

    const keyword = jobSearch.value.trim();
    const location = jobLocation.value.trim();

    if (keyword) {
      params.set("q", keyword);
    }

    if (location) {
      params.set("location", location);
    }

    params.set("page", "1");

    jobList.textContent = "Loading jobs...";
    jobCount.textContent = "Loading...";

    const response = await fetch(`/api/listings?${params.toString()}`);

    if (!response.ok) {
      throw new Error("Could not load jobs. HTTP status: " + response.status);
    }

    const data = await response.json();

    if (!data || !Array.isArray(data.listings)) {
      throw new Error("The API response does not contain a valid listings array.");
    }

    jobs = data.listings;
    displayJobs();

  } catch (error) {
    jobCount.textContent = "Unable to load jobs.";
    jobList.textContent = "Could not load the job listings. Please try again.";

    console.error("Job loading error:", error);
  }
}

// Retrieves the logged-in applicant's preferred job.
async function loadPreferredJob() {
  try {
    const token = sessionStorage.getItem("authToken");

    if (!token) return;

    const response = await fetch("/api/me", {
      headers: {
        Authorization: `Bearer ${token}`
      }
    });

    if (!response.ok) {
      throw new Error("Could not retrieve applicant information.");
    }

    const data = await response.json();

    // Only applicants can use applicant-specific features.
    if (data.user?.role !== "applicant") {
      preferredJobFilter.closest(".preferred-job-filter").hidden = true;
      return;
    }

isApplicant = true;

    preferredJob = (data.applicant?.preferred_job || "").trim();

    // Handle applicants who have not specified a preference.
    if (!preferredJob) {
      preferredJobFilter.disabled = true;
      preferredJobMessage.textContent =
        "Sorry, but you have not selected a preferred job in your profile yet.";
      preferredJobMessage.hidden = false;
    }

  } catch (error) {
    console.error("Preferred job loading error:", error);
  }
}

// Retrieve applications already submitted by the applicant.
async function loadMyApplications() {
  if (!isApplicant) return;

  try {
    const token = sessionStorage.getItem("authToken");

    const response = await fetch("/api/my/applications", {
      headers: {
        Authorization: `Bearer $DIL0`
      }
    });

    if (!response.ok) {
      throw new Error("Could not retrieve your applications.");
    }

    const data = await response.json();

    // Store the IDs of listings the applicant has already applied to.
    appliedListingIds = new Set(
      (data.applications || []).map(application =>
        Number(application.listing_id)
      )
    );

  } catch (error) {
    console.error("Application loading error:", error);
  }
}

// Displays the currently loaded listings.
function displayJobs() {
  if (!jobList || !beginnerFilter || !jobCount) return;

  let filteredJobs = jobs;

  // Apply preferred job filter.
if (preferredJobFilter.checked && preferredJob) {
  const preference = preferredJob.toLowerCase();

  filteredJobs = filteredJobs.filter(function(job) {
    const title = (job.title || "").toLowerCase();
    const description = (job.description || "").toLowerCase();

    return title.includes(preference) || description.includes(preference);
  });
}

  // Apply beginner-friendly filter.
  if (beginnerFilter.checked) {
    filteredJobs = filteredJobs.filter(isBeginnerFriendly);
  }

  jobList.replaceChildren();

  jobCount.textContent =
    filteredJobs.length +
    (filteredJobs.length === 1 ? " job found" : " jobs found");

  if (filteredJobs.length === 0) {
    jobList.textContent =
      "No jobs match your search. Try changing your keywords, location, or filter.";
    return;
  }

  filteredJobs.forEach(function(job) {
    const card = document.createElement("article");
    card.className = "job-card";

    // Job title
    const title = document.createElement("h2");
    title.textContent = job.title || "Untitled position";

    // Employer name
    const employer = document.createElement("p");
    employer.className = "job-employer";
    employer.textContent = job.company_name || "Employer not specified";

    // Location
    const location = document.createElement("p");
    location.className = "job-details";
    location.textContent =
      job.company_location || "Location not specified";

    // Pay
    const pay = document.createElement("p");
    pay.className = "job-pay";
    pay.textContent = job.pay_rate || "Pay not specified";

    // Description
    const description = document.createElement("p");
    description.className = "job-description";
    description.textContent =
      job.description || "No description provided.";

    // Credentials / requirements
    const credentials = document.createElement("div");
    credentials.className = "job-credentials";

    const credentialsTitle = document.createElement("strong");
    credentialsTitle.textContent = "Requirements";

    const credentialsText = document.createElement("p");
    credentialsText.textContent =
      job.credentials || "No requirements listed.";

    credentials.append(credentialsTitle, credentialsText);

    // Beginner-friendly badge
    if (isBeginnerFriendly(job)) {
      const badge = document.createElement("span");
      badge.className = "beginner-badge";
      badge.textContent = "Beginner Friendly";

      card.appendChild(badge);
    }

    // Application button
const applyButton = document.createElement("button");
applyButton.type = "button";
applyButton.className = "button button-primary apply-button";

// Application status message
const applicationMessage = document.createElement("p");
applicationMessage.className = "application-message";
applicationMessage.setAttribute("role", "status");

if (!sessionStorage.getItem("authToken")) {
  applyButton.textContent = "Sign in to Apply";
  applyButton.disabled = true;

} else if (!isApplicant) {
  applyButton.textContent = "Applicants Only";
  applyButton.disabled = true;

} else if (appliedListingIds.has(Number(job.id))) {
  applyButton.textContent = "Already Applied";
  applyButton.disabled = true;

} else {
  applyButton.textContent = "Apply";
}

// Submit an application when clicked.
applyButton.addEventListener("click", async function() {
  const confirmed = window.confirm(
    `Would you like to submit an application for ${job.title}?`
  );

  if (!confirmed) return;

  const token = sessionStorage.getItem("authToken");

  applyButton.disabled = true;
  applyButton.textContent = "Submitting...";

  applicationMessage.textContent = "";

  try {
    const response = await fetch(
      `/api/listings/${job.id}/apply`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`
        }
      }
    );

    const data = await response.json().catch(() => ({}));

    if (response.status === 401) {
      throw new Error("Your session has expired. Please sign in again.");
    }

    if (response.status === 409) {
      appliedListingIds.add(Number(job.id));
      applyButton.textContent = "Already Applied";
      throw new Error("You have already applied to this job.");
    }

    if (!response.ok) {
      throw new Error(data.error || "Unable to submit your application.");
    }

    appliedListingIds.add(Number(job.id));
    applyButton.textContent = "Applied";

    applicationMessage.textContent =
      "Your application was submitted successfully!";

  } catch (error) {
    console.error("Application submission error:", error);

    applicationMessage.textContent = error.message;

    if (!appliedListingIds.has(Number(job.id))) {
      applyButton.disabled = false;
      applyButton.textContent = "Apply";
    }
  }
});

card.append(
  title,
  employer,
  location,
  pay,
  description,
  credentials,
  applyButton,
  applicationMessage
);

jobList.appendChild(card);

    jobList.appendChild(card);
  });
}

// Search form submission
jobSearchForm.addEventListener("submit", function(event) {
  event.preventDefault();
  loadJobs();
});

// Preferred job checkbox
preferredJobFilter.addEventListener("change", displayJobs);

// Checkbox filters the listings already retrieved.
beginnerFilter.addEventListener("change", displayJobs);

// Initial load
async function initializeJobsPage() {
  await loadPreferredJob();
  await loadMyApplications();
  await loadJobs();
}

initializeJobsPage();
