using System.Text.Json;

namespace KanadraCV.Demos.MediScribe;

/// <summary>
/// Plays the part of MediScribe's ChatController.GetServerResponse() and of the OpenAI Chat
/// Completions API as they behaved in July 2023. Deterministic: the same session always gets the
/// same reply, so every failure can be reproduced on purpose. The "model" is a hand-written stand-in
/// (see <see cref="Scribe"/>); the request, limits, errors and the controller's handling are the
/// original's.
/// </summary>
public static class Simulator
{
    public const string Model = "gpt-3.5-turbo-16k";

    /// <summary>gpt-3.5-turbo-16k's context window, as its 2023 error messages gave it.</summary>
    public const int ContextTokens = 16_385;

    /// <summary>What the original asked for on every request, whatever the conversation's length.</summary>
    public const int MaxTokens = 12_288;

    /// <summary>What was left for the instructions and the whole conversation.</summary>
    public const int PromptBudget = ContextTokens - MaxTokens;

    // July 2023 list prices for gpt-3.5-turbo-16k, USD per 1K tokens.
    public const decimal InputPer1K = 0.003m;
    public const decimal OutputPer1K = 0.004m;

    /// <summary>
    /// The original's _personality field, byte for byte: sentences concatenated without spaces,
    /// sent as part of the user message (there was no system message), ending with the greeting.
    /// </summary>
    public const string Personality = "" +
        "You are an AI assistant named MediScribe that helps doctors create documentation about patients." +
        "You are designed to create medical records only for now." +
        "Confirm with them once you think you have enough details to create a valid medical record." +
        "You must have at the very least this information: Name, Age, Gender, Reason for visit, Recommended treatment." +
        "Ask general questions about the patient if you feel the doctor has not provided the information." +
        "Other things to ask for in apropriate cases are: " +
        "current medications, medical history, Family history, treatment history, medical directives, lab results, consent forms, progress notes or financial information.\n" +
        "MediScribe: Hello, I am MediScribe, an AI designed to help you with your medical documentation, for now I can only create medical records, can you provide me with your name?\n";

    /// <summary>The first bubble, rendered by HomeController.Index. It is never stored in the session.</summary>
    public const string Greeting = "MediScribe: Hello, I am MediScribe, an AI designed to help you with your medical documentation, for now I can only create medical records, can you provide me with your name?";

    /// <summary>The original's Message model, as stored in the session.</summary>
    public sealed record Message(string Content, DateTime Timestamp, bool IsSender);

    /// <summary>The usual rough estimate: about four characters per token.</summary>
    public static int Tokens(string text) => (text.Length + 3) / 4;

    /// <summary>The transcript exactly as GetServerResponse built it from the session.</summary>
    public static string BuildTranscript(IEnumerable<Message> messages) =>
        string.Concat(messages.Select(a => a.IsSender ? a.Content + "\n" : "Mediscribe: " + a.Content + "\n"));

    /// <summary>Prompt tokens for a session: personality + transcript, plus message framing.</summary>
    public static int PromptTokens(IEnumerable<Message> messages) => Tokens(Personality + BuildTranscript(messages)) + 7;

    private static readonly JsonSerializerOptions Indented = new() { WriteIndented = true };

    /// <summary>
    /// The request body, serialized by System.Text.Json like the original (so ' becomes \u0027),
    /// only indented here for reading.
    /// </summary>
    public static string RequestJson(IEnumerable<Message> messages) => JsonSerializer.Serialize(new
    {
        model = Model,
        messages = new[] { new { role = "user", content = Personality + BuildTranscript(messages) } },
        max_tokens = MaxTokens,
    }, Indented);

    public enum Outcome { Reply, Record, Invented, BothSides, Empty }

    public sealed record LogLine(string Kind, string Text);

    public sealed record TurnResult(
        string Reply, Outcome Outcome, int PromptTokens, int CompletionTokens, decimal Cost,
        double Seconds, List<LogLine> Log, string RequestJson, IReadOnlyList<string> Invented);

    /// <summary>Runs GetServerResponse() against a snapshot of the session.</summary>
    public static TurnResult Respond(IReadOnlyList<Message> session)
    {
        var log = new List<LogLine>();
        var promptTokens = PromptTokens(session);
        var json = RequestJson(session);
        log.Add(new("req", $"POST api.openai.com/v1/chat/completions  model={Model}  messages=[1]  ≈{promptTokens:N0} prompt + {MaxTokens:N0} max_tokens"));

        if (promptTokens + MaxTokens > ContextTokens)
        {
            // The real 2023 error text. CallOpenAI printed the status code to a console nobody
            // saw and returned "", which the controller stored and rendered as a reply.
            log.Add(new("err", $"400 Bad Request  context_length_exceeded: This model's maximum context length is {ContextTokens} tokens. "
                             + $"However, you requested {promptTokens + MaxTokens} tokens ({promptTokens} in the messages, {MaxTokens} in the completion). "
                             + "Please reduce the length of the messages or completion."));
            log.Add(new("note", "Console.WriteLine(\"Error: BadRequest\"); return string.Empty;"));
            log.Add(new("write", "Session: an empty MediScribe message is stored, and the page shows an empty bubble."));
            return new("", Outcome.Empty, promptTokens, 0, 0, 0.5, log, json, []);
        }

        var (reply, outcome, invented) = Scribe.Reply(session);
        var completionTokens = Tokens(reply);
        var seconds = 0.8 + promptTokens / 2500.0 + completionTokens / 60.0;
        var cost = promptTokens / 1000m * InputPer1K + completionTokens / 1000m * OutputPer1K;
        log.Add(new("ok", $"200 OK  finish_reason=\"stop\"  {completionTokens:N0} completion tokens  {seconds:0.0}s  ${cost:0.0000}"));

        switch (outcome)
        {
            case Outcome.Invented:
                log.Add(new("warn", $"Never mentioned by the doctor: {string.Join(", ", invented)}. The prompt said to ask; the doctor said to fill it in."));
                break;
            case Outcome.BothSides:
                log.Add(new("warn", "The reply contains a \"User:\" line the doctor never wrote. It is now in the session like anything the doctor typed."));
                break;
            case Outcome.Record:
                log.Add(new("note", "The record exists only as text in a chat bubble: no save, no export, no structured copy."));
                break;
        }
        log.Add(new("write", $"Session: MediScribe message stored ({reply.Length:N0} chars)."));
        return new(reply, outcome, promptTokens, completionTokens, cost, seconds, log, json, invented);
    }
}
