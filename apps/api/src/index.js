import cors from "cors";
import dotenv from "dotenv";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";

dotenv.config();

const app = express();
const port = parseInt(process.env.PORT || "4000", 10);
const mycrawlBase = (process.env.MYCRAWL_BASE_URL || "http://localhost:3002").replace(/\/$/, "");
const mycrawlVersion = process.env.MYCRAWL_API_VERSION || "v1";
const requestTimeoutMs = parseInt(process.env.REQUEST_TIMEOUT_MS || "120000", 10);
const mycrawlApiKey = process.env.MYCRAWL_API_KEY || "";

const allowedFormats = new Set([
  "markdown",
  "html",
  "rawHtml",
  "links",
  "screenshot",
  "screenshot@fullPage",
  "json",
]);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const webRoot = path.resolve(__dirname, "../../web");

app.use(cors());
app.use(express.json({ limit: "2mb" }));

function mycrawlUrl(pathname) {
  const normalized = pathname.replace(/^\//, "");
  return `${mycrawlBase}/${mycrawlVersion}/${normalized}`;
}

function sanitizeFormats(input) {
  if (!Array.isArray(input)) {
    return ["markdown"];
  }

  const filtered = input
    .map(item => (typeof item === "string" ? item.trim() : ""))
    .filter(item => item && allowedFormats.has(item));

  if (filtered.length === 0) {
    return ["markdown"];
  }

  return Array.from(new Set(filtered));
}

function parseJsonSchema(input) {
  if (!input) return undefined;
  if (typeof input === "object") return input;
  if (typeof input !== "string") return undefined;
  const trimmed = input.trim();
  if (!trimmed) return undefined;
  try {
    return JSON.parse(trimmed);
  } catch (error) {
    return { __invalid: true, error: "Schema must be valid JSON" };
  }
}

function buildExtractOptions(input) {
  if (!input || typeof input !== "object") return undefined;

  const prompt = typeof input.prompt === "string" ? input.prompt.trim() : "";
  const schema = parseJsonSchema(input.schema);

  if (schema && schema.__invalid) {
    return { __invalid: true, error: schema.error };
  }

  if (!prompt && !schema) return undefined;

  const options = { mode: "llm" };
  if (prompt) options.prompt = prompt;
  if (schema) options.schema = schema;
  return options;
}

function toPositiveInt(value) {
  const num = Number.parseInt(value, 10);
  return Number.isFinite(num) && num > 0 ? num : undefined;
}

function toBoolean(value) {
  if (value === true || value === false) return value;
  if (typeof value === "string") {
    return value.toLowerCase() === "true";
  }
  return undefined;
}

function normalizeDocuments(documents, jobId) {
  const list = Array.isArray(documents) ? documents : [];
  return list.map((doc, index) => {
    const metadata = doc?.metadata || {};
    return {
      id: `${jobId}-${index + 1}`,
      url: metadata.sourceURL || metadata.url || doc?.url || "",
      title: metadata.title || doc?.title || "",
      description: metadata.description || doc?.description || "",
      markdown: doc?.markdown || "",
      html: doc?.html || "",
      links: doc?.links || [],
      json: doc?.json || doc?.extract || null,
      metadata,
    };
  });
}

async function mycrawlRequest(pathname, options = {}) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), requestTimeoutMs);

  const headers = {
    "Content-Type": "application/json",
  };
  if (mycrawlApiKey) {
    headers.Authorization = `Bearer ${mycrawlApiKey}`;
  }

  try {
    const response = await fetch(mycrawlUrl(pathname), {
      method: options.method || "GET",
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });

    const contentType = response.headers.get("content-type") || "";
    const data = contentType.includes("application/json")
      ? await response.json()
      : await response.text();

    return {
      ok: response.ok,
      status: response.status,
      data,
    };
  } catch (error) {
    return {
      ok: false,
      status: 502,
      data: {
        error: "Failed to reach MyCrawl upstream",
        details: error?.message || String(error),
      },
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    service: "mycrawl-local-studio",
    mycrawlBase,
    mycrawlVersion,
    timestamp: new Date().toISOString(),
  });
});

app.get("/api/config", (req, res) => {
  res.json({
    mycrawlBase,
    mycrawlVersion,
    requestTimeoutMs,
  });
});

