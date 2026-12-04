# ADR 0001: Blazor WebAssembly for the frontend
- Status: Accepted
- Date: 2026-06-27
- Deciders: Kairo Thiessen

## Context

KairoCV is a personal portfolio for a C#/.NET engineer. It needs to:

- be cheap and simple to host (ideally pure static files, no application server to operate),
- support rich interactive content (multiple custom WebGL2/canvas demos and a chat widget),
- be authored primarily in the owner's strongest language (C#), and
- double as a demonstration of the owner's stack rather than a generic JS-framework site.

The realistic options were a JavaScript SPA framework (React/Vue/Svelte), a static-site generator, or Blazor WebAssembly. The interactive demos are written directly against WebGL2/Canvas in hand-written JavaScript regardless of framework, so the framework's main job is routing, layout, component state, and JS interop — not rendering the demos themselves.

## Decision

Use **Blazor WebAssembly (.NET 8)**, compiled to a static SPA and served from S3 + CloudFront.

The C# pages drive layout, routing, and component state; the WebGL2/canvas demos remain hand-written JS modules invoked through Blazor's JS interop (`IJSRuntime`). The output is plain static files, so hosting is just object storage behind a CDN with no server runtime.

## Consequences

### Positive

- **C# end-to-end.** Page logic, models, and the chatbot backend are all C#/.NET, matching the owner's strongest stack and removing context-switching. The site is itself a sample of that stack.
- **No JS-framework churn.** No bundler/transpiler toolchain to maintain and no framework-version treadmill; the build is `dotnet publish`.
- **Static-hostable.** The published output is static assets, enabling the cheap, serverless S3 + CloudFront hosting model and the aggressive framework-asset caching described in `docs/architecture.md` §4.
- **Clean interop boundary.** The demos stay as focused vanilla-JS modules (`EmergentSim.js`, `GraphViz.js`, ...) called from C#, which keeps the high-performance WebGL code unconstrained by the component framework.

### Negative

- **Payload size.** A Blazor WASM app ships the .NET runtime plus app assemblies — multiple MB on first load, far heavier than an equivalent JS SPA. Mitigated by long-lived, SRI-verified caching of `_framework/*` (so repeat visits are cheap), but the cold first paint is the cost of the choice.
- **SEO / link unfurling.** Client-rendered WASM means crawlers and link-preview bots see little in the initial HTML. This is handled in the static shell (`index.html`) with a real title, meta description, Open Graph/Twitter cards, and JSON-LD `Person` data rather than server-side prerendering; richer prerendering would be a larger effort.
- **Mobile not yet supported.** The layout and the heavy WebGL demos target desktop; mobile support is explicitly deferred. WASM payload weight and full-screen GPU work make low-end devices a separate concern.
- **Smaller ecosystem for this use case.** Most front-end component libraries and examples assume JS frameworks, so some UI work is built from scratch — acceptable here given the site's bespoke, hand-built nature.
