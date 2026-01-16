const form = document.getElementById("crawl-form");
const structuredToggle = document.getElementById("structuredToggle");
const structuredPanel = document.getElementById("structuredPanel");
const jsonFormatCheckbox = document.querySelector("input[name='formats'][value='json']");
const statusText = document.getElementById("statusText");
const completedCount = document.getElementById("completedCount");
const totalCount = document.getElementById("totalCount");
const resultsList = document.getElementById("resultsList");
const resultContent = document.getElementById("resultContent");
const tabBar = document.getElementById("tabBar");
const downloadBtn = document.getElementById("downloadBtn");
const configBase = document.getElementById("configBase");
const configVersion = document.getElementById("configVersion");
const resetBtn = document.getElementById("resetBtn");

const state = {
  mode: "crawl",
  jobId: null,
  items: [],
  bundle: null,
  activeIndex: 0,
  activeTab: "markdown",
  pollTimer: null,
};

function setStatus(text) {
  statusText.textContent = text;
}

function setMetrics(completed, total) {
  completedCount.textContent = completed ?? 0;
  totalCount.textContent = total ?? 0;
}

function setDownloadEnabled(enabled) {
  downloadBtn.disabled = !enabled;
}

function parseCommaList(value) {
  if (!value) return undefined;
  const list = value
    .split(",")
    .map(entry => entry.trim())
    .filter(Boolean);
  return list.length ? list : undefined;
}

function getSelectedFormats() {
  return Array.from(document.querySelectorAll("input[name='formats']:checked")).map(
    input => input.value,
  );
}

function updateModeUI() {
  const mode = document.querySelector("input[name='mode']:checked").value;
  state.mode = mode;
  document.querySelectorAll("[data-mode]").forEach(element => {
    element.style.display = element.dataset.mode === mode ? "" : "none";
  });
}

function updateStructuredUI() {
  structuredPanel.classList.toggle("active", structuredToggle.checked);
  if (structuredToggle.checked && jsonFormatCheckbox) {
    jsonFormatCheckbox.checked = true;
  }
}

function setActiveTab(tab) {
  state.activeTab = tab;
  tabBar.querySelectorAll(".tab").forEach(button => {
    button.classList.toggle("active", button.dataset.tab === tab);
  });
  renderContent();
}

function renderList(items) {
  resultsList.innerHTML = "";
  if (!items.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "No documents yet. Run a job to see results.";
    resultsList.appendChild(empty);
    return;
  }

  items.forEach((item, index) => {
    const entry = document.createElement("div");
    entry.className = "result-item";
    if (index === state.activeIndex) {
      entry.classList.add("active");
    }

    const title = document.createElement("div");
    title.className = "result-title";
    title.textContent = item.title || "Untitled page";

    const url = document.createElement("div");
    url.className = "result-url";
    url.textContent = item.url || "";

    entry.appendChild(title);
    entry.appendChild(url);
    entry.addEventListener("click", () => {
      state.activeIndex = index;
      renderList(state.items);
      renderContent();
    });

    resultsList.appendChild(entry);
  });
}

function formatTabContent(item, tab) {
  if (!item) return "";
  if (tab === "markdown") return item.markdown || "No markdown content.";
  if (tab === "html") return item.html || "No HTML content.";
  if (tab === "links") {
    return (item.links || []).join("\n") || "No links found.";
  }
  if (tab === "json") {
    return item.json ? JSON.stringify(item.json, null, 2) : "No JSON extracted.";
  }
  if (tab === "metadata") {
    return item.metadata ? JSON.stringify(item.metadata, null, 2) : "No metadata available.";
  }
  return "";
}

function renderContent() {
  if (!state.items.length) {
    resultContent.textContent = "Run a crawl or scrape to preview content.";
    return;
  }
  const item = state.items[state.activeIndex];
  resultContent.textContent = formatTabContent(item, state.activeTab);
}

async function apiRequest(path, options) {
  const response = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const data = await response.json();
  return { ok: response.ok, data };
}

async function startScrape(payload) {
  setStatus("Scraping");
  setMetrics(0, 0);
  const { data } = await apiRequest("/api/scrape", {
    method: "POST",
    body: JSON.stringify(payload),
  });

  if (!data.success) {
    setStatus(`Error: ${data.error || "Scrape failed"}`);
    return;
  }

  state.bundle = data.bundle || null;
  state.items = data.bundle?.items || [];
  state.activeIndex = 0;
  renderList(state.items);
  renderContent();
  setStatus("Completed");
  setMetrics(state.items.length, state.items.length);
  setDownloadEnabled(!!state.bundle);
}

