const adminPageShell = document.querySelector("#admin-page-shell");
const adminMenuButton = document.querySelector("#menu-button");
const adminSiteMenu = document.querySelector("#site-menu");
const adminThemeToggle = document.querySelector("#theme-toggle");
const adminHeaderLogoImage = document.querySelector("#header-logo-image");
const adminProjectList = document.querySelector("#admin-project-list");
const adminCurrentProject = document.querySelector("#admin-current-project");
const adminForm = document.querySelector("#admin-form");
const adminStatus = document.querySelector("#admin-status");
const adminNewProjectButton = document.querySelector("#admin-new-project");
const adminExportProjectsButton = document.querySelector("#admin-export-projects");
const adminResetProjectsButton = document.querySelector("#admin-reset-projects");
const adminSaveProjectButton = document.querySelector("#admin-save-project");
const adminPreviewProjectButton = document.querySelector("#admin-preview-project");
const adminRevertProjectButton = document.querySelector("#admin-revert-project");
const adminDeleteProjectButton = document.querySelector("#admin-delete-project");
const adminSaveProjectTopButton = document.querySelector("#admin-save-project-top");
const adminPreviewProjectTopButton = document.querySelector("#admin-preview-project-top");
const adminProjectSearchInput = document.querySelector("#admin-project-search");
const adminEditorTitle = document.querySelector("#admin-editor-title");
const adminGalleryList = document.querySelector("#admin-gallery-list");
const adminGalleryUploadInput = document.querySelector("#admin-gallery-upload");
const adminLeadPreview = document.querySelector("#admin-lead-preview");
const adminLeadPreviewLandscape = document.querySelector("#admin-lead-preview-media-landscape");
const adminLeadPreviewSquare = document.querySelector("#admin-lead-preview-media-square");
const adminAuthForm = document.querySelector("#admin-auth-form");
const adminLoginButton = document.querySelector("#admin-login");
const adminLogoutButton = document.querySelector("#admin-logout");
const adminAuthStatus = document.querySelector("#admin-auth-status");

const THEME_STORAGE_KEY = "parti-theme";
const AUTH_PENDING_STORAGE_KEY = "parti-auth-pending-until";
const CLEAN_ADMIN_URL = `${window.location.origin}${window.location.pathname}`;
const ADMIN_LOGIN_URL = `${window.location.origin}${window.location.pathname.replace("admin.html", "admin-login.html")}`;
const AUTH_CALLBACK_GRACE_MS = 15000;
const projectStore = window.PARTI_PROJECT_STORE;
const supabaseClient = window.PARTI_SUPABASE?.client;
const isSupabaseConfigured = Boolean(window.PARTI_SUPABASE?.isConfigured && supabaseClient);
const baseProjects = projectStore?.getBaseProjects() || window.PARTI_BASE_PROJECTS || {};
const authCallbackGraceUntil = Math.max(
  hasAuthCallbackInUrl() ? Date.now() + AUTH_CALLBACK_GRACE_MS : 0,
  getAuthPendingUntil()
);

let workingProjects = projectStore?.getMergedProjects() || JSON.parse(JSON.stringify(window.PARTI_PROJECTS || {}));
let selectedProjectSlug = "";
let currentGalleryItems = [];
let draggedGalleryIndex = null;
let currentSession = null;
let projectSearchQuery = "";
let slugWasEdited = false;
let navLabelWasEdited = false;
let isPopulatingForm = false;
let hasUnsavedChanges = false;
const buttonFeedbackTimers = new WeakMap();

const adminFields = {
  slug: document.querySelector("#admin-slug"),
  title: document.querySelector("#admin-title"),
  navLabel: document.querySelector("#admin-nav-label"),
  yearLabel: document.querySelector("#admin-year-label"),
  kicker: document.querySelector("#admin-kicker"),
  client: document.querySelector("#admin-client"),
  meta: document.querySelector("#admin-meta"),
  liveUrl: document.querySelector("#admin-live-url"),
  companyUrls: document.querySelector("#admin-company-urls"),
  leadCrop: document.querySelector("#admin-lead-crop"),
  showInCollage: document.querySelector("#admin-show-in-collage"),
  isHidden: document.querySelector("#admin-is-hidden"),
  copy: document.querySelector("#admin-copy"),
  secondary: document.querySelector("#admin-secondary"),
  detailTitle: document.querySelector("#admin-detail-title"),
  detailLead: document.querySelector("#admin-detail-lead"),
  detailBody: document.querySelector("#admin-detail-body"),
  detailSupport: document.querySelector("#admin-detail-support")
};

function toggleAdminMenu(forceOpen) {
  const shouldOpen =
    typeof forceOpen === "boolean" ? forceOpen : !adminSiteMenu?.classList.contains("is-open");

  adminSiteMenu?.classList.toggle("is-open", shouldOpen);
  adminMenuButton?.setAttribute("aria-expanded", String(shouldOpen));
  adminMenuButton?.setAttribute("aria-label", shouldOpen ? "Close menu" : "Open menu");
  document.body.classList.toggle("menu-open", shouldOpen);
}

