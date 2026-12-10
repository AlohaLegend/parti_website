const menuButton = document.querySelector("#menu-button");
const siteMenu = document.querySelector("#site-menu");
const themeToggle = document.querySelector("#theme-toggle");
const siteShell = document.querySelector("#site-shell");
const imageField = document.querySelector("#image-field");
const worksPanel = document.querySelector(".works-panel");
const headerLogoImage = document.querySelector("#header-logo-image");
const worksList = document.querySelector("#works-list");

const THEME_STORAGE_KEY = "parti-theme";
let projectContent = window.PARTI_PROJECTS || {};
let defaultProjectId = "marshalls-cbs";
const rowEntries = new Map();
const HOVER_INTENT_DELAY = 210;
const CARD_SCROLL_DELAY = 180;
const CARD_SCROLL_DURATION = 680;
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
const MAX_COLLAGE_CARDS = 36;
const DESKTOP_PORTFOLIO_QUERY = "(min-width: 781px)";
let hoverIntentTimer = null;
let cardScrollTimer = null;
let cardScrollAnimationFrame = null;
let cards = [];
let rows = [];
let activeProjectId = null;
let revealObserver = null;
let rowScrollObserver = null;
let cardVisibilityObserver = null;
let isSyncingCardScroll = false;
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
    clearCardScrollIntent();
    initializeRowScrollObserver();
    initializeCardVisibilityObserver();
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

  const orderedProjectIds = rows
    .map((row) => row.dataset.project)
    .filter((projectId) => projectContent[projectId]?.showInCollage !== false)
    .slice(0, MAX_COLLAGE_CARDS);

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

function easeInOutCubic(progress) {
  return progress < 0.5
    ? 4 * progress * progress * progress
    : 1 - Math.pow(-2 * progress + 2, 3) / 2;
}

function scrollCardIntoView(card, options = {}) {
  if (!card || !imageField) {
    return;
  }

  if (!isDesktopPortfolioLayout()) {
    card.scrollIntoView({
      inline: "center",
      block: "nearest",
      behavior: "smooth",
    });
    return;
  }

  const fieldRect = imageField.getBoundingClientRect();
  const cardRect = card.getBoundingClientRect();
  const currentTop = imageField.scrollTop;
  const visibleHeight = imageField.clientHeight;
  const revealPadding = options.revealPadding ?? 72;
  const cardOffsetTop = cardRect.top - fieldRect.top + currentTop;
  const maxScrollTop = Math.max(0, imageField.scrollHeight - visibleHeight);
  let targetTop = currentTop;

  if (options.align === "center") {
    targetTop = cardOffsetTop - (visibleHeight / 2) + (cardRect.height / 2);
  } else {
    const visibleTop = currentTop + revealPadding;
    const visibleBottom = currentTop + visibleHeight - revealPadding;
    const cardTop = cardOffsetTop;
    const cardBottom = cardOffsetTop + cardRect.height;

    if (cardTop < visibleTop) {
      targetTop = cardTop - revealPadding;
    } else if (cardBottom > visibleBottom) {
      targetTop = cardBottom - visibleHeight + revealPadding;
    }
  }

  targetTop = Math.min(Math.max(0, targetTop), maxScrollTop);

  if (Math.abs(targetTop - currentTop) < 6) {
    return;
  }

  clearCardScrollAnimation();
  isSyncingCardScroll = true;

  const startTop = currentTop;
  const startTime = performance.now();

  const animate = (timestamp) => {
    const elapsed = timestamp - startTime;
    const progress = Math.min(elapsed / CARD_SCROLL_DURATION, 1);
    const easedProgress = easeInOutCubic(progress);
    const nextTop = startTop + (targetTop - startTop) * easedProgress;

    imageField.scrollTop = nextTop;

    if (progress < 1) {
      cardScrollAnimationFrame = window.requestAnimationFrame(animate);
    } else {
      cardScrollAnimationFrame = null;
      window.setTimeout(() => {
        isSyncingCardScroll = false;
      }, 120);
    }
  };

  cardScrollAnimationFrame = window.requestAnimationFrame(animate);
}

function clearCardScrollIntent() {
  if (cardScrollTimer) {
    window.clearTimeout(cardScrollTimer);
    cardScrollTimer = null;
  }

  clearCardScrollAnimation();
  isSyncingCardScroll = false;
}

