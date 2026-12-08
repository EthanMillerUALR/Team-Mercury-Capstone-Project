// Retrieve the user's saved profile picture for the current page.
async function loadNavigationProfilePicture() {
  const picture = document.getElementById("navProfilePicture");
  const fallback = document.getElementById("navProfileFallback");

  // This page does not have a profile picture area.
  if (!picture || !fallback) return;

  const token = sessionStorage.getItem("authToken");

  // No logged-in user: display the fallback.
  if (!token) return;

  try {
    // First retrieve the user's profile information.
    const profileResponse = await fetch("/api/me", {
      headers: {
        Authorization: "Bearer " + token
      }
    });

    if (!profileResponse.ok) return;

    const data = await profileResponse.json();
    const userName = data.user?.name || "";

    // Use the user's initial if no picture exists.
    fallback.textContent = userName.trim().charAt(0).toUpperCase() || "?";

    if (!data.profile?.picture_path) return;

    // Retrieve the actual saved image.
    const imageResponse = await fetch("/api/profile/picture", {
      headers: {
        Authorization: "Bearer " + token
      }
    });

    if (!imageResponse.ok) return;

    const imageBlob = await imageResponse.blob();
    const imageUrl = URL.createObjectURL(imageBlob);

    picture.src = imageUrl;
    picture.hidden = false;
    fallback.hidden = true;

  } catch (error) {
    console.error("Navigation profile picture error:", error);
  }
}

loadNavigationProfilePicture();
