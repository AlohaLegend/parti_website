(function () {
  const THEME_KEY = "parti-theme";
  const shell = document.querySelector("[data-portal-shell]");
  const toggle = document.querySelector("[data-theme-toggle]");

  function applyTheme(theme) {
    const next = theme === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", next);
    shell?.setAttribute("data-theme", next);
    if (toggle) toggle.textContent = next === "dark" ? "Light" : "Dark";
    try { window.localStorage.setItem(THEME_KEY, next); } catch {}
  }

  let savedTheme;
  try { savedTheme = window.localStorage.getItem(THEME_KEY); } catch {}
  applyTheme(savedTheme || "light");

  window.PARTI_FORM = {
    focusError(step) {
      const invalid = step.querySelector('[aria-invalid="true"]');
      const groupError = [...step.querySelectorAll("[data-group-error]")].find((item) => item.textContent);
      const group = groupError && step.querySelector(`[data-checkbox-group="${groupError.dataset.groupError}"]`);
      const field = invalid || group?.querySelector("input");
      field?.focus();
    },
    showStep(steps, progressItems, currentStep, moveFocus) {
      steps.forEach((step, index) => step.classList.toggle("is-active", index === currentStep));
      progressItems.forEach((item, index) => {
        item.classList.toggle("is-active", index === currentStep);
        item.classList.toggle("is-complete", index < currentStep);
        if (index === currentStep) item.setAttribute("aria-current", "step");
        else item.removeAttribute("aria-current");
      });
      if (!moveFocus) return;
      const heading = steps[currentStep].querySelector(".form-step-head h2");
      if (!heading) return;
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
      heading.scrollIntoView({ block: "start" });
    },
    localDate() {
      const now = new Date();
      return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
        .map((part) => String(part).padStart(2, "0")).join("-");
    },
    async insert(client, table, payload) {
      try {
        return await client.from(table).insert(payload);
      } catch (error) {
        return { error };
      }
    }
  };
  toggle?.addEventListener("click", () => {
    applyTheme(document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark");
  });

  const reveals = [...document.querySelectorAll("[data-reveal]")];
  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.08 });
    reveals.forEach((element) => observer.observe(element));
  } else {
    reveals.forEach((element) => element.classList.add("is-visible"));
  }
})();
