# Architecture

This document describes how KairoCV is built and deployed, with enough detail to evaluate the engineering rather than just the surface. It covers the system topology, the two technically interesting client-side artifacts (the GPU slime-mold simulation and the expression parser), the S3/CloudFront cache strategy, the chatbot Lambda, and the CI/CD flow.

Every claim here is drawn from the code; file references are given throughout.

## 1. System overview

KairoCV is a static single-page application plus one small stateless backend function. There is no application server: the SPA is plain static files, and the only dynamic surface is the chatbot.

Two independent request paths:

```
                         ┌─────────────────────────────────────┐
                         │              Browser                 │
                         │   Blazor WebAssembly SPA (.NET 11)   │
                         └───────────────┬───────────┬─────────┘
            static SPA assets            │           │   POST /chat (JSON)
            (HTML/JS/wasm/dll)           │           │
                         ┌───────────────▼──┐    ┌───▼──────────────┐
                         │    CloudFront    │    │   API Gateway    │
                         │   (CDN + TLS)    │    │   (HTTP API)     │
                         └───────────────┬──┘    └───┬──────────────┘
                         ┌───────────────▼──┐    ┌───▼──────────────┐
                         │   S3: kanadra.me │    │  Lambda          │
                         │  (static origin) │    │  kanadra-chat    │
                         └──────────────────┘    │  (C#, .NET 10)   │
                                                 └───┬──────────────┘
                                                     │ HTTPS
                                                 ┌───▼──────────────┐
                                                 │  MiniMax API     │
                                                 │  MiniMax-M3      │
                                                 └──────────────────┘
```

- **SPA path:** the browser fetches `index.html` and the Blazor runtime/assemblies from CloudFront, which serves them from the `kanadra.me` S3 bucket. After load, the app runs entirely client-side as WebAssembly; navigation between pages is in-browser routing with no further origin round-trips.
- **Chat path:** the chatbot widget POSTs `{ message, history }` to API Gateway, which invokes the `kanadra-chat` Lambda. The Lambda assembles a prompt and calls MiniMax, then returns `{ reply }`. The SPA reaches it through a named `HttpClient` ("ChatApi") whose base URL is the `ChatApiUrl` configuration value (`KanadraCV/Program.cs`).

The two paths share nothing at runtime — the site is fully usable with the chat backend down.

## 2. GPU ping-pong Physarum simulation (`wwwroot/js/EmergentSim.js`)

`EmergentSim.js` hosts several independent demos on their own canvases (a TSP/2-opt visualizer, an Ant Colony Optimization solver, an agent-based ant-foraging sim, and the slime mold). The slime mold (`SLIME`) is the notable one: it is a **GPU compute simulation** of the Physarum / slime-mold agent model, with all per-agent work done in fragment shaders via texture ping-pong. It runs ~65,536 agents at interactive frame rates without ever moving agent state back to the CPU.

### Data layout

- **Agents:** `AG = 256`, so `N = 256 × 256 = 65,536` agents. Each agent is one texel of an `RGBA` float texture: `(x, y)` position in `.xy`, heading angle in `.z`, and species index in `.w`. Initialized in a disk around the canvas center with random heading; species is `0` for single-species mode or one of `{0,1,2}` for "multi (RGB)" mode (`SLIME.create`).
- **Trail map:** two `RGBA16F` textures the size of the canvas, holding the deposited pheromone/trail field (one color channel per species). Linear filtering is enabled so sensing samples interpolate.
- **Float framebuffers:** the sim requires `EXT_color_buffer_float` (preferred, `RGBA32F` agents) or falls back to `EXT_color_buffer_half_float` (`RGBA16F`); if neither is present it bails out gracefully.
- **Geometry:** a single oversized clip-space triangle (`[-1,-1, 3,-1, -1,3]`) is used to run full-screen fragment passes; an empty VAO drives the deposit pass via `gl_VertexID`.

### The per-frame pipeline (`SLIME.step`)

Each frame runs four GPU passes, with two sets of double-buffered textures (`ping`/`pong`) so no pass reads and writes the same texture:

1. **Agent update** — render the full-screen triangle into the *pong* agent texture (256×256 viewport). The fragment shader (`FS_AG`) reads each agent's current state and the trail texture, then performs the classic Physarum **sense → rotate → move** step:
   - Sample the trail at three points ahead of the agent — front, and front ± sensor-angle — at the sensor distance (`uSD`).
   - In multi-species mode, the sensed value is **species-weighted**: an agent is attracted to its own channel and repelled (weight −0.4) by other species, so the three colonies segregate.
   - Steer: if the front sample is strongest, keep heading with a little jitter; otherwise rotate toward the stronger of left/right by the turn speed (`uTS`); if both flanks tie, turn randomly. An `uExplore` probability can override this with a purely random turn.
   - Move forward by the move speed (`uMS`); reflect the heading off canvas edges.
   - Write the new `(pos, angle, species)` back out.
