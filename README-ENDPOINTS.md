# Local Studio API and LLM Setup

This file documents the endpoints exposed by the Local Studio wrapper (`apps/api`)
and how to enable LLM-based extraction.

## Base URLs

- Studio API: http://localhost:4000
- Upstream MyCrawl API: http://localhost:3002/v1 (advanced; not fully listed here)

## Studio API endpoints

### GET /api/health

Health check and upstream info.

### GET /api/config

Returns the current upstream config in use.

### POST /api/scrape

Scrape a single page and return a normalized `bundle`.

Body fields:
- `url` (string, required)
- `formats` (array of strings): `markdown`, `html`, `rawHtml`, `links`,
  `screenshot`, `screenshot@fullPage`, `json`
- `onlyMainContent` (boolean, default true)
- `extract` (object, optional): `{ prompt?: string, schema?: object|string }`

### POST /api/crawl

Start a crawl job.

Body fields:
- `url` (string, required)
- `maxDepth` (number)
- `limit` (number)
- `formats` (array of strings)
- `includePaths` (array of strings)
- `excludePaths` (array of strings)
- `crawlEntireDomain` (boolean)
- `allowSubdomains` (boolean)
- `allowExternalLinks` (boolean)
- `ignoreRobotsTxt` (boolean)
- `ignoreSitemap` (boolean)
- `onlyMainContent` (boolean, default true)
- `extract` (object, optional): `{ prompt?: string, schema?: object|string }`

Response includes `{ success, jobId, statusUrl }`.

### GET /api/crawl/:id

Poll crawl status and receive a normalized `bundle`.

Query params:
- `limit` (number)
- `skip` (number)

## LLM extraction setup

LLM extraction runs in the upstream MyCrawl service when you pass `extract` to
`/api/scrape` or `/api/crawl`. Set these env vars for the `api` service (Docker
Compose) or in `services/mycrawl` when running locally. Restart services after
changing env vars.

### OpenAI (default)

`.env` (root):
```
OPENAI_API_KEY=sk-...
OPENAI_BASE_URL=   # optional, for OpenAI-compatible endpoints
MODEL_NAME=        # optional, override default model
MODEL_EMBEDDING_NAME=
```

### Ollama (local, experimental)

Start Ollama locally and pull models. Then set:

`.env` (root):
```
OLLAMA_BASE_URL=http://host.docker.internal:11434/api
MODEL_NAME=
MODEL_EMBEDDING_NAME=
```

If you are not using Docker, set `OLLAMA_BASE_URL` to
`http://localhost:11434/api`.

### Gemini (Google, experimental)

The upstream service includes a Google provider via `@ai-sdk/google`.

`.env` (root):
```
GOOGLE_GENERATIVE_AI_API_KEY=...
MODEL_NAME=gemini-1.5-pro   # or gemini-1.5-flash, etc.
MODEL_EMBEDDING_NAME=
```

Notes:
- Docker Compose does not pass `GOOGLE_GENERATIVE_AI_API_KEY` by default.
  Add it to the `api` service environment in `compose.yaml` if you want it
  available inside the container.
- Some extraction paths in `services/mycrawl` are currently hard-wired to the
  OpenAI provider. Using Gemini for those may require switching provider
  selection in the upstream code.
