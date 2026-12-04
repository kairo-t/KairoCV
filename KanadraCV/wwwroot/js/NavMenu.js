function setNavExpanded(expanded) {
    const toggler = document.querySelector(".navbar-toggler");
    if (toggler) toggler.setAttribute("aria-expanded", expanded ? "true" : "false");
}

function toggleNav() {
    let nav = document.querySelector(".nav-menu");
    let body = document.body;
    let navItems = document.querySelectorAll(".nav-item").length;

    // Dynamically set the CSS variable for menu height
    document.documentElement.style.setProperty("--menu-items", navItems);

    if (nav.classList.contains("nav-open")) {
        nav.classList.remove("nav-open");
        body.style.overflow = ""; // Restore scrolling
        setNavExpanded(false);
    } else {
        nav.classList.add("nav-open");
        body.style.overflow = "hidden"; // Disable scrolling
        setNavExpanded(true);
    }
}

// Idempotent close: used after a nav selection so the mobile menu collapses.
// No-op when the menu is already closed (e.g. the persistent desktop sidebar).
function closeNav() {
    let nav = document.querySelector(".nav-menu");
    if (nav && nav.classList.contains("nav-open")) {
        nav.classList.remove("nav-open");
        document.body.style.overflow = "";
        setNavExpanded(false);
    }
}
