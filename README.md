# Walrus-Warp

A small project that demonstrates a local proxy/edge for the Walrus content network, a minimal frontend, and a smart-contract/Foundry-based contract suite used in the project. The repository contains a Node.js backend that can fetch blobs from the Walrus network (via the Walrus CLI or a public aggregator), cache them locally, and expose a few HTTP endpoints for viewing, uploading and comparing content. A simple React frontend and a minimal static frontend are included to interact with the node.

> Note: This README documents the code that is stored in source control. If you want to run the project you should review `node/server.js` and the environment values it uses (see "Configuration").

## Repository layout

- `contracts/` — Foundry smart contract project with `forge` configuration, contracts and tests.
  - `src/` — Solidity source files (e.g. `Counter.sol`, `NodeRegistry.sol`).
  - `test/` — Solidity unit tests.
  - `script/` — Foundry scripts (for local deployment/testing).

- `node/` — Node.js backend and simple server used as an HTTP edge/proxy into Walrus.
  - `server.js` — Main Express server. Exposes endpoints like `/upload`, `/view/:cid`, `/walrus-direct/:cid`, and the root `/`.
  - `package.json` — (under `node/`) dependencies & scripts for the backend.
  - `cache/` — Local cache for downloaded blobs (PNG files and example cached content).

- `frontend/` — Very small static client (`index.html`, `client.js`, `styles.css`) for quick demos.

- `frontend-react/` — React single-page-app scaffolded app.
  - `src/` — React application code (`App.js`, `index.js`, `App.css`). The React app includes UI for node discovery, uploading images, loading blobs by ID, and running simple comparisons between sources.
  - `build/` — Production build artifacts (checked into source control in this repo).

- top-level files
  - `image.png` — Example image


## What the server does (high level)

- Serves a small web UI and API endpoints.
- `/upload` — (POST) Receives file uploads from the frontend and stores them using the Walrus CLI (or a configured backend flow). Returns the uploaded blob ID.
- `/view/:cid` — (GET) Uses the Walrus CLI to read a blob by ID and writes the output to a local cache file, then serves that file. It will first serve the file from cache if present.
- `/walrus-direct/:cid` — (GET) Proxies content from a public Walrus aggregator (useful for comparison/benchmarking against the local Walrus read path).

Implementation notes (as present in the tracked `node/server.js`):
- The `view` implementation runs the Walrus CLI (e.g. `/home/<user>/.local/bin/walrus read <cid> --context <context> --out <file>`), writes a PNG file to `node/cache/`, then serves that file. It also logs stdout/stderr from the CLI and returns structured errors when CLI fails.
- The `walrus-direct` endpoint streams the aggregator's HTTP response back to the client, forwarding the content-type header.
- The server caches downloaded blobs as PNGs under the `node/cache` directory to avoid repeated CLI calls for the same blob.


## Configuration

The server relies on a few environment values and local tooling to operate properly. The exact names and defaults live in `node/server.js`, but the main things to verify before running:

- Walrus CLI: the server expects the `walrus` CLI to be installed and callable. In the tracked code it invoked `/home/rootp1/.local/bin/walrus` — update that path or ensure the CLI is on PATH.
- WALRUS context: a context name or path is passed to the `walrus read` command (the server references a `WALRUS_CONTEXT` variable).
- Cache directory: the server writes files to a `CACHE_DIR` (default is `node/cache/` in this repo).
- PORT: the HTTP server listens on a configured `PORT` (see `node/server.js`).

Before running, make sure:

1. You have Node.js installed (the server is a minimal Express app).
2. The Walrus CLI is installed and you know the proper path to the binary and the context to use.
3. The cache directory is writable by the server process.


## How to run (quick start)

1. Start the Node backend:

   - Open a terminal and change into the `node` folder:

     cd node

   - Install dependencies and start the server (if `package.json` provides scripts):

     npm install
     node server.js

   The server will print the listen address (e.g. `http://localhost:PORT`) in the console.

2. Open the frontend (static or React):

   - Static demo: open `frontend/index.html` in a browser (it expects the backend to be accessible at the same origin or configured endpoints).
   - React app: change into `frontend-react/`, install and run:

     cd frontend-react
     npm install
     npm start

   The React app (`frontend-react/src/App.js`) contains UI for interacting with the node — searching for nodes, loading blobs by ID, uploading images, and running comparisons.


## Example API usage

- Fetch a cached or newly-read blob from the node (view):

  GET /view/<cid>

  Example curl:

  curl -v http://localhost:PORT/view/B2IZjiFQdhNqqo4RlBzdgHHCXZlVnAxkVAw8mvZdSBs --output sample.png

- Proxy a blob from the public Walrus aggregator:

  GET /walrus-direct/<cid>

  Example curl:

  curl -v http://localhost:PORT/walrus-direct/A5DuP0aKnSpePJ-7jOzSeSfhgJIafNWpyy5t-wY7uac --output sample-agg.png


## Files of interest

- `node/server.js` — the main Express server. Read here first to understand behaviour and environment variables.
- `node/cache/` — cached PNG blobs stored by CID.
- `frontend-react/src/App.js` — React UI that talks to the node endpoints. The file contains code for loading a custom blob, a comparison flow between the local node and the public aggregator, and a local file preview flow.
- `contracts/src/` and `contracts/test/` — Foundry contracts and tests. Use `forge test` in the `contracts/` folder to run tests.


## Security & operational notes

- Running shell commands from a web server can be risky. The current `view` endpoint constructs a shell command and executes the Walrus CLI. Ensure the server runs in a controlled environment and validates inputs properly if you accept untrusted requests.
- The server currently writes cache files to disk; monitor disk usage if used for many blobs.
- If the Walrus CLI binary path is hard-coded (as seen in the tracked code), consider making this configurable via environment variables.


## Troubleshooting

- If fetching a blob always returns an error, check:
  - Is the `walrus` CLI installed and executable by the server user?
  - Is `WALRUS_CONTEXT` set correctly for your environment?
  - Are file permissions correct for the cache directory?

- If responses are slow: the `view` endpoint runs the CLI synchronously and waits for the file to be written; subsequent requests for the same CID will be fast because the server serves the cached file.


## Development & next steps (suggestions)

- Add unit / integration tests for `node/server.js` (use SuperTest or a similar library).
- Replace direct shell execution with an RPC or native SDK if Walrus exposes one; this improves safety and testability.
- Add Dockerfiles and a docker-compose file to make running the whole stack (Node + React + optional Foundry) reproducible.
- Add more robust error codes and JSON response formats for errors from Walrus CLI.


## License

This README doesn't include license details. See repository files for licensing information.


---

For more details on the exact runtime behavior, examine `node/server.js` and `frontend-react/src/App.js` directly — those contain inline comments and the most up-to-date logic.
