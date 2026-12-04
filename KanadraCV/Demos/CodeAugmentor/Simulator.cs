namespace KanadraCV.Demos.CodeAugmentor;

/// <summary>
/// Plays the part of the OpenAI Chat Completions API as it behaved in July 2023, and of
/// CodeAugmentor's own handling of the reply. Deterministic: the same engine, prompt and file
/// always produce the same outcome, so every failure can be reproduced on purpose.
/// </summary>
public static class Simulator
{
    /// <summary>A model family: context window and July 2023 list prices (USD per 1K tokens).</summary>
    public sealed record Engine(string Family, int ContextTokens, decimal InputPer1K, decimal OutputPer1K, int TokensPerSecond);

    private static readonly Engine Gpt35 = new("gpt-3.5-turbo", 4_096, 0.0015m, 0.002m, 70);
    private static readonly Engine Gpt35_16K = new("gpt-3.5-turbo-16k", 16_384, 0.003m, 0.004m, 70);
    private static readonly Engine Gpt4 = new("gpt-4", 8_192, 0.03m, 0.06m, 20);
    private static readonly Engine Gpt4_32K = new("gpt-4-32k", 32_768, 0.06m, 0.12m, 20);

    /// <summary>
    /// What GET /v1/models returned for a typical account in July 2023. The original filled its
    /// Engine box straight from this list, sorted, chat models or not.
    /// </summary>
    public static readonly string[] ModelList =
    [
        "ada", "babbage", "curie", "davinci",
        "gpt-3.5-turbo", "gpt-3.5-turbo-0301", "gpt-3.5-turbo-0613", "gpt-3.5-turbo-16k", "gpt-3.5-turbo-16k-0613",
        "gpt-4", "gpt-4-0314", "gpt-4-0613", "gpt-4-32k",
        "text-davinci-003", "text-embedding-ada-002", "whisper-1",
    ];

    public static Engine? EngineFor(string model) => model switch
    {
        _ when model.StartsWith("gpt-3.5-turbo-16k") => Gpt35_16K,
        _ when model.StartsWith("gpt-3.5-turbo") => Gpt35,
        _ when model.StartsWith("gpt-4-32k") => Gpt4_32K,
        _ when model.StartsWith("gpt-4") => Gpt4,
        _ => null, // not a chat model
    };

    /// <summary>The suffix CodeAugmentor appended to every prompt.</summary>
    public const string Suffix = "Respond only with the code and do not skip writing any code, this will directly overwrite my file.";

    /// <summary>The prompt exactly as the original built it: file, then instruction, then suffix.</summary>
    public static string BuildPrompt(string fileContent, string instruction) => $"{fileContent}\n{instruction}\n{Suffix}";

    /// <summary>The usual rough estimate: about four characters per token.</summary>
    public static int Tokens(string text) => (text.Length + 3) / 4;

    public enum Outcome { Changed, Unchanged, Wiped, Truncated, Elided, Corrupted }

    public sealed record LogLine(string Kind, string Text);

    public sealed record FileResult(
        string Path, Outcome Outcome, string Written, int PromptTokens, int CompletionTokens,
        decimal Cost, double SimulatedSeconds, List<LogLine> Log);

