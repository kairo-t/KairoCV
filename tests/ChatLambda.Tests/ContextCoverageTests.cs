using System.Text.Json;
using System.Text.RegularExpressions;

namespace ChatLambda.Tests;

/// <summary>
/// Guards that the chatbot's real context (ChatLambda/context) covers everything the site shows,
/// so adding a demo, project, job or Playground section without updating the context fails CI.
/// The generated files are also checked for drift by gen_context.py in PR_Build_Test.yml.
/// </summary>
public sealed class ContextCoverageTests
{
    private static readonly string RepoRoot = FindRepoRoot();
    private static readonly string Prompt =
        Function.LoadSystemPrompt(Path.Combine(RepoRoot, "ChatLambda", "context"));

    private static string FindRepoRoot()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !File.Exists(Path.Combine(dir.FullName, "KanadraCV.sln")))
            dir = dir.Parent;
        return dir?.FullName ?? throw new InvalidOperationException("Repo root (KanadraCV.sln) not found.");
    }

    private static JsonElement ReadData(string file) =>
        JsonDocument.Parse(File.ReadAllText(Path.Combine(RepoRoot, "KanadraCV", "wwwroot", "data", file))).RootElement;

    public static TheoryData<string> DemoNames() => Strings("demos.json", "name");
    public static TheoryData<string> ProjectTitles() => Strings("projects.json", "title");
    public static TheoryData<string> JobCompanies() => Strings("jobs.json", "company");

    private static TheoryData<string> Strings(string file, string property)
    {
        var data = new TheoryData<string>();
        foreach (var item in ReadData(file).EnumerateArray())
            data.Add(item.GetProperty(property).GetString()!);
        return data;
    }

    [Theory]
    [MemberData(nameof(DemoNames))]
    public void EveryDemo_IsInContext(string name) => Assert.Contains($"### {name} — ", Prompt);

    [Fact]
    public void EveryDemo_HasItsPageLink()
    {
        foreach (var demo in ReadData("demos.json").EnumerateArray())
            Assert.Contains($"https://kanadra.me/{demo.GetProperty("href").GetString()}", Prompt);
    }

    [Theory]
    [MemberData(nameof(ProjectTitles))]
    public void EveryProject_IsInContext(string title) => Assert.Contains($"### {title} — ", Prompt);

    [Theory]
    [MemberData(nameof(JobCompanies))]
    public void EveryJob_IsInContext(string company) => Assert.Contains(company, Prompt);

    [Fact]
    public void EveryPlaygroundSection_IsInContext()
    {
        var razor = File.ReadAllText(Path.Combine(RepoRoot, "KanadraCV", "Pages", "Playground.razor"));
        var sections = Regex.Matches(razor, "<h2>(.+?)</h2>").Select(m => m.Groups[1].Value).ToList();

        Assert.NotEmpty(sections);
        Assert.All(sections, s => Assert.Contains($"- {s}: ", Prompt));
    }

    [Fact]
    public void EveryNavPage_IsLinked()
    {
        var nav = File.ReadAllText(Path.Combine(RepoRoot, "KanadraCV", "Layout", "NavMenu.razor"));
        var routes = Regex.Matches(nav, "ActiveClass\\(\"([a-z-]+)\"\\)").Select(m => m.Groups[1].Value).Distinct().ToList();

        Assert.NotEmpty(routes);
        Assert.All(routes, r => Assert.Contains($"https://kanadra.me/{r} ", Prompt));
    }
}