function setAdminTheme(theme) {
  const nextTheme = theme === "light" ? "light" : "dark";

  document.documentElement.setAttribute("data-theme", nextTheme);
  adminPageShell?.setAttribute("data-theme", nextTheme);

  if (adminThemeToggle) {
    adminThemeToggle.textContent = nextTheme === "dark" ? "Light" : "Dark";
  }

  if (adminHeaderLogoImage) {
    adminHeaderLogoImage.src = "assets/parti-logo-purple.png";
  }

  window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
}

function getPreferredTheme(defaultTheme = "light") {
  const storedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
  return storedTheme === "light" || storedTheme === "dark" ? storedTheme : defaultTheme;
}

function isAuthenticated() {
  return Boolean(currentSession?.user);
}

function syncEditorAccess() {
  const canEdit = isAuthenticated();
  const controlledButtons = [
    adminNewProjectButton,
    adminExportProjectsButton,
    adminResetProjectsButton,
    adminPreviewProjectButton,
    adminSaveProjectTopButton,
    adminPreviewProjectTopButton,
    adminRevertProjectButton,
    adminDeleteProjectButton,
  ];

  controlledButtons.forEach((button) => {
    if (button) {
      button.disabled = !canEdit;
    }
  });

  adminForm?.classList.toggle("is-disabled", !canEdit);
  adminForm?.querySelectorAll("input, textarea, button").forEach((field) => {
    if (
      field === adminPreviewProjectButton ||
      field === adminRevertProjectButton ||
      field === adminDeleteProjectButton
    ) {
      field.disabled = !canEdit;
      return;
    }

    if (field.id === "admin-gallery-upload") {
      field.disabled = !canEdit;
      return;
    }

    field.disabled = !canEdit;
  });

  adminProjectList?.closest(".admin-panel")?.classList.toggle("is-disabled", !canEdit);
}

function renderAuthStatus(message) {
  if (adminAuthStatus) {
    adminAuthStatus.textContent = message;
  }
}

function hasAuthCallbackInUrl() {
  const callbackKeys = ["code", "token_hash", "access_token", "refresh_token", "error", "error_code"];
  const searchParams = new URLSearchParams(window.location.search);
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));

  return callbackKeys.some((key) => searchParams.has(key) || hashParams.has(key));
}

function getAuthPendingUntil() {
  const pendingUntil = Number(window.sessionStorage.getItem(AUTH_PENDING_STORAGE_KEY) || 0);

  return Number.isFinite(pendingUntil) ? pendingUntil : 0;
}

function clearAuthPendingState() {
  window.sessionStorage.removeItem(AUTH_PENDING_STORAGE_KEY);
}

function shouldWaitForAuthCallback() {
  return Date.now() < authCallbackGraceUntil;
}

function redirectToLoginAfterAuthGrace() {
  const delay = Math.max(authCallbackGraceUntil - Date.now(), 0) + 250;

  window.setTimeout(async () => {
    const { data } = await supabaseClient.auth.getSession();

    if (!data.session) {
      clearAuthPendingState();
      window.location.replace(ADMIN_LOGIN_URL);
    }
  }, delay);
}

function updateAuthUi() {
  if (!isSupabaseConfigured) {
    renderAuthStatus("Supabase login is not configured yet. Add your project URL and anon key in supabase-config.js.");
    if (adminLoginButton) {
      adminLoginButton.disabled = true;
    }
    if (adminLogoutButton) {
      adminLogoutButton.disabled = true;
    }
    if (adminSaveProjectButton) {
      adminSaveProjectButton.textContent = "Save Project Changes";
    }
    syncEditorAccess();
    return;
  }

  if (isAuthenticated()) {
    renderAuthStatus(`Signed in as ${currentSession.user.email}.`);
    if (adminLoginButton) {
      adminLoginButton.disabled = false;
    }
    if (adminLogoutButton) {
      adminLogoutButton.disabled = false;
    }
    if (adminSaveProjectButton) {
      adminSaveProjectButton.textContent = "Save to Live Site";
    }
  } else {
    renderAuthStatus("Log in with an approved admin email to edit and publish site content.");
    if (adminLoginButton) {
      adminLoginButton.disabled = false;
    }
    if (adminLogoutButton) {
      adminLogoutButton.disabled = true;
    }
    if (adminSaveProjectButton) {
      adminSaveProjectButton.textContent = "Save Project Changes";
    }
  }

  syncEditorAccess();
}

async function isApprovedAdmin() {
  if (!supabaseClient) {
    return false;
  }

  const { data, error } = await supabaseClient.rpc("is_parti_admin");

  if (error) {
    renderAuthStatus("Admin access check failed. Make sure the Supabase admin setup SQL has been run.");
    return false;
  }

  return data === true;
}