    /// <summary>Runs one file through the 2023 pipeline.</summary>
    public static FileResult Run(string path, string current, string instruction, string templateKey, string apiKey, string model)
    {
        var log = new List<LogLine>();
        var prompt = BuildPrompt(current, instruction);
        var promptTokens = Tokens(prompt) + 7; // + message framing
        log.Add(new("req", $"POST /v1/chat/completions  model={model}  messages=[1]  ≈{promptTokens:N0} prompt tokens"));

        // Any error: CallOpenAI printed the status to a console nobody saw and returned "",
        // and the caller wrote "" over the file.
        FileResult Fail(string status, string error, double seconds = 0.4)
        {
            log.Add(new("err", $"{status}  {error}"));
            log.Add(new("note", "CallOpenAI() returns string.Empty on any error status."));
            log.Add(new("write", $"File.WriteAllText(\"{path}\", \"\")  →  0 bytes"));
            return new(path, Outcome.Wiped, "", 0, 0, 0, seconds, log);
        }

        if (!apiKey.StartsWith("sk-") || apiKey.Length < 12)
            return Fail("401 Unauthorized", "invalid_api_key: Incorrect API key provided.");

        var engine = EngineFor(model);
        if (engine is null)
            return Fail("404 Not Found", "This is not a chat model and thus not supported in the v1/chat/completions endpoint.");

        if (promptTokens > engine.ContextTokens)
            return Fail("400 Bad Request",
                $"context_length_exceeded: This model's maximum context length is {engine.ContextTokens:N0} tokens. However, your messages resulted in {promptTokens:N0} tokens.");

        // The canned replies were written against the original files (the page restores them
        // before a run if needed), so the reply is the same whether or not it was applied before.
        var ideal = SampleProject.IdealResponse(templateKey, path);

        string body;
        Outcome outcome;
        string finish = "stop";
        var room = engine.ContextTokens - promptTokens;
        var idealTokens = Tokens(ideal);

        if (idealTokens > room)
        {
            // The reply hit the context window: finish_reason "length", code cut mid-line.
            // The original never looked at finish_reason.
            body = ideal[..Math.Min(ideal.Length, room * 4)];
            outcome = Outcome.Truncated;
            finish = "length";
        }
        else if (engine == Gpt35_16K && idealTokens > 2_000 && path == "Data/SeedData.cs")
        {
            // gpt-3.5 on a long, repetitive file: writes a few entries, then "the rest is the same".
            var header = SampleProject.SeedHeader(templateKey == "docs");
            var shown = string.Join("\n", Enumerable.Range(1, 6).Select(SampleProject.SeedLine));
            body = $"{header}\n{shown}\n        // ... rest of the items remain the same\n{SampleProject.SeedFooter}\n";
            outcome = Outcome.Elided;
        }
        else
        {
            body = ideal;
            outcome = ideal == current ? Outcome.Unchanged : Outcome.Changed;
        }

        // How the reply was wrapped. gpt-3.5 sometimes chatted around the code block on the
        // controller, which defeats the original's "starts and ends with ```" check.
        string response;
        var chatty = engine == Gpt35 && path == "Controllers/TodoController.cs";
        if (chatty)
        {
            response = "Sure! Here's the updated code:\n\n```csharp\n" + body.TrimEnd('\n') + "\n```\n\n"
                     + "Let me know if you need any further modifications!";
            if (outcome != Outcome.Truncated) outcome = Outcome.Corrupted;
        }
        else if (finish == "length")
        {
            response = "```csharp\n" + body; // never got to write the closing fence
        }
        else
        {
            response = "```csharp\n" + body.TrimEnd('\n') + "\n```";
        }

        var completionTokens = Tokens(response);
        var seconds = 1.2 + (double)completionTokens / engine.TokensPerSecond;
        var cost = promptTokens / 1000m * engine.InputPer1K + completionTokens / 1000m * engine.OutputPer1K;
        log.Add(new("ok", $"200 OK  finish_reason=\"{finish}\"  {completionTokens:N0} completion tokens  {seconds:N0}s  ${cost:0.0000}"));

        string written;
        if (response.StartsWith("```") && response.EndsWith("```"))
        {
            var lines = response.Split(["\r\n", "\r", "\n"], StringSplitOptions.None);
            written = string.Join("\n", lines.Skip(1).Take(lines.Length - 2)) + "\n";
            log.Add(new("note", "Reply starts and ends with ``` → first and last lines stripped."));
        }
        else
        {
            written = response;
            log.Add(new("warn", chatty
                ? "Reply doesn't start with ``` (the model said \"Sure!\" first) → written as-is, prose and all."
                : "Reply doesn't end with ``` (it was cut off) → written as-is, fence and all."));
        }

        if (outcome == Outcome.Truncated) log.Add(new("warn", "finish_reason \"length\" was never checked: the file ends mid-line."));
        if (outcome == Outcome.Elided) log.Add(new("warn", "\"Do not skip writing any code\" wasn't enough: the model elided most of the file."));

        log.Add(new("write", $"File.WriteAllText(\"{path}\", …)  →  {written.Length:N0} bytes"));
        return new(path, outcome, written, promptTokens, completionTokens, cost, seconds, log);
    }

    /// <summary>
    /// Finds the template a free-typed prompt is closest to, by keyword. The demo has canned
    /// responses only for its three templates.
    /// </summary>
    public static SampleProject.Template? MatchTemplate(string prompt)
    {
        var exact = SampleProject.Templates.FirstOrDefault(t => t.Prompt.Trim() == prompt.Trim());
        if (exact is not null) return exact;
        var lower = prompt.ToLowerInvariant();
        return SampleProject.Templates
            .Select(t => (t, hits: t.Keywords.Count(lower.Contains)))
            .Where(x => x.hits > 0)
            .OrderByDescending(x => x.hits)
            .Select(x => x.t)
            .FirstOrDefault();
    }
}