2. **Deposit** — draw `N` GL points (one per agent) into the *ping* trail texture with **additive blending** (`blendFunc(ONE, ONE)`). The vertex shader (`VS_DEP`) indexes the agent texture by `gl_VertexID`, positions the point at the agent's location, and emits a color in the agent's species channel scaled by the deposit amount (`uAmt`). This is how agents lay down trail.
3. **Process (decay + diffuse)** — render the full-screen triangle into the *pong* trail texture. The shader (`FS_PROC`) reads the trail, applies a **3×3 box blur** (the diffusion term, blended in by `uDiff`), then multiplies by the evaporation factor (`uEvap < 1`) so trails fade over time. Diffuse + decay is what turns scattered deposits into smooth, self-reinforcing veins.
4. **Render** — draw the full-screen triangle to the default framebuffer. The shader (`FS_REND`) tone-maps the trail (`1 − exp(−c·k)`) and adds a multi-tap blur for bloom; single-species mode maps the red channel to a purple/blue palette, multi-species mode shows the three channels directly as RGB.

At the end of the frame, `ping` and `pong` swap. Live parameters (sensor distance/angle, turn/move speed, deposit, evaporation, diffusion, exploration) are exposed to the UI and pushed in via `updateSlimeParams`, so the emergent behaviour can be tuned in real time (`Playground.razor` slider handlers).

The takeaway: this is not a particle system drawn on a 2D canvas — it is a feedback loop between an agent texture and a trail texture, with sensing, steering, deposition, diffusion, and decay all implemented as GPU passes.

## 3. From-scratch expression parser (`wwwroot/js/GraphViz.js`)

The "Coordinate Systems" demo lets a visitor type a formula (e.g. `sin(x)`, `cos(2*theta)`, `t*cos(t)/5`) and plots it. The math is handled by a **hand-written tokenizer, recursive-descent parser, and tree-walking evaluator** — no `eval`, no parser library.

### Tokenizer (`tokenize`)

A single left-to-right scan producing typed tokens:
- **Numbers** — digit runs with an optional decimal point and optional scientific-notation exponent (`1.5e-3`).
- **Identifiers** — `[a-zA-Z π _]` runs, lower-cased (so the lexer is case-insensitive and accepts the `π` glyph).
- **Operators / punctuation** — `+ - * / ^ ( ) ,`.
- Whitespace is skipped; unrecognized characters are dropped. A trailing `eof` token terminates the stream.

### Grammar (`buildAst`)

Recursive descent, one function per precedence level, lowest to highest:

```
expr  → term  (('+' | '-') term)*        left-associative
term  → powr  (('*' | '/') powr)*        left-associative
powr  → unary ('^' powr)?                right-associative (recurses on powr)
unary → '-' prim | prim                  unary negation
prim  → number
      | ident '(' expr (',' expr)? ')'   function call, 1 or 2 args
      | ident                            constant (pi/π, e, tau) or variable
      | '(' expr ')'
```

So precedence is `+ −` < `* /` < `^`, exponentiation is right-associative (`2^3^2` = `2^(3^2)`), and parentheses recurse back into `expr`. The parser produces a small AST of plain objects (`{op, l, r}`, `{fn, a, b}`, `{n}`, `{v}`), and rejects trailing tokens. `pi`/`π`, `e`, and `tau` are folded to numeric literals at parse time.

### Evaluator (`evalNode`)

A recursive walk over the AST against a `vars` map. It supports unary negation, the binary operators (`/` returns `NaN` on divide-by-zero, `^` maps to `Math.pow`), and roughly 30 functions resolved through a `switch`: `sin cos tan asin acos atan atan2 sinh cosh tanh sqrt cbrt abs exp log/ln log2 log10 floor ceil round sign min max pow mod` (`atan` accepts one or two args, the latter as `atan2`). Unknown variables and functions throw.

`compile()` wraps tokenize + parse and returns `{ ast, err }`; `evalSafe()` wraps evaluation and collapses errors or non-finite results to `NaN`. The plotter samples 1,500 points per curve and feeds different variable bindings per mode — Cartesian binds `x` (`y = f(x)`), polar sweeps `theta` over `0..4π` (`r = f(theta)`), and parametric evaluates two expressions `x(t)`, `y(t)` over a configurable `t` range — then maps each world point to clip space through a small affine pipeline (reflect, scale, shear, rotate, per-quadrant zoom, pan) before rendering line strips in WebGL2, with `NaN` sentinels breaking the strip across discontinuities.