async function enforceAdminAccess(session) {
  const user = session?.user || null;

  if (!user) {
    return false;
  }

  if (await isApprovedAdmin()) {
    return true;
  }

  const email = user.email || "this email";

  renderAuthStatus(`${email} is not on the PARTI admin allowlist.`);

  if (supabaseClient) {
    await supabaseClient.auth.signOut();
  }

  currentSession = null;
  updateAuthUi();
  window.location.replace(`${ADMIN_LOGIN_URL}?reason=not_admin&email=${encodeURIComponent(email)}`);
  return false;
}

async function pushWorkingProjectsToSupabase() {
  if (!isAuthenticated() || !projectStore?.savePublishedProjects) {
    return false;
  }

  await projectStore.savePublishedProjects(workingProjects);
  projectStore.resetProjects?.();
  workingProjects = projectStore.getMergedProjects();
  return true;
}

function getStoredAdminProjects() {
  return projectStore?.getStoredOverrides() || {};
}

function saveStoredAdminProjects(projects) {
  window.localStorage.setItem(projectStore?.storageKey || "parti-admin-projects", JSON.stringify(projects, null, 2));
}

function getLocalOnlyProjects() {
  return Object.keys(getStoredAdminProjects()).length;
}

function normalizeGalleryItems(gallery = []) {
  return (gallery || []).map((item) => ({
    src: item?.src || "",
    alt: item?.alt || item?.src || ""
  }));
}

function getImageLabel(src = "", index = 0) {
  if (!src) {
    return `Image ${index + 1}`;
  }

  if (src.startsWith("data:")) {
    return `Upload ${index + 1}`;
  }

  const segments = src.split("/");
  return segments[segments.length - 1] || `Image ${index + 1}`;
}

function syncLeadImageFromGallery() {
  const firstImage = currentGalleryItems.find((item) => item.src);
  const leadCrop = adminFields.leadCrop?.value || "center center";

  if (!adminLeadPreview || !adminLeadPreviewLandscape || !adminLeadPreviewSquare) {
    return;
  }

  adminLeadPreview.classList.toggle("is-empty", !firstImage);

  if (!firstImage) {
    const emptyMarkup = `<div class="admin-gallery-placeholder">No Lead Image Yet</div>`;
    adminLeadPreviewLandscape.innerHTML = emptyMarkup;
    adminLeadPreviewSquare.innerHTML = emptyMarkup;
    return;
  }

  const previewMarkup = `
    <img src="${firstImage.src}" alt="${firstImage.alt || "Lead image"}" style="object-position: ${leadCrop};">
    <span class="admin-lead-preview-badge">Lead</span>
  `;

  adminLeadPreviewLandscape.innerHTML = previewMarkup;
  adminLeadPreviewSquare.innerHTML = previewMarkup;
}

function readFilesAsGalleryItems(files) {
  const fileList = Array.from(files || []).filter((file) => file.type.startsWith("image/"));

  return Promise.all(
    fileList.map((file) =>
      new Promise((resolve, reject) => {
        const reader = new FileReader();

        reader.onload = () => {
          resolve({
            src: typeof reader.result === "string" ? reader.result : "",
            alt: file.name.replace(/\.[^.]+$/, "")
          });
        };

        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      })
    )
  );
}

async function addGalleryFiles(files) {
  try {
    const fileList = Array.from(files || []).filter((file) => file.type.startsWith("image/"));
    let items = [];

    if (isAuthenticated() && projectStore?.uploadProjectImage) {
      items = await Promise.all(
        fileList.map(async (file) => {
          const src = await projectStore.uploadProjectImage(file, adminFields.slug.value.trim() || "draft");
          return {
            src,
            alt: file.name.replace(/\.[^.]+$/, ""),
          };
        })
      );
    } else {
      items = await readFilesAsGalleryItems(fileList);
    }

    if (!items.length) {
      renderStatus("Only image files can be added to the gallery.");
      return;
    }

    currentGalleryItems.push(...items);
    markDirty();
    syncLeadImageFromGallery();
    renderGalleryEditor();
    renderStatus(`Added ${items.length} image${items.length === 1 ? "" : "s"} to the gallery.`);
  } catch (error) {
    console.warn("Unable to read gallery files.", error);
    renderStatus("One or more images could not be added.");
  }
}

