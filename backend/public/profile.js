
const token = sessionStorage.getItem("authToken");

// Redirect to login if no authentication token exists.
if (!token) {
  window.location.replace("/");
}
