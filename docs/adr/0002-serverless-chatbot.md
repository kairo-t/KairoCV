# ADR 0002: Serverless chatbot (API Gateway → C# Lambda → OpenAI)
- Status: Accepted
- Date: 2026-06-27
- Deciders: Kairo Thiessen
- Update (2026-07-01): the LLM provider was switched from OpenAI `gpt-4o-mini` to MiniMax `MiniMax-M3` via MiniMax's OpenAI-compatible API — the contained one-file change anticipated under "Vendor coupling" below. The architecture and every other consequence in this ADR are unchanged; current details live in `docs/architecture.md` §5.

## Context

The portfolio includes a chat widget that answers visitor questions about Kairo's background. This requires a backend, because the OpenAI API key must never be exposed to the browser. The frontend is a static Blazor WASM SPA (see ADR 0001) with no application server, so the backend should:

- keep the API key server-side,
- cost effectively nothing at idle (traffic is sporadic portfolio visits),
- stay in the owner's C#/.NET stack, and
- have a small, well-defined surface (one request: "answer this message given prior turns").

The knowledge the bot needs is small — a profile, an experience summary, and a skills list — and changes occasionally, by hand.

## Decision

Implement the backend as a **single stateless C# Lambda (.NET 8) behind an API Gateway HTTP API**, which calls **OpenAI `gpt-4o-mini`** and returns the reply.

The system prompt is **assembled from files**: on cold start the Lambda concatenates every `*.txt` in `ChatLambda/context/` (sorted) into one system prompt (`LoadSystemPrompt()`), and the `.csproj` ships that folder with the deployment package. Updating the bot's knowledge is editing a text file, not changing code. Request shape is `{ message, history }`; the Lambda trims history (last 10 turns, each truncated), prepends the system prompt, calls OpenAI with a bounded `max_tokens`, and returns `{ reply }`. See `docs/architecture.md` §5 for the full request/response contract.

## Consequences

### Positive

- **Secret stays server-side.** The OpenAI key lives in a Lambda environment variable, never in the client bundle.
- **Scales to zero.** No idle cost and no server to operate; the function runs only when someone chats.
- **Same stack.** C#/.NET backend matches the rest of the project (ADR 0001).
- **Editable knowledge.** "Context as files" means non-code edits to `context/*.txt` change the assistant's answers, keeping the knowledge base approachable.
- **Small, testable surface.** A single handler with clear branches (preflight → 204, empty body → 400, over-length → 400, OpenAI failure → 502) is straightforward to reason about and to test.

### Negative

- **Context-stuffing, not RAG — stated honestly.** The full profile is prepended to *every* request; there is no embedding, retrieval, or citation of the specific source role/project. This is fine at the current corpus size, but it must not be marketed as retrieval-augmented generation. Every request also pays for the full context tokens. Building real RAG (chunk + embed + retrieve top-k + cite) is a possible future improvement.
- **Public, unthrottled endpoint — a known cost-abuse risk.** The endpoint is unauthenticated, and CORS headers do not stop a direct `curl`. The handler includes application-layer guards (2,000-char message cap, 10-entry history cap with per-entry truncation, and a `max_tokens` ceiling), but it has **no rate limiting or billing alarm yet**. Adding an API Gateway usage-plan throttle and a CloudWatch billing alarm is the planned fix. This gap is documented deliberately rather than left implicit.
- **Cold starts.** A .NET Lambda has cold-start latency on the first request after idle; acceptable for a low-traffic portfolio chat, but a real characteristic of the choice.
- **Vendor coupling.** The handler is written against OpenAI's chat-completions shape and model name (`gpt-4o-mini`). Swapping providers/models is a contained change in one file, but it is not abstracted today.