function renderGalleryEditor() {
  if (!adminGalleryList) {
    return;
  }

  const galleryTiles = currentGalleryItems
    .map((item, index) => {
      const previewMarkup = item.src
        ? `<img src="${item.src}" alt="${item.alt || `Gallery image ${index + 1}`}">`
        : `<div class="admin-gallery-placeholder">No Image</div>`;

      return `
        <article class="admin-gallery-tile" data-gallery-index="${index}" draggable="true">
          <div class="admin-gallery-preview">
            ${previewMarkup}
            <button class="admin-gallery-delete" type="button" aria-label="Delete image ${index + 1}">×</button>
            ${index === 0 ? '<span class="admin-gallery-lead-badge">Lead</span>' : ""}
            <div class="admin-gallery-overlay">
              <p class="admin-gallery-label">${getImageLabel(item.src, index)}</p>
              <label class="admin-gallery-alt-label">
                <span>Alt Text</span>
                <input class="admin-gallery-alt" type="text" value="${item.alt}">
              </label>
            </div>
          </div>
        </article>
      `;
    })
    .join("");

  adminGalleryList.innerHTML = `
    <button class="admin-gallery-add-tile" id="admin-gallery-add-tile" type="button">
      <span>Add Photos</span>
      <small>Drop images here or choose from computer</small>
    </button>
    ${galleryTiles}
  `;

  const addTile = document.querySelector("#admin-gallery-add-tile");

  addTile?.addEventListener("click", () => {
    adminGalleryUploadInput?.click();
  });

  addTile?.addEventListener("dragover", (event) => {
    event.preventDefault();
    addTile.classList.add("is-dragging");
  });

  addTile?.addEventListener("dragleave", () => {
    addTile.classList.remove("is-dragging");
  });

  addTile?.addEventListener("drop", (event) => {
    event.preventDefault();
    addTile.classList.remove("is-dragging");
    addGalleryFiles(event.dataTransfer?.files);
  });

  adminGalleryList.querySelectorAll(".admin-gallery-tile").forEach((itemNode) => {
    const index = Number(itemNode.dataset.galleryIndex || "0");
    const altInput = itemNode.querySelector(".admin-gallery-alt");
    const deleteButton = itemNode.querySelector(".admin-gallery-delete");
    const previewImage = itemNode.querySelector("img");

    itemNode.addEventListener("dragstart", (event) => {
      draggedGalleryIndex = index;
      itemNode.classList.add("is-dragging");

      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", String(index));
      }
    });

    itemNode.addEventListener("dragover", (event) => {
      event.preventDefault();

      if (draggedGalleryIndex === null || draggedGalleryIndex === index) {
        return;
      }

      itemNode.classList.add("is-drop-target");

      if (event.dataTransfer) {
        event.dataTransfer.dropEffect = "move";
      }
    });

    itemNode.addEventListener("dragleave", (event) => {
      const nextTarget = event.relatedTarget;

      if (!(nextTarget instanceof Node) || !itemNode.contains(nextTarget)) {
        itemNode.classList.remove("is-drop-target");
      }
    });

    itemNode.addEventListener("drop", (event) => {
      event.preventDefault();
      itemNode.classList.remove("is-drop-target");

      if (draggedGalleryIndex === null || draggedGalleryIndex === index) {
        return;
      }

      const [movedItem] = currentGalleryItems.splice(draggedGalleryIndex, 1);
      currentGalleryItems.splice(index, 0, movedItem);
      draggedGalleryIndex = null;
      markDirty();
      syncLeadImageFromGallery();
      renderGalleryEditor();
      renderStatus("Reordered gallery images.");
    });

    itemNode.addEventListener("dragend", () => {
      draggedGalleryIndex = null;
      adminGalleryList
        .querySelectorAll(".admin-gallery-tile")
        .forEach((tile) => tile.classList.remove("is-dragging", "is-drop-target"));
    });

    altInput?.addEventListener("input", () => {
      currentGalleryItems[index].alt = altInput.value.trim();
      markDirty();
      syncLeadImageFromGallery();

      if (previewImage) {
        previewImage.alt = currentGalleryItems[index].alt || `Gallery image ${index + 1}`;
      }
    });

    deleteButton?.addEventListener("click", () => {
      currentGalleryItems.splice(index, 1);
      markDirty();
      syncLeadImageFromGallery();
      renderGalleryEditor();
    });
  });
}

function createBlankProject() {
  return {
    slug: "",
    title: "",
    navLabel: "",
    yearLabel: "",
    kicker: "completed project",
    client: "",
    meta: "",
    copy: "",
    secondary: "",
    detailTitle: "",
    detailLead: "",
    detailBody: "",
    detailSupport: "",
    image: "",
    imageAlt: "",
    liveUrl: "",
    companyUrls: [],
    leadCrop: "center center",
    gallery: [],
    showInCollage: true,
    isHidden: false,
    pageUrl: ""
  };
}

function renderStatus(message) {
  if (adminStatus) {
    adminStatus.textContent = message;
    adminStatus.dataset.tone = message.toLowerCase().includes("failed") || message.toLowerCase().includes("required")
      ? "error"
      : message.toLowerCase().includes("saved") || message.toLowerCase().includes("logged in")
        ? "success"
        : "neutral";
  }
}

