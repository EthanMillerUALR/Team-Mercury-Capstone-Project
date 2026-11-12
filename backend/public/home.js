
const homeEmail = document.getElementById("homeEmail");
const homeId = document.getElementById("homeId");
const backButton = document.getElementById("backButton");

// Display the account information saved during login.
const email = sessionStorage.getItem("userEmail");
const id = sessionStorage.getItem("userId");

if (!email || !id) {
  window.location.replace("/");
} else {
  homeEmail.textContent = "Signed in as " + email;
  homeId.textContent = "Account ID: " + id;
}

backButton.addEventListener("click", function() {
  window.location.href = "/";
});
