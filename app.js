const menuButton = document.querySelector("#menu-button");
const siteMenu = document.querySelector("#site-menu");
const themeToggle = document.querySelector("#theme-toggle");
const siteShell = document.querySelector("#site-shell");
const imageField = document.querySelector("#image-field");
const worksPanel = document.querySelector(".works-panel");
const headerLogoImage = document.querySelector("#header-logo-image");
const worksList = document.querySelector("#works-list");
const worksPreview = document.querySelector("#works-preview");

const THEME_STORAGE_KEY = "parti-theme";
let projectContent = window.PARTI_PROJECTS || {};
let defaultProjectId = "marshalls-cbs";
const rowEntries = new Map();
const HOVER_INTENT_DELAY = 90;
const CARD_SCROLL_RESPONSE = 0.09;
const COLLAGE_BLUEPRINTS = [
  { shape: "landscape" },
  { shape: "square" },
  { shape: "landscape" },
  { shape: "square" },
  { shape: "landscape" },
  { shape: "square" },
  { shape: "landscape" },
  { shape: "square" }
];
const DESKTOP_PORTFOLIO_QUERY = "(min-width: 781px)";
let hoverIntentTimer = null;
let hoveredProjectId = null;
let cardScrollAnimationFrame = null;
let cardScrollTarget = 0;
let cardScrollPosition = 0;
let cardScrollVelocity = 0;
let cardScrollTime = 0;
let cards = [];
let rows = [];
let activeProjectId = null;
let revealObserver = null;
let worksScrollActivationFrame = null;
let lastWorksPointer = null;
let manifestGlobalListenersBound = false;
let desktopPortfolioMedia = null;
let desktopPortfolioMediaListenerBound = false;

function getOptimizedAssetPath(src, folder = "optimized") {
  if (typeof src !== "string" || !src.startsWith("assets/")) {
    return src;
  }

  const fileName = src.split("/").pop() || "";
  const stem = fileName.replace(/\.[^.]+$/, "");
  return `assets/${folder}/${stem}.webp`;
}

function createDropdown(project) {
  const dropdown = document.createElement("div");
  dropdown.className = "work-dropdown";

  const inner = document.createElement("div");
  inner.className = "work-dropdown-inner";

  const kicker = document.createElement("p");
  kicker.className = "detail-kicker";
  kicker.textContent = project.kicker;
  inner.appendChild(kicker);

  const meta = document.createElement("p");
  meta.className = "detail-meta";
  meta.textContent = project.meta;
  inner.appendChild(meta);

  const copy = document.createElement("p");
  copy.className = "detail-copy";
  copy.textContent = project.copy;
  inner.appendChild(copy);

  if (project.secondary) {
    const secondary = document.createElement("p");
    secondary.className = "detail-copy";
    secondary.textContent = project.secondary;
    inner.appendChild(secondary);
  }

  dropdown.appendChild(inner);
  return dropdown;
}

function createImageCard(projectId, index) {
  const project = projectContent[projectId];

  if (!project) {
    return null;
  }

  const blueprint = COLLAGE_BLUEPRINTS[index % COLLAGE_BLUEPRINTS.length];
  const card = document.createElement("a");
  card.className = `image-card ${blueprint.shape}`;
  card.dataset.project = projectId;
  card.href = project.pageUrl;
  card.setAttribute("aria-label", `Open ${project.title} project`);
  card.style.setProperty("--drift-duration", `${14 + (index % 5) * 2}s`);
  card.style.setProperty("--drift-delay", `${(index % 6) * -0.9}s`);

  const fill = document.createElement("div");
  fill.className = "image-fill";

  const image = document.createElement("img");
  image.className = "image-fill-media";
  image.src = getOptimizedAssetPath(project.image, "thumbs");
  image.dataset.originalSrc = project.image;
  image.alt = project.imageAlt || `${project.title} project image`;
  image.decoding = "async";
  const eagerImageCount = isDesktopPortfolioLayout() ? 4 : 8;
  image.loading = index < eagerImageCount ? "eager" : "lazy";
  image.fetchPriority = index < Math.min(4, eagerImageCount) ? "high" : "auto";
  image.style.objectPosition = project.leadCrop || "center center";
  image.addEventListener("error", () => {
    if (image.dataset.originalSrc && image.src !== image.dataset.originalSrc) {
      image.src = image.dataset.originalSrc;
    }
  }, { once: true });
  fill.appendChild(image);

  card.appendChild(fill);

  return card;
}