function setButtonFeedback(button, state, nextLabel) {
  if (!button) {
    return;
  }

  const priorTimer = buttonFeedbackTimers.get(button);
  if (priorTimer) {
    window.clearTimeout(priorTimer);
  }

  if (!button.dataset.defaultLabel) {
    button.dataset.defaultLabel = button.textContent.trim();
  }

  button.classList.remove("is-busy", "is-success");

  if (!state) {
    button.textContent = button.dataset.defaultLabel;
    buttonFeedbackTimers.delete(button);
    return;
  }

  button.classList.add(state);
  if (nextLabel) {
    button.textContent = nextLabel;
  }

  if (state === "is-success") {
    const timeout = window.setTimeout(() => {
      button.classList.remove("is-success");
      button.textContent = button.dataset.defaultLabel;
      buttonFeedbackTimers.delete(button);
    }, 1400);

    buttonFeedbackTimers.set(button, timeout);
  }
}

function setSharedButtonFeedback(buttons, state, nextLabel) {
  buttons.forEach((button) => setButtonFeedback(button, state, nextLabel));
}

function setDirtyState(isDirty) {
  hasUnsavedChanges = isDirty;
  adminPageShell?.classList.toggle("has-unsaved-changes", hasUnsavedChanges);
}

function markDirty() {
  if (!isPopulatingForm) {
    setDirtyState(true);
  }
}

function renderProjectList() {
  if (!adminProjectList) {
    return;
  }

  const activeProject = workingProjects[selectedProjectSlug];
  const normalizedQuery = projectSearchQuery.trim().toLowerCase();

  if (adminEditorTitle) {
    adminEditorTitle.textContent =
      activeProject?.title ||
      activeProject?.navLabel ||
      adminFields.title?.value.trim() ||
      "New Project";
  }

  if (adminCurrentProject) {
    adminCurrentProject.innerHTML = activeProject
      ? `
        <button class="admin-project-current-card" type="button" data-project-slug="${activeProject.slug}">
          <small>Currently Editing</small>
          <strong>${activeProject.navLabel || activeProject.title || activeProject.slug}</strong>
          <span>${activeProject.yearLabel || "draft"}</span>
        </button>
      `
      : "";

    adminCurrentProject.querySelector("[data-project-slug]")?.addEventListener("click", () => {
      selectProject(activeProject.slug);
    });
  }

  const listedProjects = Object.values(workingProjects)
    .filter((project) => project.slug !== selectedProjectSlug)
    .filter((project) => {
      if (!normalizedQuery) {
        return true;
      }

      return [
        project.title,
        project.navLabel,
        project.client,
        project.yearLabel,
        project.slug,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(normalizedQuery);
    })
    .sort((a, b) => (b.yearLabel || "").localeCompare(a.yearLabel || "") || a.navLabel.localeCompare(b.navLabel))
  adminProjectList.innerHTML = listedProjects.length
    ? listedProjects.map((project) => {
      const isLocal = !baseProjects[project.slug] ? "admin-project-item-local" : "";
      const hiddenLabel = project.isHidden ? '<small class="admin-project-flag">hidden</small>' : "";
      return `
        <button class="admin-project-item ${isLocal}" type="button" data-project-slug="${project.slug}" aria-current="false">
          <span>${project.navLabel || project.title || project.slug}${hiddenLabel}</span>
          <span>${project.yearLabel || "draft"}</span>
        </button>
      `;
    }).join("")
    : '<p class="admin-empty-state">No projects match that search.</p>';

  adminProjectList.querySelectorAll("[data-project-slug]").forEach((button) => {
    button.addEventListener("click", () => {
      selectProject(button.dataset.projectSlug);
    });
  });

  adminProjectList.scrollTo?.({ top: 0, behavior: "smooth" });
}

function populateForm(project) {
  const nextProject = project || createBlankProject();

  isPopulatingForm = true;
  adminFields.slug.value = nextProject.slug || "";
  adminFields.title.value = nextProject.title || "";
  adminFields.navLabel.value = nextProject.navLabel || "";
  adminFields.yearLabel.value = nextProject.yearLabel || "";
  if (adminFields.kicker) {
    const nextKicker = nextProject.kicker || "completed project";
    const hasOption = Array.from(adminFields.kicker.options).some((option) => option.value === nextKicker);

    if (!hasOption) {
      const customOption = document.createElement("option");
      customOption.value = nextKicker;
      customOption.textContent = nextKicker;
      adminFields.kicker.appendChild(customOption);
    }

    adminFields.kicker.value = nextKicker;
  }
  adminFields.client.value = nextProject.client || "";
  adminFields.meta.value = nextProject.meta || "";
  adminFields.liveUrl.value = nextProject.liveUrl || "";
  const companyUrls = Array.isArray(nextProject.companyUrls)
    ? nextProject.companyUrls
    : nextProject.companyUrl
      ? [nextProject.companyUrl]
      : [];
  adminFields.companyUrls.value = companyUrls.join("\n");
  adminFields.leadCrop.value = nextProject.leadCrop || "center center";
  adminFields.showInCollage.checked = nextProject.showInCollage !== false;
  adminFields.isHidden.checked = nextProject.isHidden === true;
  adminFields.copy.value = nextProject.copy || "";
  adminFields.secondary.value = nextProject.secondary || "";
  adminFields.detailTitle.value = nextProject.detailTitle || "";
  adminFields.detailLead.value = nextProject.detailLead || "";
  adminFields.detailBody.value = nextProject.detailBody || "";
  adminFields.detailSupport.value = nextProject.detailSupport || "";
  currentGalleryItems = normalizeGalleryItems(nextProject.gallery || []);
  slugWasEdited = Boolean(nextProject.slug);
  navLabelWasEdited = Boolean(nextProject.navLabel);
  syncLeadImageFromGallery();
  renderGalleryEditor();
  isPopulatingForm = false;
  setDirtyState(false);
}

function slugify(value = "") {
  return value
    .toLowerCase()
    .trim()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-+/g, "-");
}

