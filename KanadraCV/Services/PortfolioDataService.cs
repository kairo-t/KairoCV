using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using KanadraCV.Models;

namespace KanadraCV.Services;

/// <summary>
/// Loads the portfolio's jobs, projects and demos from the static JSON files under
/// wwwroot/data via the app's base <see cref="HttpClient"/>. The in-flight Task is
/// cached (so concurrent callers share one request) for the lifetime of the
/// (scoped, i.e. app-singleton in WASM) service. A failed load returns null —
/// callers render a "content failed to load" state — and is NOT cached, so a
/// later navigation back to the page retries the fetch.
/// </summary>
public class PortfolioDataService
{
    private readonly HttpClient _http;

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true,
        Converters = { new JsonStringEnumConverter() },
    };

    private Task<List<JobExperience>?>? _jobs;
    private Task<List<Project>?>? _projects;
    private Task<List<DemoProduct>?>? _demos;

    public PortfolioDataService(HttpClient http) => _http = http;

    public Task<List<JobExperience>?> GetJobsAsync() =>
        _jobs ??= LoadAsync<JobExperience>("data/jobs.json", () => _jobs = null);

    public Task<List<Project>?> GetProjectsAsync() =>
        _projects ??= LoadAsync<Project>("data/projects.json", () => _projects = null);

    public Task<List<DemoProduct>?> GetDemosAsync() =>
        _demos ??= LoadAsync<DemoProduct>("data/demos.json", () => _demos = null);

    private async Task<List<T>?> LoadAsync<T>(string url, Action evictFromCache)
    {
        try
        {
            return await _http.GetFromJsonAsync<List<T>>(url, JsonOptions) ?? new List<T>();
        }
        catch (Exception ex) when (ex is HttpRequestException or JsonException or TaskCanceledException)
        {
            // Network failure, or the SPA fallback served index.html instead of JSON.
            Console.Error.WriteLine($"PortfolioDataService: failed to load {url}: {ex.Message}");
            evictFromCache();
            return null;
        }
    }
}