function isDesktopPortfolioLayout() {
  if (!desktopPortfolioMedia && typeof window.matchMedia === "function") {
    desktopPortfolioMedia = window.matchMedia(DESKTOP_PORTFOLIO_QUERY);
  }

  return desktopPortfolioMedia ? desktopPortfolioMedia.matches : true;
}

function bindPortfolioMediaListener() {
  if (desktopPortfolioMediaListenerBound || typeof window.matchMedia !== "function") {
    return;
  }

  desktopPortfolioMedia = desktopPortfolioMedia || window.matchMedia(DESKTOP_PORTFOLIO_QUERY);
  desktopPortfolioMedia.addEventListener?.("change", () => {
    clearCardScrollAnimation();
    updateCollageKeyboardAccess();
    scrollCardIntoView(findCardForProject(activeProjectId));
  });
  desktopPortfolioMediaListenerBound = true;
}

function getProjectTimestamp(project) {
  const datePattern = /\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},\s+\d{4}\b/i;
  const explicitDate = typeof project?.date === "string" ? project.date : "";
  const candidateFields = [
    explicitDate,
    typeof project?.meta === "string" ? project.meta : "",
    typeof project?.detailBody === "string" ? project.detailBody : "",
    typeof project?.detailLead === "string" ? project.detailLead : "",
    typeof project?.detailSupport === "string" ? project.detailSupport : "",
  ];

  for (const field of candidateFields) {
    if (!field) {
      continue;
    }

    const matchedDate = field.match(datePattern)?.[0] || field;
    const parsedDate = Date.parse(matchedDate);

    if (!Number.isNaN(parsedDate)) {
      return parsedDate;
    }
  }

  return null;
}

function getOrderedProjects() {
  return Object.values(projectContent)
    .filter((project) => project && project.isHidden !== true)
    .sort((a, b) => {
      const timeA = getProjectTimestamp(a);
      const timeB = getProjectTimestamp(b);

      if (timeA !== null && timeB !== null && timeA !== timeB) {
        return timeB - timeA;
      }

      if (timeA !== null && timeB === null) {
        return -1;
      }

      if (timeA === null && timeB !== null) {
        return 1;
      }

      const yearA = Number.parseInt(a.yearLabel, 10);
      const yearB = Number.parseInt(b.yearLabel, 10);

      if (!Number.isNaN(yearA) && !Number.isNaN(yearB) && yearA !== yearB) {
        return yearB - yearA;
      }

      if (!Number.isNaN(yearA) && Number.isNaN(yearB)) {
        return -1;
      }

      if (Number.isNaN(yearA) && !Number.isNaN(yearB)) {
        return 1;
      }

      return (a.navLabel || a.title || a.slug).localeCompare(b.navLabel || b.title || b.slug);
    });
}

function renderWorksList() {
  if (!worksList) {
    return;
  }

  const orderedProjects = getOrderedProjects();
  worksList.innerHTML = orderedProjects
    .map((project) => {
      return `
        <a class="work-row" href="${project.pageUrl}" data-project="${project.slug}">
          <span>${project.navLabel}</span>
          <span>${project.yearLabel}</span>
        </a>
      `;
    })
    .join("");

  rows = Array.from(worksList.querySelectorAll(".work-row"));
}

function renderImageField() {
  if (!imageField) {
    return;
  }

  const orderedProjectIds = rows.map((row) => row.dataset.project);

  imageField.innerHTML = "";

  orderedProjectIds.forEach((projectId, index) => {
    const card = createImageCard(projectId, index);

    if (!card) {
      return;
    }

    imageField.appendChild(card);
  });

  cards = Array.from(imageField.querySelectorAll(".image-card"));
}

function decorateWorkRows() {
  rowEntries.clear();

  rows.forEach((row) => {
    const project = projectContent[row.dataset.project];

    if (!project || !row.parentElement) {
      return;
    }

    const entry = document.createElement("div");
    entry.className = "work-entry";

    row.parentElement.insertBefore(entry, row);
    entry.appendChild(row);
    entry.appendChild(createDropdown(project));

    rowEntries.set(row.dataset.project, entry);
  });
}