function createManifestLabel(value = "") {
  return value
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}

function selectProject(slug) {
  selectedProjectSlug = slug;
  populateForm(workingProjects[slug]);
  renderProjectList();
  renderStatus(`Editing ${slug}. Logged-in changes save into the live content store.`);
}

function parseCompanyUrls(rawValue = "") {
  return Array.from(
    new Set(
      rawValue
        .split(/\r?\n/)
        .map((value) => value.trim())
        .filter(Boolean)
    )
  );
}

function collectFormProject() {
  const slug = adminFields.slug.value.trim();
  const gallery = currentGalleryItems
    .map((item) => ({
      src: (item.src || "").trim(),
      alt: (item.alt || item.src || "").trim()
    }))
    .filter((item) => item.src);
  const leadImage = gallery[0] || null;

  const companyUrls = parseCompanyUrls(adminFields.companyUrls.value);

  return {
    slug,
    title: adminFields.title.value.trim(),
    navLabel: adminFields.navLabel.value.trim(),
    yearLabel: adminFields.yearLabel.value.trim(),
    kicker: adminFields.kicker.value.trim(),
    client: adminFields.client.value.trim(),
    meta: adminFields.meta.value.trim(),
    image: leadImage?.src || "",
    imageAlt: leadImage?.alt || "",
    liveUrl: adminFields.liveUrl.value.trim(),
    companyUrl: companyUrls[0] || "",
    companyUrls,
    leadCrop: adminFields.leadCrop.value,
    showInCollage: adminFields.showInCollage.checked,
    isHidden: adminFields.isHidden.checked,
    copy: adminFields.copy.value.trim(),
    secondary: adminFields.secondary.value.trim(),
    detailTitle: adminFields.detailTitle.value.trim(),
    detailLead: adminFields.detailLead.value.trim(),
    detailBody: adminFields.detailBody.value.trim(),
    detailSupport: adminFields.detailSupport.value.trim(),
    gallery,
    pageUrl: slug ? `project.html?slug=${slug}` : ""
  };
}

async function saveProject(project) {
  const normalizedProject = projectStore?.saveProject(project) || project;
  workingProjects[normalizedProject.slug] = normalizedProject;

  try {
    if (await pushWorkingProjectsToSupabase()) {
      renderProjectList();
    }
  } catch (error) {
    console.warn("Unable to save project to Supabase.", error);
    renderStatus(`Saved locally, but the shared content update failed: ${error.message}`);
  }

  return normalizedProject;
}

async function deleteProject(slug) {
  if (!slug) {
    renderStatus("Select a project before deleting it.");
    return;
  }

  projectStore?.removeProject?.(slug);

  try {
    await pushWorkingProjectsToSupabase();
  } catch (error) {
    console.warn("Unable to delete project from Supabase.", error);
    renderStatus(`Deleted locally, but the shared content update failed: ${error.message}`);
  }

  workingProjects = projectStore?.getMergedProjects() || {};

  const remainingSlugs = Object.keys(workingProjects);
  const nextSlug = remainingSlugs.find((projectSlug) => projectSlug !== slug) || remainingSlugs[0] || "";

  selectedProjectSlug = nextSlug;
  populateForm(nextSlug ? workingProjects[nextSlug] : createBlankProject());
  renderProjectList();
  renderStatus(`Deleted ${slug} from the project library.`);
}

function revertProject(slug) {
  if (projectStore?.removeProject) {
    projectStore.removeProject(slug);
  } else {
    const storedProjects = getStoredAdminProjects();
    delete storedProjects[slug];
    saveStoredAdminProjects(storedProjects);
  }

  if (baseProjects[slug]) {
    workingProjects[slug] = JSON.parse(JSON.stringify(baseProjects[slug]));
    selectProject(slug);
    renderStatus(`Reverted ${slug} back to the published project data.`);
    return;
  }

  delete workingProjects[slug];
  const nextSlug = Object.keys(workingProjects)[0] || "";
  selectedProjectSlug = nextSlug;
  populateForm(nextSlug ? workingProjects[nextSlug] : createBlankProject());
  renderProjectList();
  renderStatus(`Removed local-only project ${slug}.`);
}

