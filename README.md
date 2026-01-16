# MyCrawl Local Studio

Local, containerized MyCrawl stack plus a lightweight UI and API wrapper that returns normalized bundles for multi-agent pipelines.

## What is included

- `services/mycrawl`: upstream open source crawler repo cloned locally (AGPL-3.0, see `services/mycrawl/LICENSE`).
- `apps/api`: a small Node API that proxies to the local crawler API and normalizes results.
- `apps/web`: a static UI for crawl, scrape, and extraction workflows.
- `compose.yaml`: single command to run the crawler and the UI/API with Docker or Podman.

## Quick start (containers)

1. Copy `.env.example` to `.env` and edit if needed.
2. Start the stack:

```bash
docker compose up --build
```

Or with Podman:

```bash
podman compose up --build
```

3. Open the UI:

- Local Studio UI: http://localhost:4000
- MyCrawl API: http://localhost:3002
- Bull queue UI: http://localhost:3002/admin/CHANGEME/queues

## Local dev (without containers)

1. Start the crawler service via Docker as above, or run it from `services/mycrawl`.
2. Install dependencies and run the API/UI server:

```bash
cd apps/api
npm install
npm run dev
```

The UI is served from the same server at http://localhost:4000.

If the crawler runs on a different host or port, update `apps/api/.env` and set `MYCRAWL_BASE_URL`.

## API endpoints (Local Studio)

- `POST /api/crawl`
  - Body: `{ url, maxDepth, limit, formats, includePaths, excludePaths, crawlEntireDomain, allowSubdomains, allowExternalLinks, ignoreRobotsTxt, extract }`
  - Returns: `{ success, jobId, statusUrl }`

- `GET /api/crawl/:id`
  - Returns crawl status + a `bundle` with normalized items for agent inputs.

- `POST /api/scrape`
  - Body: `{ url, formats, extract }`
  - Returns scraped document + normalized `bundle`.

The `bundle` output looks like:

```json
{
  "source": "mycrawl",
  "jobId": "<id>",
  "generatedAt": "<iso>",
  "items": [
    {
      "id": "<id>-1",
      "url": "https://...",
      "title": "...",
      "markdown": "...",
      "json": {"...": "..."},
      "metadata": {"statusCode": 200}
    }
  ]
}
```

## Notes

- Structured extraction uses the upstream JSON extraction. Provide `OPENAI_API_KEY` (or `OLLAMA_BASE_URL`) in `.env` to enable it.
- Self-hosting is still evolving. See `services/mycrawl/SELF_HOST.md` for details.

## Troubleshooting

If the build fails with `SELF_SIGNED_CERT_IN_CHAIN` during the studio image build:

1. Add your corporate CA cert to `apps/api/certs/ca.pem`.
2. Set `NPM_CONFIG_CAFILE=/app/apps/api/certs/ca.pem` in `.env`.
3. Rebuild with `podman compose up --build`.

Quick (less secure) alternative:

- Set `NPM_CONFIG_STRICT_SSL=false` in `.env` and rebuild.

## License

This project includes the upstream open source repo under AGPL-3.0. See `services/mycrawl/LICENSE`.
