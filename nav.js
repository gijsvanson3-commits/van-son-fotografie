// Mobiel menu: op smalle schermen klapt de lijst met links in achter de knop "Menu".
// Zonder JavaScript blijven alle links gewoon zichtbaar. Dit script staat direct na de kopbalk
// en draait meteen (zonder defer), zodat de balk niet verspringt als de pagina laadt.
// Met JavaScript aan mogen teksten pas bij hover verschijnen (werkwijze, blogkaarten);
// zonder JavaScript blijven ze gewoon zichtbaar. Zie "Tekst die verschijnt bij hover" in site.css.
document.documentElement.classList.add("js-hover");

(function () {
  const nav = document.querySelector("[data-site-nav]");
  const toggle = nav?.querySelector("[data-menu-toggle]");
  const menu = nav?.querySelector("#site-menu");
  if (!nav || !toggle || !menu) return;

  nav.classList.add("has-menu");
  toggle.hidden = false;

  function setOpen(open) {
    nav.classList.toggle("is-open", open);
    toggle.setAttribute("aria-expanded", String(open));
    toggle.querySelector("[data-menu-label]").textContent = open ? "Sluit" : "Menu";
  }

  toggle.addEventListener("click", () => setOpen(!nav.classList.contains("is-open")));

  // Een link in het menu (bijvoorbeeld naar #contact) sluit het menu.
  menu.addEventListener("click", (event) => {
    if (event.target.closest("a")) setOpen(false);
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && nav.classList.contains("is-open")) {
      setOpen(false);
      toggle.focus();
    }
  });
})();