function initializeRevealObserver() {
  revealObserver?.disconnect();

  revealObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          revealObserver?.unobserve(entry.target);
        }
      });
    },
    {
      threshold: 0.14,
      rootMargin: "0px 0px -8% 0px",
    }
  );
}

function observeRevealTargets() {
  initializeRevealObserver();

  const staticTargets = [
    document.querySelector(".site-header"),
    document.querySelector(".info-strip"),
    document.querySelector(".site-footer"),
  ].filter(Boolean);

  staticTargets.forEach((target, index) => {
    target.classList.add("reveal-item");
    target.style.setProperty("--reveal-delay", `${index * 80}ms`);
  });

  const targets = [
    ...staticTargets,
    ...cards,
  ];

  targets.forEach((target) => {
    revealObserver?.observe(target);
  });
}

function toggleMenu(forceOpen) {
  const shouldOpen = typeof forceOpen === "boolean" ? forceOpen : !siteMenu?.classList.contains("is-open");

  siteMenu?.classList.toggle("is-open", shouldOpen);
  menuButton?.setAttribute("aria-expanded", String(shouldOpen));
  menuButton?.setAttribute("aria-label", shouldOpen ? "Close menu" : "Open menu");
  document.body.classList.toggle("menu-open", shouldOpen);
}

function setTheme(theme) {
  const nextTheme = theme === "light" ? "light" : "dark";

  document.documentElement.setAttribute("data-theme", nextTheme);
  siteShell?.setAttribute("data-theme", nextTheme);
  if (themeToggle) {
    themeToggle.textContent = nextTheme === "dark" ? "Light" : "Dark";
  }

  if (headerLogoImage) {
    headerLogoImage.src = "assets/parti-logo-purple.png";
  }

  window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
}

function getPreferredTheme(defaultTheme = "light") {
  const storedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
  return storedTheme === "light" || storedTheme === "dark" ? storedTheme : defaultTheme;
}

function clearCardScrollAnimation() {
  if (cardScrollAnimationFrame) {
    window.cancelAnimationFrame(cardScrollAnimationFrame);
    cardScrollAnimationFrame = null;
  }
}

function animateCardScroll(timestamp) {
  const elapsed = Math.min((timestamp - cardScrollTime) / 1000, 0.05);
  cardScrollTime = timestamp;
  const response = CARD_SCROLL_RESPONSE;
  const distance = cardScrollPosition - cardScrollTarget;
  const momentum = cardScrollVelocity + distance / response;
  const decay = Math.exp(-elapsed / response);

  cardScrollPosition = cardScrollTarget + (distance + momentum * elapsed) * decay;
  cardScrollVelocity = (cardScrollVelocity - momentum * elapsed / response) * decay;

  if (Math.abs(cardScrollPosition - cardScrollTarget) < 0.5 && Math.abs(cardScrollVelocity) < 5) {
    imageField.scrollTop = cardScrollTarget;
    cardScrollAnimationFrame = null;
    return;
  }

  imageField.scrollTop = cardScrollPosition;
  cardScrollAnimationFrame = requestAnimationFrame(animateCardScroll);
}

function scrollCardIntoView(card) {
  if (!card || !imageField || !isDesktopPortfolioLayout()) return;

  const fieldRect = imageField.getBoundingClientRect();
  const cardRect = card.getBoundingClientRect();
  const startTop = imageField.scrollTop;
  const distanceToCenter = cardRect.top + cardRect.height / 2 - fieldRect.top - imageField.clientHeight / 2;
  const maxTop = imageField.scrollHeight - imageField.clientHeight;
  cardScrollTarget = Math.min(Math.max(0, startTop + distanceToCenter), maxTop);

  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    clearCardScrollAnimation();
    imageField.scrollTop = cardScrollTarget;
    return;
  }

  // Retarget the running animation without resetting its speed.
  if (cardScrollAnimationFrame || Math.abs(cardScrollTarget - startTop) < 1) return;
  cardScrollPosition = startTop;
  cardScrollVelocity = 0;
  cardScrollTime = performance.now();
  cardScrollAnimationFrame = requestAnimationFrame(animateCardScroll);
}

function findCardForProject(projectId) {
  return cards.find((card) => card.dataset.project === projectId);
}

