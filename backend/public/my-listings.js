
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

// Create an input field for the edit form.
function createEditField(labelText, name, value, multiline = false) {
  const wrapper = document.createElement("div");
  wrapper.className = "my-listing-edit-field";

  const label = document.createElement("label");
  label.textContent = labelText;

  let field;

  if (multiline) {
    field = document.createElement("textarea");
    field.rows = 4;
  } else {
    field = document.createElement("input");
    field.type = "text";
  }

  field.name = name;
  field.value = value || "";
  label.htmlFor = name;

  wrapper.append(label, field);

  return wrapper;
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

    // Buttons for editing and deleting the listing.
    const actions = document.createElement("div");
    actions.className = "my-listing-actions";

    const editButton = document.createElement("button");
    editButton.type = "button";
    editButton.className = "button edit-button";
    editButton.textContent = "Edit";

    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.className = "button delete-button";
    deleteButton.textContent = "Delete";

    actions.append(editButton, deleteButton);
    card.appendChild(actions);

    // Create the edit form, hidden until Edit is clicked.
    const editForm = document.createElement("form");
    editForm.className = "my-listing-edit-form";
    editForm.hidden = true;

    editForm.append(
      createEditField("Job Title", "title", listing.title),
      createEditField("Description", "description", listing.description, true),
      createEditField("Pay Rate", "pay_rate", listing.pay_rate),
      createEditField("Requirements", "credentials", listing.credentials, true)
    );

    const formActions = document.createElement("div");
    formActions.className = "my-listing-actions";

    const saveButton = document.createElement("button");
    saveButton.type = "submit";
    saveButton.className = "button button-primary";
    saveButton.textContent = "Save Changes";

    const cancelButton = document.createElement("button");
    cancelButton.type = "button";
    cancelButton.className = "button button-secondary";
    cancelButton.textContent = "Cancel";

    formActions.append(saveButton, cancelButton);
    editForm.appendChild(formActions);

    card.appendChild(editForm);

    // Show or hide the edit form.
    editButton.addEventListener("click", () => {
      editForm.hidden = !editForm.hidden;
    });

    // Cancel editing and restore the original values.
    cancelButton.addEventListener("click", () => {
      editForm.reset();
      editForm.hidden = true;
      listingMessage.textContent = "";
    });

    // Save the edited listing.
    editForm.addEventListener("submit", async event => {
      event.preventDefault();

      const formData = new FormData(editForm);

      const updatedListing = {
        title: formData.get("title"),
        description: formData.get("description"),
        pay_rate: formData.get("pay_rate"),
        credentials: formData.get("credentials")
      };

      saveButton.disabled = true;
      saveButton.textContent = "Saving...";

      try {
        const response = await fetch(`/api/listings/${listing.id}`, {
          method: "PUT",
          headers: {
            "Authorization": "Bearer " + token,
            "Content-Type": "application/json"
          },
          body: JSON.stringify(updatedListing)
        });

        const data = await response.json().catch(() => ({}));

        if (response.status === 401) {
          sessionStorage.clear();
          window.location.replace("/");
          return;
        }

        if (!response.ok) {
          throw new Error(data.error || "Unable to update this listing.");
        }

        listingMessage.textContent = "Listing updated successfully.";

        await loadMyListings();

      } catch (error) {
        console.error("Update listing error:", error);
        listingMessage.textContent = error.message;
      } finally {
        saveButton.disabled = false;
        saveButton.textContent = "Save Changes";
      }
    });

    // Delete the listing after confirmation.
    deleteButton.addEventListener("click", async () => {
      const confirmed = window.confirm(
        `Are you sure you want to delete "${listing.title}"? This action cannot be undone.`
      );

      if (!confirmed) return;

      deleteButton.disabled = true;
      deleteButton.textContent = "Deleting...";

      try {
        const response = await fetch(`/api/listings/${listing.id}`, {
          method: "DELETE",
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

        if (!response.ok) {
          throw new Error(data.error || "Unable to delete this listing.");
        }

        listingMessage.textContent = "Listing deleted successfully.";

        await loadMyListings();

      } catch (error) {
        console.error("Delete listing error:", error);
        listingMessage.textContent = error.message;
        deleteButton.disabled = false;
        deleteButton.textContent = "Delete";
      }
    });

    myListings.appendChild(card);
  });
}

// Update the displayed listings as the employer searches.
listingSearch.addEventListener("input", displayListings);

// Load listings when the page opens.
loadMyListings();