## 4. S3 / CloudFront cache strategy (`.github/workflows/Deploy_AWS.yml`)

A Blazor WASM app is a **large static payload** (the .NET runtime plus app assemblies, several MB) bootstrapped by a tiny `index.html`. The deploy splits assets into three cache tiers so repeat visits are fast but redeploys are seen immediately:

| Files | `Cache-Control` | Rationale |
|---|---|---|
| `_framework/*` | `no-cache` | The heavy runtime + assemblies. Uploaded with `cp --recursive` (so headers are always rewritten), then pruned with `sync --delete`. |
| `images/*` | `public, max-age=604800` | Long-cached; re-synced with `--delete` each deploy. |
| `js/*` | `no-cache` | Not fingerprinted, so a long max-age would run week-old scripts against new markup. |
| Everything else (incl. `index.html`) | `no-cache` | The entry-point shell. `no-cache` forces the browser to revalidate every load, so a new deploy is picked up immediately. |

**Why this is correct for Blazor WASM specifically:**

- The browser bootstraps from `index.html`, which loads `blazor.webassembly.js`, which loads `dotnet.<hash>.js` (since .NET 10 the boot manifest is inlined there). The manifest enumerates every runtime/assembly file **with an SRI integrity hash**, and the browser verifies each download against that hash. A stale or tampered copy therefore fails its integrity check rather than running silently.
- The shell (`index.html`) is the one file that must never be stale — if the browser ran an old shell after a deploy, it could request a mismatched boot manifest. Marking it `no-cache` guarantees the user always re-validates the entry point and thus gets the current app.
- After uploading, the workflow issues a CloudFront invalidation for `/*`, flushing the **edge** cache so the CDN doesn't keep serving the previous deploy from any region.

**Fingerprinting (.NET 11):** `OverrideHtmlAssetPlaceholders` is on, so publish rewrites `index.html` with a preload link and an import map that point at fingerprinted runtime files (`dotnet.<hash>.js`, `dotnet.native.<hash>.wasm`, `KanadraCV.<hash>.wasm`, ...). Only `blazor.webassembly.js` keeps a stable name. The whole `_framework` folder still ships as `no-cache` because a stale `blazor.webassembly.js` or manifest against fresh files fails SRI and Blazor refuses to boot; revalidation is cheap (304s via ETag) and CloudFront still shields the origin.

**History:** under .NET 8 no `_framework` filename was fingerprinted, and an earlier `immutable` policy served returning visitors a stale runtime against a fresh manifest. The `immutable` header optimized the *browser-side repeat-visit* path, while correctness on deploy is guaranteed by the `/*` CloudFront invalidation plus the `--delete` re-sync (which together force fresh copies under the same URLs). Browser cache (per-asset headers) and edge cache (invalidation) are two distinct layers, and the strategy uses each for what it is good at.

## 5. The chatbot Lambda — "context as files" (`ChatLambda/Function.cs`)

The chatbot is a single stateless C# Lambda (.NET 10, Lambda's `dotnet10` managed runtime; there is no managed .NET 11 runtime) behind an API Gateway HTTP API.

### System prompt assembly

The system prompt is **built from files at startup, not hard-coded**:

```
SystemPrompt = LoadSystemPrompt()   // static, runs once per Lambda instance (cold start)
```

`LoadSystemPrompt()` lists every `*.txt` in the `context/` directory (sorted), reads them, drops blanks, and joins them with blank lines. The `.csproj` copies `context/**` into the build output (`CopyToOutputDirectory = Always`), so the deployed package carries the text alongside the code. Today that folder holds `00_instructions.txt` (assistant behaviour), `01_profile.txt`, `02_experience.txt`, `03_skills.txt`, `04_projects.txt`, `05_demos.txt` and `06_site.txt` (page map with URLs, the Playground, and how the site is built). The hand-authored files (`00`, `01`, `03`, `06`) can be edited directly; `02_experience.txt`, `04_projects.txt` and `05_demos.txt` are generated from `KanadraCV/wwwroot/data/{jobs,projects,demos}.json` by `scripts/gen_context.py` and must not be hand-edited. The same JSON files render the Experience page (jobs, with each project shown under its job via `jobId`) and the Demos page, so the site and the assistant share one source.

`tests/ChatLambda.Tests/ContextCoverageTests.cs` loads the real context and fails if any job, project, demo, Playground section or nav page is missing from it, so new site content cannot ship without the assistant knowing about it.

