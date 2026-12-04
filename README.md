# KairoCV

A hand-built developer portfolio for Kairo Thiessen, live at **[kanadra.me](https://kanadra.me)**.

It is a single-page **Blazor WebAssembly** app served as static files from **S3 + CloudFront**, with a small **C# AWS Lambda** chatbot backed by MiniMax's `MiniMax-M3`, and a set of custom WebGL2/canvas demos written from scratch (no game or charting libraries).

## Stack

| Layer | Technology |
|---|---|
| Frontend | Blazor WebAssembly (.NET 11), rendered as a static SPA |
| Hosting | AWS S3 (static files) behind CloudFront (CDN + TLS) |
| Chatbot API | C# AWS Lambda (.NET 10, the newest managed Lambda runtime) behind API Gateway → MiniMax `MiniMax-M3` |
| Interactive demos | Custom WebGL2 / Canvas 2D via Blazor JS interop |
| CI/CD | GitHub Actions (PR build check + `master` deploy) |

## Repository layout

```
KanadraCV/            Blazor WebAssembly frontend (the site itself)
  Pages/              Routable pages: Landing, Experience (jobs + their projects), Demos, Playground
  Demos/LoanFlow/     LoanFlow product demo (/demos/loanflow): pages, layout, in-memory fictional data
  Demos/MdnLabels/    MDN Etiquetas demo (/demos/mdn-labels): desktop-style label app, Code 128 encoder, print preview
  Demos/CodeAugmentor/ CodeAugmentor demo (/demos/codeaugmentor): 2023 GPT batch-rewrite tool, replayed API behaviour, line diff
  Demos/MediScribe/   MediScribe demo (/demos/mediscribe): 2023 AI medical-scribe chat, model stand-in, token budget, session view
  Demos/ApplyRaven/   Apply Raven demo (/demos/applyraven): job feed, fit scoring, gap questions, CV truth check
  Demos/Legba/        Legba demo (/demos/legba): Roslyn view tool for coding agents, recorded runs, IDE-style replay
  Demos/NeedleFinder/ NeedleFinder demo (/demos/needlefinder): long-context retrieval model, recorded scores, benchmark explorer
  Demos/Satchel/      Satchel demo (/demos/satchel): Android document wallet's card and page-curl viewers ported to WebGL
  Layout/             Shell, nav, and the chatbot widget
  wwwroot/js/         Hand-written WebGL2/canvas demos (EmergentSim, GraphViz, ...)
  wwwroot/index.html  SPA shell + SEO/Open Graph/JSON-LD metadata
ChatLambda/           C# Lambda chatbot backend
  context/*.txt       System prompt: profile, experience, skills, projects, demos and site map
                      (02/04/05 generated from wwwroot/data/*.json by scripts/gen_context.py)
.github/workflows/    PR_Build_Test.yml (build check) + Deploy_AWS.yml (deploy)
docs/                 Architecture doc and ADRs (start here)
scripts/              Auxiliary scripts (e.g. MNIST training for the Digit Recognizer)
```

## Build and run locally

Requires the **.NET 11 SDK** (pinned in `global.json`). The Lambda targets .NET 10, which the .NET 11 SDK builds.

```bash
cd KanadraCV
dotnet run
```

This serves the WASM app on the local dev server (the URL is printed on startup). The chatbot widget calls the deployed Lambda; its base URL comes from the `ChatApiUrl` configuration value (see `KanadraCV/Program.cs`). The rest of the site runs fully offline.

To produce the deployable static output:

```bash
dotnet publish KanadraCV/KanadraCV.csproj -c Release -o publish
# static site lands in publish/wwwroot
```

The Lambda backend builds independently:

```bash
cd ChatLambda
dotnet build
```

## Tests

```bash
dotnet test --solution KanadraCV.sln   # xUnit v3 on Microsoft.Testing.Platform: chatbot Lambda handler, system prompt, context coverage
npm ci && npm test          # vitest: GraphViz expression parser, EmergentSim TSP routines (needs Node 22.12+)
python3 scripts/gen_context.py && git diff --exit-code -- ChatLambda/context/   # generated context is in sync
```

CI runs all three on every pull request (`.github/workflows/PR_Build_Test.yml`).

## How the chatbot context works

The Lambda's system prompt is **assembled from files, not hard-coded**. On cold start, `LoadSystemPrompt()` reads every `*.txt` in `ChatLambda/context/` in sorted order and concatenates them into one system prompt.

Three of those files are **generated — do not hand-edit them**: `02_experience.txt`, `04_projects.txt` and `05_demos.txt` are produced from `KanadraCV/wwwroot/data/jobs.json` / `projects.json` / `demos.json` by `python scripts/gen_context.py` (PR CI fails if they drift). Those JSON files also render the Experience page (jobs, with their projects linked by `jobId`) and the Demos page, so to add or change a demo, edit `demos.json` and re-run the script. The hand-authored files (`00_instructions.txt`, `01_profile.txt`, `03_skills.txt`, `06_site.txt` for the page map and Playground) can be edited directly — no code change required. `ContextCoverageTests` fails if a job, project, demo, Playground section or nav page is missing from the context.

This is deliberate **context-stuffing**: the full profile is prepended to every request. It is *not* retrieval/RAG (there is no embedding, vector index, or per-query selection). See [`docs/architecture.md`](docs/architecture.md) and [ADR 0002](docs/adr/0002-serverless-chatbot.md) for the honest trade-offs.

## Highlights

- **GPU slime-mold simulation** (`KanadraCV/wwwroot/js/EmergentSim.js`) — a real WebGL2 ping-pong compute pipeline running **65,536 Physarum agents** entirely on the GPU: agent state lives in float textures, and each frame senses, steers, deposits, evaporates, and diffuses a trail map. The standout artifact.
- **From-scratch expression parser** (`KanadraCV/wwwroot/js/GraphViz.js`) — a hand-written tokenizer + recursive-descent parser and evaluator with correct operator precedence, ~30 math functions, and constants, driving a Cartesian/polar/parametric function plotter.
- **Digit Recognizer** (`KanadraCV/Pages/Playground.razor`, `wwwroot/js/DigitRecognizer.js`) — a tiny client-side CNN (~5,200 params) trained on MNIST and served with TensorFlow.js (lazy-loaded only when the demo is opened, so it adds zero weight to the rest of the site). Draw a digit and it runs real MNIST-style preprocessing — bounding-box crop + center-of-mass recentering into a 28×28 field — before inference. Reachable via its own tab and deep-link (`/playground/digit-recognizer`).

- **Product demos** (`KanadraCV/Pages/Demos.razor`, `KanadraCV/Demos/`) — working recreations of real products, running fully client-side on fictional data. Each demo is styled entirely under its own root class (e.g. `.lf-app` in `wwwroot/css/LoanFlowDemo.css`) so it can't clash with the site's CSS. Each browser tab gets a private copy of the data, which resets on reload.
  - **LoanFlow** — an anonymized loan-operations desk.
  - **MDN Etiquetas** — a shelf price-label tool built for Materiales del Norte (real branding, fictional products), recreating the original WinForms + DevExpress ribbon UI. Labels are laid out in millimetres from the original reports, barcodes come from a hand-written Code 128 encoder (`Demos/MdnLabels/Code128.cs`), and `wwwroot/js/MdnLabels.js` prints them at their true paper size via `@page`.
  - **CodeAugmentor** — a July 2023 WinForms tool that sent each file plus one instruction to the OpenAI Chat Completions API and saved the reply over the file. The demo recreates its window and replays hand-written model replies through `Demos/CodeAugmentor/Simulator.cs`, which reproduces the era's failure modes (4K/8K context limits, `finish_reason: "length"` truncation, chatty replies, lazy elision, errors written as empty files) and shows the requests, costs and a diff of what landed on disk. A section below it covers what LLM coding tools looked like before agent harnesses.
  - **MediScribe** — a June–July 2023 ASP.NET Core MVC prototype (AdminKit theme) where a doctor describes a visit in a chat and `gpt-3.5-turbo-16k` writes the medical record. The demo recreates its chat page and controller: the whole conversation flattened into one user message, `max_tokens = 12288` leaving 4,097 tokens for everything else, errors stored as empty replies, and session state that a reload clears and a double send overwrites. Replies come from a deterministic stand-in for the model (`Demos/MediScribe/Scribe.cs`) that pulls details out of free text and reproduces the era's failure modes (invented details, writing the doctor's next line). Panels show the token budget, each request's JSON and what the server's session holds.
  - **Apply Raven** — a job-application assistant that is live at [applyraven.com](https://applyraven.com) (the demo card and page both link to it). The demo recreates its signed-in app on a fictional candidate: a job feed scored against the profile, gap questions whose answers become facts and rescore every application, CV generation with a progress view, and the truth check that flags each CV line as unsupported, not fully confirmed or contradicting the profile, worded as the real verifier words it. A deterministic stand-in (`Demos/ApplyRaven/Engine.cs`) replaces the LLM: requirements and the lines a model over-reaches with are authored per posting in `SampleData.cs`, and an "Under the hood" panel shows the fit-score breakdown and the profile fact behind each CV line.
  - **Legba** — a .NET global tool built on Roslyn that writes one C# "view" per HTTP endpoint holding every piece of code it runs, marked editable, read-only or signature-only, and applies an agent's edits back to the real sources all or nothing (with a three-way check against human edits, layering rules and namespace checks). Every view, command output and rejection in `wwwroot/data/demos/legba.json` was recorded by running the real tool on its sample shop API; `Demos/Legba/` replays them in an IDE-style page with an explorer, fragment rails and a typed terminal.
  - **NeedleFinder** — a ModernBERT-base cross-encoder trained to score every 1,024-token chunk of a long text against a question. `wwwroot/data/demos/needlefinder.json` holds real scores from the v1 and v5 checkpoints and BM25, computed on haystacks built from PG-19 books with the project's held-out test generators (including a 1,048,576-token one, shipped as text windows). `wwwroot/js/NeedleFinder.js` draws the per-chunk score strip; the benchmark tables in `Demos/NeedleFinder/Models.cs` are copied from the project's results files.
  - **Satchel** — a private Android document wallet (Kotlin, Jetpack Compose). `wwwroot/js/Satchel.js` ports its card viewer (tilt, flip and view springs, fling-to-flip, the two-sheet card edge) with the laminate AGSL shader rewritten in GLSL, and its stapled-packet viewer (the 30 × 40 page-curl mesh, Lambert shading and settle rules) rendered with WebGL. All documents are fictional and drawn in code.

## Documentation

- **[`docs/architecture.md`](docs/architecture.md)** — system overview, the GPU simulation pipeline, the expression parser, the S3 cache strategy, the chatbot Lambda, and the build/deploy flow.
- **[ADR 0001 — Blazor WebAssembly](docs/adr/0001-blazor-webassembly.md)** — why the frontend is Blazor WASM.
- **[ADR 0002 — Serverless chatbot](docs/adr/0002-serverless-chatbot.md)** — why the chatbot is API Gateway → C# Lambda → an LLM API (originally OpenAI, now MiniMax).

## Running your own copy

This is a personal site, so it's full of my details, but the code is reusable. To run it as your own:

1. **Replace the content.** Jobs, projects and demos come from `KanadraCV/wwwroot/data/*.json`; the hero, meta tags and JSON-LD are in `KanadraCV/Pages/Landing.razor` and `KanadraCV/wwwroot/index.html`; images live in `KanadraCV/wwwroot/images/`. Rewrite `ChatLambda/context/01_profile.txt` and `03_skills.txt`, then run `python3 scripts/gen_context.py` to regenerate the rest.
2. **Deploy the chatbot.** Create a Lambda from `ChatLambda/` (`dotnet lambda deploy-function`, defaults in `aws-lambda-tools-defaults.json`), put it behind an API Gateway HTTP API, and set its `MINIMAX_API_KEY` environment variable (the client speaks the OpenAI-compatible chat format, so switching providers is a small change in `Function.cs`). Change the allowed CORS origin in `ChatLambda/Function.cs` to your domain.
3. **Point the site at it.** Set `ChatApiUrl` in `KanadraCV/wwwroot/appsettings.json`.
4. **Deploy the site.** `Deploy_AWS.yml` publishes to S3 + CloudFront. Edit the `env:` block at the top (bucket, distribution, function name, region) and the `if:` owner check on the deploy job, and add `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` repository secrets.

## License

The **source code** is released under the [MIT License](LICENSE).

The **personal content** is not covered by that license and remains © Kairo Thiessen, all rights reserved. That covers my resume (`KanadraCV/wwwroot/Kairo_Thiessen_Resume.pdf`), photos and screenshots (`KanadraCV/wwwroot/images/`, `og-image.png`, `favicon.png`, `apple-touch-icon.png`), and the biographical and career text in `KanadraCV/wwwroot/data/` and `ChatLambda/context/`. Please don't republish it as your own; replace it when you fork.

Third-party names, logos and branding (for example Materiales del Norte in `KanadraCV/wwwroot/img/demos/mdn/`) belong to their owners and appear only to show work done for them.
