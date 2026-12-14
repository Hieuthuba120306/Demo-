// Runs synchronously in <head> of every storefront page, before anything renders.
// api.js records the signed-in role in localStorage; an admin is sent to the back office
// immediately instead of waiting for the /shop request to finish.
(function () {
  try {
    if (localStorage.getItem("wonderlab_role") === "ADMIN") {
      document.documentElement.style.display = "none";
      location.replace("admin.html");
    }
  } catch (error) {
    // Storage unavailable: api.js still redirects once the session loads.
  }
})();
