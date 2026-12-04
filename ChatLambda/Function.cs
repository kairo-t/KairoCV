using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using System.Runtime.CompilerServices;
using Amazon.Lambda.APIGatewayEvents;
using Amazon.Lambda.Core;

[assembly: LambdaSerializer(typeof(Amazon.Lambda.Serialization.SystemTextJson.DefaultLambdaJsonSerializer))]
[assembly: InternalsVisibleTo("ChatLambda.Tests")]

namespace ChatLambda;

public class Function
{
    // Test seam: the upstream HttpClient is swappable so tests can inject a fake
    // HttpMessageHandler and exercise the success/failure paths without network access.
    // The 20s timeout stays below the Lambda/API Gateway limits so an upstream stall
    // surfaces as a controlled 504 instead of a platform-level timeout without CORS headers.
    internal static HttpClient _http = new() { Timeout = TimeSpan.FromSeconds(20) };

    private const string ChatCompletionsUrl = "https://api.minimax.io/v1/chat/completions";
    private const string DefaultModel = "MiniMax-M3";

    // Loaded once per Lambda instance from the context/ folder.
    // Add or edit .txt files in ChatLambda/context/ to change the AI's knowledge without touching code.
    private static readonly string SystemPrompt = LoadSystemPrompt();

    private static string LoadSystemPrompt() =>
        LoadSystemPrompt(Path.Combine(AppContext.BaseDirectory, "context"));

    // Concatenates every non-empty context/*.txt file (ordered) into one system prompt.
    // Exposed as an internal overload taking the directory so it is unit-testable.
    internal static string LoadSystemPrompt(string contextDir)
    {
        if (!Directory.Exists(contextDir))
            return "You are an AI assistant on a developer portfolio site.";

        var files = Directory.GetFiles(contextDir, "*.txt").Order();
        return string.Join("\n\n", files.Select(File.ReadAllText).Where(t => !string.IsNullOrWhiteSpace(t)));
    }