app.post("/api/scrape", async (req, res) => {
  const { url, formats, onlyMainContent, extract } = req.body || {};

  if (!url || typeof url !== "string") {
    return res.status(400).json({
      success: false,
      error: "url is required",
    });
  }

  const normalizedFormats = sanitizeFormats(formats);
  const extractOptions = buildExtractOptions(extract);

  if (extractOptions && extractOptions.__invalid) {
    return res.status(400).json({
      success: false,
      error: extractOptions.error,
    });
  }

  const payload = {
    url,
    formats: normalizedFormats,
    onlyMainContent:
      typeof onlyMainContent === "boolean" ? onlyMainContent : true,
  };

  if (extractOptions) {
    payload.jsonOptions = extractOptions;
    if (!payload.formats.includes("json")) {
      payload.formats.push("json");
    }
  }

  const result = await mycrawlRequest("scrape", {
    method: "POST",
    body: payload,
  });

  if (!result.ok) {
    return res.status(result.status).json({
      success: false,
      error: "MyCrawl scrape failed",
      details: result.data,
    });
  }

  if (!result.data || result.data.success === false) {
    return res.status(200).json(result.data);
  }

  const document = result.data.data;
  const bundle = {
    source: "mycrawl",
    jobId: result.data.scrape_id || "scrape",
    generatedAt: new Date().toISOString(),
    items: normalizeDocuments([document], result.data.scrape_id || "scrape"),
  };

  res.json({
    ...result.data,
    bundle,
  });
});

app.post("/api/crawl", async (req, res) => {
  const {
    url,
    maxDepth,
    limit,
    formats,
    includePaths,
    excludePaths,
    crawlEntireDomain,
    allowSubdomains,
    allowExternalLinks,
    ignoreRobotsTxt,
    ignoreSitemap,
    onlyMainContent,
    extract,
  } = req.body || {};

  if (!url || typeof url !== "string") {
    return res.status(400).json({
      success: false,
      error: "url is required",
    });
  }

  const normalizedFormats = sanitizeFormats(formats);
  const extractOptions = buildExtractOptions(extract);

  if (extractOptions && extractOptions.__invalid) {
    return res.status(400).json({
      success: false,
      error: extractOptions.error,
    });
  }

  const scrapeOptions = {
    formats: normalizedFormats,
    onlyMainContent:
      typeof onlyMainContent === "boolean" ? onlyMainContent : true,
  };

  if (extractOptions) {
    scrapeOptions.jsonOptions = extractOptions;
    if (!scrapeOptions.formats.includes("json")) {
      scrapeOptions.formats.push("json");
    }
  }

  const payload = {
    url,
    maxDepth: toPositiveInt(maxDepth),
    limit: toPositiveInt(limit),
    includePaths: Array.isArray(includePaths) ? includePaths : undefined,
    excludePaths: Array.isArray(excludePaths) ? excludePaths : undefined,
    crawlEntireDomain: toBoolean(crawlEntireDomain),
    allowSubdomains: toBoolean(allowSubdomains),
    allowExternalLinks: toBoolean(allowExternalLinks),
    ignoreRobotsTxt: toBoolean(ignoreRobotsTxt),
    ignoreSitemap: toBoolean(ignoreSitemap),
    scrapeOptions,
  };

  const result = await mycrawlRequest("crawl", {
    method: "POST",
    body: payload,
  });

  if (!result.ok) {
    return res.status(result.status).json({
      success: false,
      error: "MyCrawl crawl failed",
      details: result.data,
    });
  }

  if (!result.data || result.data.success === false) {
    return res.status(200).json(result.data);
  }

  res.json({
    success: true,
    jobId: result.data.id,
    statusUrl: `/api/crawl/${result.data.id}`,
    mycrawl: result.data,
  });
});

app.get("/api/crawl/:id", async (req, res) => {
  const jobId = req.params.id;

  const params = new URLSearchParams();
  if (req.query.limit) params.set("limit", String(req.query.limit));
  if (req.query.skip) params.set("skip", String(req.query.skip));

  const path = `crawl/${encodeURIComponent(jobId)}${
    params.toString() ? `?${params.toString()}` : ""
  }`;

  const result = await mycrawlRequest(path, { method: "GET" });

  if (!result.ok) {
    return res.status(result.status).json({
      success: false,
      error: "MyCrawl crawl status failed",
      details: result.data,
    });
  }

  if (!result.data || result.data.success === false) {
    return res.status(200).json(result.data);
  }

  const bundle = {
    source: "mycrawl",
    jobId,
    generatedAt: new Date().toISOString(),
    status: result.data.status,
    completed: result.data.completed,
    total: result.data.total,
    items: normalizeDocuments(result.data.data || [], jobId),
  };

  res.json({
    ...result.data,
    bundle,
  });
});

app.use(express.static(webRoot));

app.get("*", (req, res) => {
  res.sendFile(path.join(webRoot, "index.html"));
});

app.listen(port, () => {
  // eslint-disable-next-line no-console
  console.log(`MyCrawl Local Studio running on port ${port}`);
});
