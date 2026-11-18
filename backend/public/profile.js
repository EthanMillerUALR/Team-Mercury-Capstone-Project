const token = sessionStorage.getItem("authToken");

const message = document.getElementById("profileMessage");
const profilePicture = document.getElementById("profilePicture");
const pictureFallback = document.getElementById("profilePictureFallback");
const pictureFile = document.getElementById("pictureFile");
const pictureFileName = document.getElementById("pictureFileName");
const removePictureButton = document.getElementById("removePictureButton");
const resumeSection = document.getElementById("resumeSection");
const resumeFile = document.getElementById("resumeFile");
const resumeFileName = document.getElementById("resumeFileName");
const downloadResumeButton = document.getElementById("downloadResumeButton");
const removeResumeButton = document.getElementById("removeResumeButton");

if (!token) {
  window.location.replace("/");
}

function showMessage(text, type = "") {
  message.textContent = text;
  message.className = "message " + type;
}

async function apiFetch(url, options = {}) {
  const headers = new Headers(options.headers || {});
  headers.set("Authorization", "Bearer " + token);
  return fetch(url, { ...options, headers });
}

async function loadProfile() {
  try {
    const response = await apiFetch("/api/me");
    if (response.status === 401) {
      sessionStorage.clear();
      window.location.replace("/");
      return;
    }
    if (!response.ok) throw new Error("Could not load profile information.");

    const data = await response.json();
    const picturePath = data.profile?.picture_path;
    if (picturePath) {
      const imageResponse = await apiFetch("/api/profile/picture");
      if (imageResponse.ok) {
        if (profilePicture.dataset.objectUrl) URL.revokeObjectURL(profilePicture.dataset.objectUrl);
        const objectUrl = URL.createObjectURL(await imageResponse.blob());
        profilePicture.dataset.objectUrl = objectUrl;
        profilePicture.src = objectUrl;
        profilePicture.hidden = false;
        pictureFallback.hidden = true;
        removePictureButton.hidden = false;
      }
    }

    if (data.user?.name) {
      const initial = data.user.name.trim().charAt(0).toUpperCase();
      pictureFallback.textContent = initial || "?";
    }

    if (data.user?.role === "applicant") {
      resumeSection.hidden = false;
      if (data.applicant?.resume_path) {
        resumeFileName.textContent = "A resume is currently uploaded.";
        downloadResumeButton.hidden = false;
        removeResumeButton.hidden = false;
      }
    }
  } catch (error) {
    showMessage(error.message || "Could not load your profile.", "error");
  }
}

async function uploadFile(endpoint, file, label) {
  if (!file) return;
  const form = new FormData();
  form.append("file", file);
  showMessage("Uploading " + label.toLowerCase() + "...");

  try {
    const response = await apiFetch(endpoint, { method: "POST", body: form });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Upload failed.");
    showMessage(label + " uploaded successfully.", "success");
    await loadProfile();
  } catch (error) {
    showMessage(error.message || "Upload failed. Please try again.", "error");
  }
}

pictureFile.addEventListener("change", () => {
  const file = pictureFile.files[0];
  if (!file) return;
  pictureFileName.textContent = file.name;
  uploadFile("/api/profile/picture", file, "Profile picture");
  pictureFile.value = "";
});

resumeFile.addEventListener("change", () => {
  const file = resumeFile.files[0];
  if (!file) return;
  resumeFileName.textContent = file.name;
  uploadFile("/api/profile/resume", file, "Resume");
  resumeFile.value = "";
});

async function removeFile(endpoint, label) {
  if (!window.confirm("Remove your current " + label.toLowerCase() + "?")) return;
  try {
    const response = await apiFetch(endpoint, { method: "DELETE" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not remove file.");
    if (label === "Profile picture") {
      if (profilePicture.dataset.objectUrl) URL.revokeObjectURL(profilePicture.dataset.objectUrl);
      delete profilePicture.dataset.objectUrl;
      profilePicture.removeAttribute("src");
      profilePicture.hidden = true;
      pictureFallback.hidden = false;
      removePictureButton.hidden = true;
      pictureFileName.textContent = "No picture selected.";
    } else {
      resumeFileName.textContent = "No resume uploaded.";
      downloadResumeButton.hidden = true;
      removeResumeButton.hidden = true;
    }
    showMessage(label + " removed.", "success");
  } catch (error) {
    showMessage(error.message || "Could not remove file.", "error");
  }
}

removePictureButton.addEventListener("click", () => removeFile("/api/profile/picture", "Profile picture"));
removeResumeButton.addEventListener("click", () => removeFile("/api/profile/resume", "Resume"));

downloadResumeButton.addEventListener("click", async () => {
  try {
    const response = await apiFetch("/api/profile/resume");
    if (!response.ok) {
      const data = await response.json();
      throw new Error(data.error || "Could not download resume.");
    }
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement("a");
    link.href = url;
    const disposition = response.headers.get("Content-Disposition") || "";
    const filename = disposition.match(/filename="?([^";]+)"?/i);
    link.download = filename ? filename[1] : "resume";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  } catch (error) {
    showMessage(error.message || "Could not download resume.", "error");
  }
});

loadProfile();
