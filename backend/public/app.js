// Page meant to handle the dynamic systems of changing the page
const authView = document.getElementById("authView");
const welcomeView = document.getElementById("welcomeView");
const backButton = document.getElementById("backButton");
const homeButton = document.getElementById("homeButton");

const authForm = document.getElementById("authForm");
const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");

const loginButton = document.getElementById("loginButton");
const registerButton = document.getElementById("registerButton");

const formTitle = document.getElementById("formTitle");
const formSubtitle = document.getElementById("formSubtitle");
const message = document.getElementById("message");
const welcomeEmail = document.getElementById("welcomeEmail");
const welcomeId = document.getElementById("welcomeId");

let busy = false;
let isRegistering = false;

function showMessage(text, type = "") {
  message.textContent = text;
  message.className = "message " + type;
}


function showWelcome(email, id) {
  authForm.reset();

  authView.hidden = true;
  welcomeView.hidden = false;
  backButton.hidden = false;
  homeButton.hidden = false;
  homeButton.hidden = false;

  welcomeEmail.textContent = "Signed in as " + email;
  welcomeId.textContent = "Account ID: " + id;
}

function showLogin() {
  authForm.reset();

  welcomeView.hidden = true;
  authView.hidden = false;
  backButton.hidden = true;
  homeButton.hidden = true;

  isRegistering = false;

  formTitle.textContent = "Welcome!";
  formSubtitle.textContent = "Log in to continue to Youth Adult Employment. (WIP Name)";
  loginButton.textContent = "Log in";
  registerButton.hidden = false;
  passwordInput.autocomplete = "current-password";

  showMessage("");
}

async function send(path) {
  if (busy) return;

  const email = emailInput.value.trim();
  const password = passwordInput.value;

  if (!email || !emailInput.validity.valid) {
    showMessage(
      "Please enter a valid email address.\n" +
      "Example: you@example.com",
      "error"
    );
    return;
  }

  if (password.length < 8) {
    showMessage(
      "Password requirements:\n" +
      "• At least 8 characters.",
      "error"
    );
    return;
  }

  busy = true;
  loginButton.disabled = true;
  registerButton.disabled = true;
  loginButton.textContent =
    path === "/api/login" ? "Logging in..." : "Registering...";

  showMessage("");

  try {
    const response = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password })
    });

    const data = await response.json();

    if (!response.ok) {
      if (response.status === 400) {
        showMessage(
          "Invalid information.\n" +
          "• Please enter a valid email address containing @.\n" +
          "• Password must contain at least 8 characters.",
          "error"
        );
      } else if (response.status === 401) {
        showMessage(
          "Login failed. Please check:\n" +
          "• Your email belongs to a registered account.\n" +
          "• Your password matches that account.\n" +
          "• Check for typing mistakes.",
          "error"
        );
      } else if (response.status === 409) {
        showMessage(
          "This email is already registered. Try logging in instead.",
          "error"
        );
      } else {
        showMessage(
          data.error || "Something went wrong. Please try again.",
          "error"
        );
      }

      return;
    }

    if (path === "/api/login") {
      sessionStorage.setItem("userEmail", data.user.email);
      sessionStorage.setItem("userId", String(data.user.id));

      sessionStorage.setItem("userEmail", data.user.email);
      sessionStorage.setItem("userId", String(data.user.id));

      showWelcome(data.user.email, data.user.id);
    } else {
      isRegistering = false;

      formTitle.textContent = "Welcome back";
      formSubtitle.textContent =
        "Your account has been created. Please log in.";

      loginButton.textContent = "Log in";
      registerButton.hidden = false;

      passwordInput.value = "";
      passwordInput.autocomplete = "current-password";

      showMessage(
        "Account created successfully! Please log in.",
        "success"
      );
    }
  } catch (error) {
    showMessage(
      "Could not connect to the server. Please try again.",
      "error"
    );
  } finally {
    busy = false;
    loginButton.disabled = false;
    registerButton.disabled = false;

    if (authView.hidden) return;

    loginButton.textContent = isRegistering
      ? "Create account"
      : "Log in";
  }
}

authForm.addEventListener("submit", function(event) {
  event.preventDefault();
  send(isRegistering ? "/api/register" : "/api/login");
});

registerButton.addEventListener("click", function() {
  isRegistering = true;

  registerButton.hidden = true;

  formTitle.textContent = "Create an account";
  formSubtitle.textContent =
    "Register to get started with Youth Adult Employment Website.";

  loginButton.textContent = "Create account";
  passwordInput.autocomplete = "new-password";

  showMessage("");
});

backButton.addEventListener("click", showLogin);
homeButton.addEventListener("click", function() {
  window.location.href = "/home.html";
});