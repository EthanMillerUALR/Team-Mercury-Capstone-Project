
const listingForm = document.getElementById("listingForm");

const jobTitle = document.getElementById("jobTitle");
const jobDescription = document.getElementById("jobDescription");
const jobPay = document.getElementById("jobPay");
const jobCredentials = document.getElementById("jobCredentials");

const listingMessage = document.getElementById("listingMessage");
const submitListing = document.getElementById("submitListing");

const token = sessionStorage.getItem("authToken");

// Redirect users who are not signed in.
if (!token) {
  window.location.replace("/");
}

// Submit a new job listing.
listingForm.addEventListener("submit", async function(event) {
  event.preventDefault();

  const listingData = {
    title: jobTitle.value.trim(),
    description: jobDescription.value.trim(),
    pay_rate: jobPay.value.trim(),
    credentials: jobCredentials.value.trim()
  };

  // Basic frontend validation.
  if (!listingData.title || !listingData.description) {
    listingMessage.textContent =
      "Please provide both a job title and description.";
    return;
  }

  submitListing.disabled = true;
  submitListing.textContent = "Publishing...";
  listingMessage.textContent = "";

  try {
    const response = await fetch("/api/listings", {
      method: "POST",
      headers: {
        "Authorization": "Bearer " + token,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(listingData)
    });

    const data = await response.json();

    if (response.status === 401) {
      sessionStorage.clear();
      window.location.replace("/");
      return;
    }

    if (!response.ok) {
      throw new Error(
        data.error || "Unable to create the job listing."
      );
    }

    listingMessage.textContent =
      "Your job listing was successfully published!";

    listingForm.reset();

  } catch (error) {
    console.error("Listing creation error:", error);

    listingMessage.textContent =
      error.message || "Something went wrong while publishing your listing.";

  } finally {
    submitListing.disabled = false;
    submitListing.textContent = "Publish Job Listing";
  }
});
