// Elements used to switch between the login and welcome views.
const authView = document.getElementById("authView");
const welcomeView = document.getElementById("welcomeView");
const backButton = document.getElementById("backButton");
const homeButton = document.getElementById("homeButton");

const authForm = document.getElementById("authForm");

const nameInput = document.getElementById("name");
const roleInputs = document.querySelectorAll('input[name="role"]');
const companyNameInput = document.getElementById("companyName");

const nameField = document.getElementById("nameField");
const roleField = document.getElementById("roleField");
const companyField = document.getElementById("companyField");

function getSelectedRole() {
  const selected = document.querySelector('input[name="role"]:checked');
  return selected ? selected.value : "";
}

const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");

const loginButton = document.getElementById("loginButton");
const registerButton = document.getElementById("registerButton");

const formTitle = document.getElementById("formTitle");
const formSubtitle = document.getElementById("formSubtitle");
const message = document.getElementById("message");

const welcomeName = document.getElementById("welcomeName");
const welcomeEmail = document.getElementById("welcomeEmail");
const welcomeRole = document.getElementById("welcomeRole");
const welcomeId = document.getElementById("welcomeId");


let busy = false;
let isRegistering = false;


// Displays a message beneath the form.
function showMessage(text, type = "") {
  message.textContent = text;
  message.className = "message " + type;
}


// Shows or hides the fields that are only needed during registration.
function setRegistrationFields(visible) {
  nameField.hidden = !visible;
  roleField.hidden = !visible;

  nameInput.required = visible;

  updateCompanyField();
}


// Shows the company-name field only when registering as an employer.
function updateCompanyField() {
  const isEmployer = isRegistering && getSelectedRole() === "employer";

  companyField.hidden = !isEmployer;
  companyNameInput.required = isEmployer;
}


// Switches to the welcome screen after a successful login.
function showWelcome(name, email, role, id) {
  authForm.reset();

  authView.hidden = true;
  welcomeView.hidden = false;

  backButton.hidden = false;
  homeButton.hidden = false;

  welcomeName.textContent = "Name: " + name;
  welcomeEmail.textContent = "Email: " + email;

  welcomeRole.textContent =
    "Account Type: " +
    (role === "employer" ? "Employer" : "Job Applicant");

  welcomeId.textContent = "Account ID: " + id;
}


// Returns the page to its normal login state.
function showLogin() {
  authForm.reset();

  welcomeView.hidden = true;
  authView.hidden = false;

  backButton.hidden = true;
  homeButton.hidden = true;

  isRegistering = false;

  setRegistrationFields(false);

  formTitle.textContent = "Welcome!";
  formSubtitle.textContent =
    "Log in to continue to Young Adult Employment.";

  loginButton.textContent = "Log in";
  registerButton.textContent = "Register";

  passwordInput.autocomplete = "current-password";

  showMessage("");
}


// Switches between login and registration.
function toggleRegistration() {
  if (busy) return;

  isRegistering = !isRegistering;

  authForm.reset();
  setRegistrationFields(isRegistering);

  if (isRegistering) {
    formTitle.textContent = "Create an account";
    formSubtitle.textContent =
      "Register to get started with Young Adult Employment.";

    loginButton.textContent = "Create account";
    registerButton.textContent = "Back to login";

    passwordInput.autocomplete = "new-password";
  } else {
    formTitle.textContent = "Welcome!";
    formSubtitle.textContent =
      "Log in to continue to Young Adult Employment.";

    loginButton.textContent = "Log in";
    registerButton.textContent = "Register";

    passwordInput.autocomplete = "current-password";
  }

  showMessage("");
}


// Sends login or registration information to the backend.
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

  if (password.length < 8 || password.length > 128) {
    showMessage(
      "Password must contain between 8 and 128 characters.",
      "error"
    );
    return;
  }

  // Build the request according to whether this is login or registration.
  const requestBody = {
    email,
    password
  };

  if (path === "/api/register") {
    const name = nameInput.value.trim();
    const role = getSelectedRole();
    const companyName = companyNameInput.value.trim();

    if (!name || name.length > 100) {
      showMessage("Please enter your full name (maximum 100 characters).", "error");
      return;
    }

    if (role !== "applicant" && role !== "employer") {
      showMessage("Please select a valid account type.", "error");
      return;
    }

    if (role === "employer" && !companyName) {
      showMessage("Please enter your company name.", "error");
      return;
    }

    requestBody.name = name;
    requestBody.role = role;

    if (role === "employer") {
      requestBody.company_name = companyName;
    }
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
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(requestBody)
    });

    const data = await response.json();

    if (!response.ok) {
      if (response.status === 400) {
        showMessage(
          data.error || "Please check the information you entered.",
          "error"
        );
      } else if (response.status === 401) {
        showMessage(
          "Login failed. Please check your email and password.",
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
      // Save the authentication information for later API requests.
      sessionStorage.setItem("authToken", data.token);
      sessionStorage.setItem("userEmail", data.user.email);
      sessionStorage.setItem("userId", String(data.user.id));
      sessionStorage.setItem("userName", data.user.name);
      sessionStorage.setItem("userRole", data.user.role);

      showWelcome(
        data.user.name,
        data.user.email,
        data.user.role,
        data.user.id
      );
    } else {
      // Registration creates the account, but does not log the user in.
      isRegistering = false;

      setRegistrationFields(false);

      formTitle.textContent = "Account created!";
      formSubtitle.textContent =
        "Your account has been created. Please log in.";

      loginButton.textContent = "Log in";
      registerButton.textContent = "Register";

      authForm.reset();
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

    if (!authView.hidden) {
      loginButton.textContent = isRegistering
        ? "Create account"
        : "Log in";
    }
  }
}


// Form submission.
authForm.addEventListener("submit", function(event) {
  event.preventDefault();

  send(isRegistering ? "/api/register" : "/api/login");
});


// Registration/login toggle.
registerButton.addEventListener("click", toggleRegistration);


// Update the company-name field when the selected account type changes.
roleInputs.forEach(function(input) {
  input.addEventListener("change", updateCompanyField);
});


// Navigation buttons.
backButton.addEventListener("click", showLogin);

homeButton.addEventListener("click", function() {
  window.location.href = "/home.html";
});