    public async Task<APIGatewayHttpApiV2ProxyResponse> FunctionHandler(
        APIGatewayHttpApiV2ProxyRequest request,
        ILambdaContext context)
    {
        // Allow localhost origins for local development; restrict to production domain otherwise.
        request.Headers.TryGetValue("origin", out var requestOrigin);
        var allowedOrigin = IsLocalhostOrigin(requestOrigin)
            ? requestOrigin!
            : "https://kanadra.me";

        var corsHeaders = new Dictionary<string, string>
        {
            { "Access-Control-Allow-Origin", allowedOrigin },
            { "Access-Control-Allow-Headers", "Content-Type" },
            { "Access-Control-Allow-Methods", "POST, OPTIONS" },
            { "Content-Type", "application/json" }
        };

        // Handle CORS preflight
        if (request.RequestContext.Http.Method.Equals("OPTIONS", StringComparison.OrdinalIgnoreCase))
        {
            return new APIGatewayHttpApiV2ProxyResponse { StatusCode = 204, Headers = corsHeaders };
        }

        try
        {
            ChatRequest? body;
            try
            {
                body = JsonSerializer.Deserialize<ChatRequest>(request.Body ?? "{}");
            }
            catch (JsonException)
            {
                return ErrorResponse(400, "Malformed JSON body.", corsHeaders);
            }

            if (body is null || string.IsNullOrWhiteSpace(body.Message))
            {
                return ErrorResponse(400, "Missing message.", corsHeaders);
            }

            // Cap message length server-side to limit token/cost abuse (CORS alone won't stop a direct call).
            const int maxMessageLength = 2000;
            if (body.Message.Length > maxMessageLength)
            {
                return ErrorResponse(400, "Message too long.", corsHeaders);
            }

            var apiKey = Environment.GetEnvironmentVariable("MINIMAX_API_KEY");
            if (string.IsNullOrWhiteSpace(apiKey))
            {
                context.Logger.LogError("MINIMAX_API_KEY environment variable is not set.");
                return ErrorResponse(500, "Service misconfigured.", corsHeaders);
            }

            // Build message list: system + history + new user message
            var messages = new List<ChatMessage>
            {
                new("system", SystemPrompt)
            };

            if (body.History is { Count: > 0 })
            {
                // Only genuine conversation roles may be replayed: a direct caller could
                // otherwise append its own "system" messages after the real system prompt.
                if (body.History.Any(h => h.Role is not ("user" or "assistant")))
                {
                    return ErrorResponse(400, "Invalid history role.", corsHeaders);
                }

                // Cap history to the last 10 exchanges AND bound each entry's length, so a direct
                // caller can't bypass the per-message cap above by stuffing huge history items.
                var trimmed = body.History
                    .Where(h => !string.IsNullOrWhiteSpace(h.Content))
                    .TakeLast(10)
                    .Select(h => new ChatMessage(
                        h.Role,
                        h.Content.Length > maxMessageLength ? h.Content[..maxMessageLength] : h.Content));
                messages.AddRange(trimmed);
            }

            messages.Add(new ChatMessage("user", body.Message));

            var payload = new
            {
                model = Environment.GetEnvironmentVariable("MINIMAX_MODEL") ?? DefaultModel,
                messages,
                // MiniMax M-series are reasoning models: hidden thinking counts against
                // max_tokens, so this must be well above the visible reply length.
                max_tokens = 2048,
                temperature = 0.7
            };

            var json = JsonSerializer.Serialize(payload, new JsonSerializerOptions
            {
                PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower
            });

            using var httpRequest = new HttpRequestMessage(HttpMethod.Post, ChatCompletionsUrl);
            httpRequest.Headers.Authorization = new AuthenticationHeaderValue("Bearer", apiKey);
            httpRequest.Content = new StringContent(json, Encoding.UTF8, "application/json");

            var httpResponse = await _http.SendAsync(httpRequest);
            var responseBody = await httpResponse.Content.ReadAsStringAsync();

            if (!httpResponse.IsSuccessStatusCode)
            {
                context.Logger.LogError($"MiniMax error {httpResponse.StatusCode}: {responseBody}");
                return ErrorResponse(502, "Failed to reach AI service.", corsHeaders);
            }

            using var doc = JsonDocument.Parse(responseBody);
            var rawReply = doc.RootElement
                .GetProperty("choices")[0]
                .GetProperty("message")
                .GetProperty("content")
                .GetString() ?? "";

            // MiniMax reasoning models may inline their chain-of-thought as <think>…</think>
            // blocks in the content; visitors should only ever see the final answer.
            var reply = Regex.Replace(rawReply, "<think>.*?</think>", "", RegexOptions.Singleline).Trim();
            if (reply.Length == 0)
            {
                reply = "Sorry, I couldn't generate a response.";
            }

            var responseJson = JsonSerializer.Serialize(new { reply });
            return new APIGatewayHttpApiV2ProxyResponse
            {
                StatusCode = 200,
                Headers = corsHeaders,
                Body = responseJson
            };
        }
        catch (TaskCanceledException)
        {
            context.Logger.LogError("Upstream AI request timed out.");
            return ErrorResponse(504, "AI service timed out.", corsHeaders);
        }
        catch (Exception ex)
        {
            context.Logger.LogError($"Unhandled exception: {ex}");
            return ErrorResponse(500, "An unexpected error occurred.", corsHeaders);
        }
    }

    // A permissive prefix match ("http://localhost…") would also admit hosts like
    // localhost.evil.com — parse the origin and require the exact loopback host.
    private static bool IsLocalhostOrigin(string? origin)
    {
        if (string.IsNullOrEmpty(origin) || !Uri.TryCreate(origin, UriKind.Absolute, out var uri))
            return false;

        return (uri.Scheme is "http" or "https") && uri.Host is "localhost" or "127.0.0.1";
    }

    private static APIGatewayHttpApiV2ProxyResponse ErrorResponse(
        int statusCode, string message, Dictionary<string, string> headers)
    {
        return new APIGatewayHttpApiV2ProxyResponse
        {
            StatusCode = statusCode,
            Headers = headers,
            Body = JsonSerializer.Serialize(new { error = message })
        };
    }
}

public record ChatRequest(
    [property: JsonPropertyName("message")] string Message,
    [property: JsonPropertyName("history")] List<HistoryMessage>? History
);

public record HistoryMessage(
    [property: JsonPropertyName("role")] string Role,
    [property: JsonPropertyName("content")] string Content
);

public record ChatMessage(string Role, string Content);