async function pollCrawl(jobId) {
  const { data } = await apiRequest(`/api/crawl/${jobId}`, { method: "GET" });

  if (!data.success) {
    setStatus(`Error: ${data.error || "Crawl failed"}`);
    return;
  }

  const status = data.status || "scraping";
  setStatus(status);
  setMetrics(data.completed, data.total);

  if (data.bundle) {
    state.bundle = data.bundle;
    state.items = data.bundle.items || [];
    if (state.activeIndex >= state.items.length) {
      state.activeIndex = 0;
    }
    renderList(state.items);
    renderContent();
  }

  if (["completed", "failed", "cancelled"].includes(status)) {
    setDownloadEnabled(!!state.bundle);
    state.pollTimer = null;
    return;
  }

  state.pollTimer = setTimeout(() => pollCrawl(jobId), 3000);
}

async function startCrawl(payload) {
  setStatus("Submitting");
  setMetrics(0, 0);
  const { data } = await apiRequest("/api/crawl", {
    method: "POST",
    body: JSON.stringify(payload),
  });

  if (!data.success) {
    setStatus(`Error: ${data.error || "Crawl failed"}`);
    return;
  }

  state.jobId = data.jobId;
  setStatus("Queued");
  if (state.pollTimer) {
    clearTimeout(state.pollTimer);
  }
  pollCrawl(state.jobId);
}

function buildPayload() {
  const url = form.url.value.trim();
  const formats = getSelectedFormats();
  const structuredEnabled = structuredToggle.checked;
  const prompt = document.getElementById("prompt").value.trim();
  const schema = document.getElementById("schema").value.trim();

  const extract = structuredEnabled
    ? {
        prompt: prompt || undefined,
        schema: schema || undefined,
      }
    : undefined;

  const payload = {
    url,
    formats,
    extract,
  };

  if (state.mode === "crawl") {
    payload.maxDepth = Number.parseInt(form.maxDepth.value, 10) || undefined;
    payload.limit = Number.parseInt(form.limit.value, 10) || undefined;
    payload.includePaths = parseCommaList(form.includePaths.value);
    payload.excludePaths = parseCommaList(form.excludePaths.value);
    payload.crawlEntireDomain = document.getElementById("crawlEntireDomain").checked;
    payload.allowSubdomains = document.getElementById("allowSubdomains").checked;
    payload.allowExternalLinks = document.getElementById("allowExternalLinks").checked;
    payload.ignoreRobotsTxt = document.getElementById("ignoreRobotsTxt").checked;
    payload.ignoreSitemap = false;
  }

  if (structuredEnabled && !prompt && !schema) {
    throw new Error("Provide a prompt or schema for structured extraction.");
  }

  return payload;
}

function resetUI() {
  if (state.pollTimer) {
    clearTimeout(state.pollTimer);
    state.pollTimer = null;
  }
  setStatus("Idle");
  setMetrics(0, 0);
  state.items = [];
  state.bundle = null;
  state.activeIndex = 0;
  renderList(state.items);
  renderContent();
  setDownloadEnabled(false);
}

form.addEventListener("submit", async event => {
  event.preventDefault();

  try {
    const payload = buildPayload();
    resetUI();
    if (state.mode === "crawl") {
      await startCrawl(payload);
    } else {
      await startScrape(payload);
    }
  } catch (error) {
    setStatus(`Error: ${error.message}`);
  }
});

resetBtn.addEventListener("click", () => {
  form.reset();
  structuredToggle.checked = false;
  updateStructuredUI();
  updateModeUI();
  resetUI();
});

structuredToggle.addEventListener("change", updateStructuredUI);

document.querySelectorAll("input[name='mode']").forEach(input => {
  input.addEventListener("change", updateModeUI);
});

tabBar.addEventListener("click", event => {
  const button = event.target.closest(".tab");
  if (button) {
    setActiveTab(button.dataset.tab);
  }
});

downloadBtn.addEventListener("click", () => {
  if (!state.bundle) return;
  const blob = new Blob([JSON.stringify(state.bundle, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `mycrawl-bundle-${state.bundle.jobId || "job"}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
});

async function loadConfig() {
  try {
    const response = await fetch("/api/config");
    if (!response.ok) return;
    const data = await response.json();
    configBase.textContent = data.mycrawlBase || "local";
    configVersion.textContent = data.mycrawlVersion || "v1";
  } catch (error) {
    configBase.textContent = "local";
  }
}

updateModeUI();
updateStructuredUI();
loadConfig();