function activateProject(projectId) {
  if (projectId === activeProjectId) return;
  activeProjectId = projectId;
  rows.forEach((row) => row.classList.toggle("is-active", row.dataset.project === projectId));
  rowEntries.forEach((entry, id) => entry.classList.toggle("is-open", id === projectId));
  cards.forEach((card) => card.classList.toggle("is-active", card.dataset.project === projectId));
  const project = projectContent[projectId];
  if (worksPreview && project) {
    worksPreview.replaceChildren(createDropdown(project));
    worksPreview.scrollTop = 0;
  }
  scrollCardIntoView(findCardForProject(projectId));
}

function clearHoverIntent() {
  clearTimeout(hoverIntentTimer);
  hoverIntentTimer = null;
}

function queueHoveredProject(element) {
  const row = element?.closest(".work-row");
  if (!row || row.dataset.project === activeProjectId) {
    clearHoverIntent();
    return;
  }
  if (hoverIntentTimer && hoveredProjectId === row.dataset.project) return;
  clearHoverIntent();
  hoveredProjectId = row.dataset.project;
  hoverIntentTimer = setTimeout(() => {
    hoverIntentTimer = null;
    activateProject(hoveredProjectId);
  }, HOVER_INTENT_DELAY);
}

function updateCollageKeyboardAccess() {
  cards.forEach((card) => {
    if (isDesktopPortfolioLayout()) card.tabIndex = -1;
    else card.removeAttribute("tabindex");
  });
}

function bindPortfolioInteractions() {
  rows.forEach((row) => {
    row.addEventListener("focus", () => {
      clearHoverIntent();
      activateProject(row.dataset.project);
    });
  });

  if (manifestGlobalListenersBound) return;
  worksPanel?.addEventListener("pointermove", (event) => {
    if (!isDesktopPortfolioLayout() || event.pointerType === "touch") return;
    lastWorksPointer = { x: event.clientX, y: event.clientY };
    queueHoveredProject(event.target);
  }, { passive: true });

  worksPanel?.addEventListener("pointerleave", () => {
    lastWorksPointer = null;
    clearHoverIntent();
  });

  worksList?.addEventListener("scroll", () => {
    if (!isDesktopPortfolioLayout() || !lastWorksPointer || worksScrollActivationFrame) return;
    worksScrollActivationFrame = requestAnimationFrame(() => {
      worksScrollActivationFrame = null;
      if (lastWorksPointer) {
        queueHoveredProject(document.elementFromPoint(lastWorksPointer.x, lastWorksPointer.y));
      }
    });
  }, { passive: true });
  manifestGlobalListenersBound = true;
}

async function initializePortfolio() {
  setTheme(getPreferredTheme(siteShell?.getAttribute("data-theme") || "light"));
  projectContent = window.PARTI_PROJECT_STORE?.getMergedProjects?.() || window.PARTI_PROJECTS || {};
  renderPortfolio();

  if (window.PARTI_PROJECT_STORE?.ready?.then) {
    window.PARTI_PROJECT_STORE.ready.then(() => {
      const nextProjectContent = window.PARTI_PROJECT_STORE?.getMergedProjects?.() || window.PARTI_PROJECTS || {};

      if (JSON.stringify(nextProjectContent) === JSON.stringify(projectContent)) {
        return;
      }

      projectContent = nextProjectContent;
      renderPortfolio();
    });
  }
}

function renderPortfolio() {
  const orderedProjects = getOrderedProjects();
  defaultProjectId = orderedProjects[0]?.slug || "marshalls-cbs";

  renderWorksList();
  renderImageField();
  decorateWorkRows();
  observeRevealTargets();
  bindPortfolioInteractions();
  updateCollageKeyboardAccess();

  bindPortfolioMediaListener();

  activeProjectId = null;
  activateProject(defaultProjectId);
}

menuButton?.addEventListener("click", () => {
  toggleMenu();
});

siteMenu?.querySelectorAll("a").forEach((link) => {
  link.addEventListener("click", () => {
    toggleMenu(false);
  });
});

themeToggle?.addEventListener("click", () => {
  const nextTheme = siteShell?.getAttribute("data-theme") === "dark" ? "light" : "dark";
  setTheme(nextTheme);
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && siteMenu?.classList.contains("is-open")) {
    toggleMenu(false);
    menuButton?.focus();
  }
});

initializePortfolio();
