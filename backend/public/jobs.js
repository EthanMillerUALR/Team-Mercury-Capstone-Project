
const jobList = document.getElementById("jobList");
const jobSearch = document.getElementById("jobSearch");
const jobType = document.getElementById("jobType");
const jobCount = document.getElementById("jobCount");

let jobs = [];

// Load the job list from the backend.
async function loadJobs() {
  try {
    if (!jobList || !jobSearch || !jobType || !jobCount) {
      throw new Error(
        "A required job search element is missing from jobs.html."
      );
    }

    const response = await fetch("/api/jobs");

    if (!response.ok) {
      throw new Error("Could not load jobs. HTTP status: " + response.status);
    }

    const data = await response.json();

    if (!data || !Array.isArray(data.jobs)) {
      throw new Error("The API response does not contain a valid jobs array.");
    }

    jobs = data.jobs;
    displayJobs();
  } catch (error) {
    if (jobCount) jobCount.textContent = "Unable to load jobs.";
    if (jobList) {
      jobList.textContent =
        "Could not load the job listings. Please try again.";
    }
    console.error("Job loading error:", error);
  }
}

// Search and filter the jobs currently loaded from the backend.
function displayJobs() {
  if (!jobList || !jobSearch || !jobType || !jobCount) return;

  const searchText = jobSearch.value.trim().toLowerCase();
  const selectedType = jobType.value;

  const filteredJobs = jobs.filter(function(job) {
    const title = (job.title || "").toLowerCase();
    const employer = (job.employer || "").toLowerCase();

    const matchesSearch =
      title.includes(searchText) || employer.includes(searchText);

    // An empty value or "all" means show every employment type.
    const matchesType =
      selectedType === "" ||
      selectedType === "all" ||
      job.type === selectedType;

    return matchesSearch && matchesType;
  });

  jobList.replaceChildren();

  jobCount.textContent =
    filteredJobs.length +
    (filteredJobs.length === 1 ? " job found" : " jobs found");

  if (filteredJobs.length === 0) {
    jobList.textContent = "No jobs match your search.";
    return;
  }

  filteredJobs.forEach(function(job) {
    const card = document.createElement("article");
    card.className = "job-card";

    const title = document.createElement("h2");
    title.textContent = job.title || "Untitled position";

    const employer = document.createElement("p");
    employer.className = "job-employer";
    employer.textContent = job.employer || "Employer not specified";

    const details = document.createElement("p");
    details.className = "job-details";
    details.textContent =
      (job.location || "Location not specified") +
      " · " +
      (job.type || "Type not specified");

    const description = document.createElement("p");
    description.className = "job-description";
    description.textContent =
      job.description || "No description provided.";

    card.append(title, employer, details, description);
    jobList.appendChild(card);
  });
}

jobSearch.addEventListener("input", displayJobs);
jobType.addEventListener("change", displayJobs);

loadJobs();