function findCardForProject(projectId) {
  return cards.find((card) => card.dataset.project === projectId) || null;
}

function scheduleCardScroll(card, options = {}) {
  clearCardScrollIntent();

  if (!card) {
    return;
  }

  if (!isDesktopPortfolioLayout()) {
    scrollCardIntoView(card, options);
    return;
  }

  cardScrollTimer = window.setTimeout(() => {
    scrollCardIntoView(card, options);
    cardScrollTimer = null;
  }, CARD_SCROLL_DELAY);
}

function scrollWorkEntryIntoView(entry) {
  if (!entry) {
    return;
  }

  if (!isDesktopPortfolioLayout()) {
    return;
  }

  const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
  const entryRect = entry.getBoundingClientRect();
  const topThreshold = 120;
  const bottomThreshold = viewportHeight - 120;
  const isVisible = entryRect.top >= topThreshold && entryRect.bottom <= bottomThreshold;

  if (isVisible) {
    return;
  }

  entry.scrollIntoView({
    block: "center",
    behavior: "smooth",
  });
}

function activateProject(projectId, source = "right", options = {}) {
  const activeId = projectContent[projectId] ? projectId : defaultProjectId;
  const hasChanged = activeId !== activeProjectId;
  const shouldCenterCard = options.centerCard === true;

  if (hasChanged) {
    activeProjectId = activeId;

    rows.forEach((row) => {
      row.classList.toggle("is-active", row.dataset.project === activeId);
    });

    rowEntries.forEach((entry, entryProjectId) => {
      entry.classList.toggle("is-open", entryProjectId === activeId);
    });

    cards.forEach((card) => {
      card.classList.toggle("is-active", card.dataset.project === activeId);
    });
  }

  if (!isDesktopPortfolioLayout()) {
    clearCardScrollIntent();
    return;
  }

  if (source === "right" && shouldCenterCard) {
    scheduleCardScroll(findCardForProject(activeId), { align: "center" });
  } else if (source === "right") {
    scheduleCardScroll(findCardForProject(activeId), { align: "nearest" });
  } else {
    clearCardScrollIntent();
    scrollWorkEntryIntoView(rowEntries.get(activeId));
  }
}

function clearHoverIntent() {
  if (hoverIntentTimer) {
    window.clearTimeout(hoverIntentTimer);
    hoverIntentTimer = null;
  }
}

function scheduleProjectActivation(projectId, source = "right") {
  clearHoverIntent();

  if (source === "right") {
    activateProject(projectId, source);
    return;
  }

  hoverIntentTimer = window.setTimeout(() => {
    activateProject(projectId, source);
    hoverIntentTimer = null;
  }, HOVER_INTENT_DELAY);
}

function activateProjectFromManifestElement(element) {
  const entry = element?.closest?.(".work-entry");
  const row = element?.closest?.(".work-row") || entry?.querySelector?.(".work-row");

  if (row?.dataset.project) {
    activateProject(row.dataset.project, "right");
  }
}

function reconcileManifestHoverFromPoint(x, y) {
  if (!isDesktopPortfolioLayout()) {
    return;
  }

  activateProjectFromManifestElement(document.elementFromPoint(x, y));
}

function isPointerInsideWorksPanel() {
  if (!lastWorksPointer || !worksPanel) {
    return false;
  }

  const rect = worksPanel.getBoundingClientRect();
  return (
    lastWorksPointer.x >= rect.left &&
    lastWorksPointer.x <= rect.right &&
    lastWorksPointer.y >= rect.top &&
    lastWorksPointer.y <= rect.bottom
  );
}

function scheduleManifestScrollReconcile() {
  if (worksScrollActivationFrame) {
    window.cancelAnimationFrame(worksScrollActivationFrame);
  }

  worksScrollActivationFrame = window.requestAnimationFrame(() => {
    worksScrollActivationFrame = null;
    const panelRect = worksPanel?.getBoundingClientRect();

    if (!panelRect) {
      return;
    }

    const x = lastWorksPointer?.x ?? panelRect.left + panelRect.width / 2;
    const y = lastWorksPointer?.y ?? Math.min(Math.max(panelRect.top + panelRect.height / 2, panelRect.top + 12), panelRect.bottom - 12);

    reconcileManifestHoverFromPoint(x, y);
  });
}

