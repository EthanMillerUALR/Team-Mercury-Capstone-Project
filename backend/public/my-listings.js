
const listingSearch = document.getElementById("listingSearch");
const myListings = document.getElementById("myListings");
const listingCount = document.getElementById("listingCount");
const listingMessage = document.getElementById("listingMessage");

const token = sessionStorage.getItem("authToken");

let listings = [];

// Make sure the user is signed in.
if (!token) {
  window.location.replace("/");
}

// Retrieve listings belonging to the signed-in employer.
async function loadMyListings() {
  listingMessage.textContent = "Loading your job listings...";

  try {
    const response = await fetch("/api/my/listings", {
      headers: {
        "Authorization": "Bearer " + token
      }
    });

    const data = await response.json().catch(() => ({}));

    if (response.status === 401) {
      sessionStorage.clear();
      window.location.replace("/");
      return;
    }

    if (response.status === 403) {
      throw new Error("Only employer accounts can view this page.");
    }

    if (!response.ok) {
      throw new Error(
        data.error || "Unable to retrieve your job listings."
      );
    }

    listings = data.listings || [];

    listingMessage.textContent = "";

    displayListings();

  } catch (error) {
    console.error("My listings error:", error);

    listingCount.textContent = "";

    listingMessage.textContent =
      error.message || "Something went wrong while loading your listings.";
  }
}

// Display the employer's listings.
function displayListings() {
  myListings.replaceChildren();

  const searchTerm = listingSearch.value.trim().toLowerCase();

  // Filter listings based on the search field.
  const filteredListings = listings.filter(listing => {
    const searchableText = [
      listing.title,
      listing.company_name,
      listing.company_location,
      listing.description,
      listing.credentials
    ].join(" ").toLowerCase();

    return searchableText.includes(searchTerm);
  });

  listingCount.textContent =
    `${filteredListings.length} of ${listings.length} listings`;

  // No listings have been created.
  if (listings.length === 0) {
    listingMessage.textContent =
      "You have not created any job listings yet.";

    return;
  }

  // No listings match the search.
  if (filteredListings.length === 0) {
    listingMessage.textContent =
      "No listings match your search.";

    return;
  }

  listingMessage.textContent = "";

  filteredListings.forEach(listing => {
    const card = document.createElement("article");

    // Keep the listing ID available for future edit/delete actions.
    card.className = "my-listing-card";
    card.dataset.listingId = listing.id;

    const title = document.createElement("h3");
    title.textContent = listing.title;

    const company = document.createElement("p");
    company.className = "my-listing-company";
    company.textContent = listing.company_name || "Your Company";

    const location = document.createElement("p");
    location.textContent =
      listing.company_location || "Location not provided";

    const pay = document.createElement("p");
    pay.className = "my-listing-pay";
    pay.textContent = listing.pay_rate
      ? `Pay: ${listing.pay_rate}`
      : "Pay not specified";

    const description = document.createElement("p");
    description.className = "my-listing-description";
    description.textContent = listing.description;

    card.append(
      title,
      company,
      location,
      pay,
      description
    );

    // Show requirements when provided.
    if (listing.credentials) {
      const requirements = document.createElement("div");
      requirements.className = "my-listing-requirements";

      const requirementsTitle = document.createElement("strong");
      requirementsTitle.textContent = "Requirements";

      const requirementsText = document.createElement("p");
      requirementsText.textContent = listing.credentials;

      requirements.append(requirementsTitle, requirementsText);
      card.appendChild(requirements);
    }

    myListings.appendChild(card);
  });
}

// Update the displayed listings as the employer searches.
listingSearch.addEventListener("input", displayListings);

// Load listings when the page opens.
loadMyListings();