function exportProjects() {
  const payload = projectStore?.exportProjectsJson() || JSON.stringify(getStoredAdminProjects(), null, 2);
  const blob = new Blob([payload], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "parti-admin-projects.json";
  link.click();
  URL.revokeObjectURL(url);
  renderStatus("Exported the full site project library as JSON.");
}

adminMenuButton?.addEventListener("click", () => {
  toggleAdminMenu();
});

adminSiteMenu?.querySelectorAll("a").forEach((link) => {
  link.addEventListener("click", () => {
    toggleAdminMenu(false);
  });
});

adminThemeToggle?.addEventListener("click", () => {
  const nextTheme = adminPageShell?.getAttribute("data-theme") === "dark" ? "light" : "dark";
  setAdminTheme(nextTheme);
});

adminProjectSearchInput?.addEventListener("input", () => {
  projectSearchQuery = adminProjectSearchInput.value;
  renderProjectList();
});

adminForm?.addEventListener("input", markDirty);
adminForm?.addEventListener("change", markDirty);

adminFields.title?.addEventListener("input", () => {
  const title = adminFields.title.value;

  if (!slugWasEdited) {
    adminFields.slug.value = slugify(title);
  }

  if (!navLabelWasEdited) {
    adminFields.navLabel.value = createManifestLabel(title);
  }

  if (adminEditorTitle) {
    adminEditorTitle.textContent = title.trim() || "New Project";
  }
});

adminFields.slug?.addEventListener("input", () => {
  slugWasEdited = true;
  const nextSlug = slugify(adminFields.slug.value);

  if (adminFields.slug.value !== nextSlug) {
    adminFields.slug.value = nextSlug;
  }
});

adminFields.navLabel?.addEventListener("input", () => {
  navLabelWasEdited = true;
});

adminNewProjectButton?.addEventListener("click", () => {
  selectedProjectSlug = "";
  populateForm(createBlankProject());
  renderProjectList();
  renderStatus("Started a new draft project. Add a unique slug before saving.");
  setButtonFeedback(adminNewProjectButton, "is-success", "Started");
});

adminExportProjectsButton?.addEventListener("click", () => {
  exportProjects();
  setButtonFeedback(adminExportProjectsButton, "is-success", "Exported");
});

adminGalleryUploadInput?.addEventListener("change", async () => {
  await addGalleryFiles(adminGalleryUploadInput.files);
  adminGalleryUploadInput.value = "";
});

adminFields.leadCrop?.addEventListener("change", () => {
  syncLeadImageFromGallery();
  renderStatus("Updated the lead image crop for the homepage collage.");
});

adminResetProjectsButton?.addEventListener("click", () => {
  if (projectStore?.resetProjects) {
    projectStore.resetProjects();
  } else {
    window.localStorage.removeItem(projectStore?.storageKey || "parti-admin-projects");
  }
  workingProjects = projectStore?.getMergedProjects() || JSON.parse(JSON.stringify(baseProjects));
  const firstSlug = Object.keys(workingProjects)[0] || "";
  selectedProjectSlug = firstSlug;
  populateForm(firstSlug ? workingProjects[firstSlug] : createBlankProject());
  renderProjectList();
  renderStatus("Cleared local draft edits and restored the published project library.");
  setButtonFeedback(adminResetProjectsButton, "is-success", "Reset");
});

adminPreviewProjectButton?.addEventListener("click", async () => {
  setSharedButtonFeedback([adminPreviewProjectButton, adminPreviewProjectTopButton], "is-busy", "Opening...");
  const project = collectFormProject();

  if (!project.slug) {
    renderStatus("Add a slug before previewing the project page.");
    setSharedButtonFeedback([adminPreviewProjectButton, adminPreviewProjectTopButton]);
    return;
  }

  await saveProject(project);
  window.open(`project.html?slug=${project.slug}`, "_blank", "noopener");
  selectProject(project.slug);
  renderStatus(`Opened preview for ${project.slug}.`);
  setSharedButtonFeedback([adminPreviewProjectButton, adminPreviewProjectTopButton], "is-success", "Opened");
});

adminSaveProjectTopButton?.addEventListener("click", () => {
  adminSaveProjectButton?.click();
});

adminPreviewProjectTopButton?.addEventListener("click", () => {
  adminPreviewProjectButton?.click();
});

adminRevertProjectButton?.addEventListener("click", () => {
  const slug = adminFields.slug.value.trim();

  if (!slug) {
    renderStatus("No project selected to revert.");
    return;
  }

  revertProject(slug);
});

adminDeleteProjectButton?.addEventListener("click", async () => {
  setButtonFeedback(adminDeleteProjectButton, "is-busy", "Deleting...");
  const slug = adminFields.slug.value.trim();

  if (!slug) {
    renderStatus("No project selected to delete.");
    setButtonFeedback(adminDeleteProjectButton);
    return;
  }

  await deleteProject(slug);
  setButtonFeedback(adminDeleteProjectButton, "is-success", "Deleted");
});

adminForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  setSharedButtonFeedback([adminSaveProjectButton, adminSaveProjectTopButton], "is-busy", "Saving...");
  const project = collectFormProject();

  if (!project.slug || !project.title || !project.navLabel) {
    renderStatus("Slug, title, and homepage label are required before saving.");
    setSharedButtonFeedback([adminSaveProjectButton, adminSaveProjectTopButton]);
    return;
  }

  const savedProject = await saveProject(project);
  selectedProjectSlug = savedProject.slug;
  renderProjectList();
  renderStatus(
    isAuthenticated()
      ? `Saved ${savedProject.slug} into the live content store.`
      : `Saved ${savedProject.slug} into the local project store. Log in to publish changes for everyone.`
  );
  setDirtyState(false);
  setSharedButtonFeedback([adminSaveProjectButton, adminSaveProjectTopButton], "is-success", "Saved");
});