function bindPortfolioInteractions() {
  rows.forEach((row) => {
    const entry = rowEntries.get(row.dataset.project);

    entry?.addEventListener("pointerenter", () => {
      if (!isDesktopPortfolioLayout()) {
        return;
      }

      activateProject(row.dataset.project, "right");
    });

    row.addEventListener("focus", () => {
      clearHoverIntent();
      activateProject(row.dataset.project, "right", { centerCard: true });
    });
    row.addEventListener("pointerenter", () => {
      if (!isDesktopPortfolioLayout()) {
        return;
      }

      scheduleProjectActivation(row.dataset.project, "right");
    });
    row.addEventListener("click", (event) => {
      clearHoverIntent();
      activateProject(row.dataset.project, "right");

      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
        return;
      }

      event.preventDefault();
      document.body.classList.add("is-page-transitioning");
      window.setTimeout(() => {
        window.location.href = row.href;
      }, 120);
    });
  });

  if (!manifestGlobalListenersBound) {
    worksPanel?.addEventListener("pointermove", (event) => {
      if (!isDesktopPortfolioLayout()) {
        return;
      }

      lastWorksPointer = { x: event.clientX, y: event.clientY };

      if (event.target.closest(".work-entry, .work-row")) {
        activateProjectFromManifestElement(event.target);
      }
    }, { passive: true });

    window.addEventListener("scroll", scheduleManifestScrollReconcile, { passive: true });
    manifestGlobalListenersBound = true;
  }

  cards.forEach((card) => {
    card.addEventListener("focus", () => {
      clearHoverIntent();
      activateProject(card.dataset.project, "left");
    });
    card.addEventListener("pointerenter", () => {
      if (!isDesktopPortfolioLayout()) {
        return;
      }

      scheduleProjectActivation(card.dataset.project, "left");
    });
  });
}

function initializeRowScrollObserver() {
  rowScrollObserver?.disconnect();

  if (!rows.length || !isDesktopPortfolioLayout()) {
    return;
  }

  rowScrollObserver = new IntersectionObserver(
    (entries) => {
      if (window.scrollY < 24) {
        return;
      }

      if (isPointerInsideWorksPanel()) {
        return;
      }

      const centeredEntry = entries
        .filter((entry) => entry.isIntersecting)
        .sort((a, b) => {
          const viewportCenter = window.innerHeight / 2;
          const aCenter = a.boundingClientRect.top + a.boundingClientRect.height / 2;
          const bCenter = b.boundingClientRect.top + b.boundingClientRect.height / 2;

          return Math.abs(aCenter - viewportCenter) - Math.abs(bCenter - viewportCenter);
        })[0];

      const projectId = centeredEntry?.target?.dataset.project;

      if (projectId && projectId !== activeProjectId) {
        activateProject(projectId, "right");
      }
    },
    {
      root: null,
      rootMargin: "-42% 0px -42% 0px",
      threshold: 0,
    }
  );

  rows.forEach((row) => {
    rowScrollObserver.observe(row);
  });
}

function initializeCardVisibilityObserver() {
  cardVisibilityObserver?.disconnect();

  if (!imageField || !cards.length || !isDesktopPortfolioLayout()) {
    return;
  }

  cardVisibilityObserver = new IntersectionObserver(
    (entries) => {
      if (isSyncingCardScroll || imageField.scrollTop < 24) {
        return;
      }

      const centeredEntry = entries
        .filter((entry) => entry.isIntersecting)
        .sort((a, b) => {
          const fieldRect = imageField.getBoundingClientRect();
          const fieldCenter = fieldRect.top + fieldRect.height / 2;
          const aCenter = a.boundingClientRect.top + a.boundingClientRect.height / 2;
          const bCenter = b.boundingClientRect.top + b.boundingClientRect.height / 2;

          return Math.abs(aCenter - fieldCenter) - Math.abs(bCenter - fieldCenter);
        })[0];

      const projectId = centeredEntry?.target?.dataset.project;

      if (projectId && projectId !== activeProjectId) {
        activateProject(projectId, "left");
      }
    },
    {
      root: imageField,
      rootMargin: "-42% 0px -42% 0px",
      threshold: 0,
    }
  );

  cards.forEach((card) => {
    cardVisibilityObserver.observe(card);
  });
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
  initializeRowScrollObserver();
  initializeCardVisibilityObserver();

  bindPortfolioMediaListener();

  activeProjectId = null;
  activateProject(defaultProjectId, "right");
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