The chat widget (`KanadraCV/Layout/Chatbox.razor`) renders replies as plain text, so the instructions ask for bare URLs and no Markdown. The widget turns URLs into links by splitting the text into segments, never by injecting HTML; links to site pages become relative so they navigate inside the SPA with the chat still open.

### Request / response shape

- **Request** (`ChatRequest`): `{ "message": string, "history": [{ "role", "content" }] }`.
- **Response** (success): `{ "reply": string }`, HTTP 200.
- **CORS:** localhost origins are echoed back (for local dev); everything else is pinned to `https://kanadra.me`. `OPTIONS` preflight returns 204.
- **Validation / errors:** missing/empty message → 400; message over 2,000 chars → 400; missing `MINIMAX_API_KEY` env var → 500; MiniMax call failure → 502; any unhandled exception → 500.

### Message assembly and history trimming

The outgoing message list is `system prompt + trimmed history + new user message`. History is trimmed defensively: blank entries are dropped, only the **last 10** entries are kept (`TakeLast(10)`), and each surviving entry is truncated to the same 2,000-char cap — so a direct caller cannot bypass the per-message cap by stuffing oversized history items. The MiniMax call (OpenAI-compatible `/v1/chat/completions`) uses `model = MiniMax-M3` (overridable via the `MINIMAX_MODEL` env var), `max_tokens = 2048` (MiniMax M-series are reasoning models, so hidden thinking counts against the budget), `temperature = 0.7`, with the API key read from the environment (never committed). The reply is extracted from `choices[0].message.content`, with any inline `<think>…</think>` reasoning blocks stripped before it is returned.

### Honest framing: this is context-stuffing, not RAG

The entire profile is prepended to **every** request as the system prompt. There is no embedding step, no vector index, no per-query retrieval, and no citation of which role/project an answer came from. It is straightforward context-stuffing. That is a perfectly reasonable design at this corpus size (about 28 KB, roughly 7–8k tokens, fits comfortably in the context window), and it answers cross-cutting questions ("what has he done with AI?") that a top-k retriever would answer only partly. Revisit retrieval if the context grows past roughly 30–50k tokens, but it should not be described as retrieval-augmented generation. The cost implication is that each request pays for the full context tokens regardless of the question. Turning this into real RAG (chunk + embed + retrieve top-k + cite) is a possible future improvement.

### Cost-abuse considerations

The endpoint is **public and unauthenticated**, and CORS headers do not stop a direct `curl`. The Lambda already includes application-layer mitigations — the 2,000-char message cap, the 10-entry history cap with per-entry truncation, and a `max_tokens` ceiling on the model call. What it does **not** yet have is rate limiting / per-IP throttling or a billing alarm; those are infrastructure concerns (API Gateway usage plan + CloudWatch alarm) a known risk, to be addressed outside the code. This is called out so the gap is explicit rather than hidden.

## 6. Build and deploy flow (`.github/workflows/`)

Two GitHub Actions workflows:

- **`PR_Build_Test.yml`** — runs on every pull request (with a `concurrency` group that cancels superseded runs). Checks out, sets up the .NET SDK pinned in `global.json` (11.0.x) and Node LTS, restores, builds the solution in Release, then **runs the test suites**: `dotnet test --solution KanadraCV.sln` (xUnit v3 tests on Microsoft.Testing.Platform for the Lambda handler — preflight, validation, history-trimming, upstream-failure, system-prompt assembly) and, guarded on the root `package.json`, `npm ci && npm test` (vitest unit tests for the expression parser and the TSP 2-opt/nearest-neighbour routines). A failing build or test fails the PR.
- **`Deploy_AWS.yml`** — runs on push to `master`, structured as two jobs: a `test` job (restore + build + `dotnet test`) and a `deploy` job gated on it (`needs: test`), so a red test blocks the deploy. A `concurrency` group serializes deploys without cancelling an in-flight one. The deploy job:
  1. Publishes the Blazor app (`dotnet publish KanadraCV/KanadraCV.csproj -c Release -o publish`).
  2. Configures AWS credentials (currently long-lived access keys from GitHub secrets; migrating to OIDC role assumption is planned; see the comment in the workflow).
  3. Syncs the published `wwwroot` to the `kanadra.me` S3 bucket in the three cache tiers described in §4, using `--delete` so removed files don't linger.
  4. Invalidates the CloudFront distribution (`E3SSZC8VDDED4C`) for `/*`.
  5. Packages and deploys the Lambda: installs `Amazon.Lambda.Tools`, runs `dotnet lambda package`, and pushes the zip with `aws lambda update-function-code --function-name kanadra-chat`.

The frontend and backend deploy from the same workflow run but are independent artifacts (static files in S3 vs. a Lambda function), consistent with the runtime independence of the two request paths in §1.