adminLoginButton?.addEventListener("click", async () => {
  if (!isSupabaseConfigured || !supabaseClient) {
    renderAuthStatus("Supabase login is not configured yet.");
    return;
  }

  if (adminLoginButton) {
    adminLoginButton.disabled = true;
    adminLoginButton.textContent = "Redirecting...";
  }

  const { error } = await supabaseClient.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: CLEAN_ADMIN_URL,
    },
  });

  if (adminLoginButton) {
    adminLoginButton.disabled = false;
    adminLoginButton.textContent = "Continue with Google";
  }

  if (error) {
    renderAuthStatus(error.message);
    return;
  }
});

adminLogoutButton?.addEventListener("click", async () => {
  if (supabaseClient) {
    await supabaseClient.auth.signOut();
  }

  currentSession = null;
  updateAuthUi();
  renderStatus("Logged out. The editor is now read-only until you sign back in.");
  setButtonFeedback(adminLogoutButton, "is-success", "Logged Out");
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && adminSiteMenu?.classList.contains("is-open")) {
    toggleAdminMenu(false);
    adminMenuButton?.focus();
  }
});

window.addEventListener("beforeunload", (event) => {
  if (!hasUnsavedChanges) {
    return;
  }

  event.preventDefault();
  event.returnValue = "";
});

function cleanAdminUrl() {
  if (window.location.search || window.location.hash) {
    window.history.replaceState({}, document.title, CLEAN_ADMIN_URL);
  }
}

function initializeAdminPage() {
  workingProjects = projectStore?.getMergedProjects() || JSON.parse(JSON.stringify(window.PARTI_PROJECTS || {}));

  const initialSlug = Object.keys(workingProjects)[0] || "";
  selectedProjectSlug = initialSlug;
  populateForm(initialSlug ? workingProjects[initialSlug] : createBlankProject());
  renderProjectList();
  renderStatus(
    getLocalOnlyProjects()
      ? `Loaded ${getLocalOnlyProjects()} local project override${getLocalOnlyProjects() === 1 ? "" : "s"} from the shared admin store.`
      : isAuthenticated()
        ? "Logged in. Project edits save into the live content system."
        : "No local overrides yet. Sign in to save edits into the shared content system."
  );

  if (supabaseClient) {
    supabaseClient.auth.getSession().then(({ data }) => {
      currentSession = data.session || null;
      enforceAdminAccess(currentSession).then((isAllowed) => {
        if (isAllowed) {
          clearAuthPendingState();
          cleanAdminUrl();
          updateAuthUi();
          return;
        }

        if (!currentSession && shouldWaitForAuthCallback()) {
          renderAuthStatus("Finishing Google sign-in...");
          redirectToLoginAfterAuthGrace();
          return;
        }

        if (!currentSession) {
          window.location.replace(ADMIN_LOGIN_URL);
        }

        updateAuthUi();
      });
    });

    supabaseClient.auth.onAuthStateChange(async (_event, session) => {
      currentSession = session || null;
      const isAllowed = await enforceAdminAccess(currentSession);

      if (isAllowed) {
        clearAuthPendingState();
        cleanAdminUrl();
        renderStatus("Logged in. Admin edits will now save into the live content store.");
        updateAuthUi();
        return;
      }

      if (!currentSession && shouldWaitForAuthCallback()) {
        renderAuthStatus("Finishing Google sign-in...");
        redirectToLoginAfterAuthGrace();
        updateAuthUi();
        return;
      }

      if (!currentSession) {
        window.location.replace(ADMIN_LOGIN_URL);
      }

      updateAuthUi();
    });
  } else {
    updateAuthUi();
  }

  setAdminTheme(getPreferredTheme(adminPageShell?.getAttribute("data-theme") || "light"));
}

if (projectStore?.ready?.then) {
  projectStore.ready.finally(initializeAdminPage);
} else {
  initializeAdminPage();
}
