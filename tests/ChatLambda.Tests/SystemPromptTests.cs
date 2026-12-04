namespace ChatLambda.Tests;

/// <summary>
/// Tests for <see cref="Function.LoadSystemPrompt(string)"/> — the context/*.txt
/// concatenation that assembles the AI's knowledge from files.
/// </summary>
public sealed class SystemPromptTests : IDisposable
{
    private readonly string _dir;

    public SystemPromptTests()
    {
        _dir = Path.Combine(Path.GetTempPath(), "chatlambda-tests-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(_dir);
    }

    public void Dispose()
    {
        if (Directory.Exists(_dir))
            Directory.Delete(_dir, recursive: true);
    }

    [Fact]
    public void MissingDirectory_ReturnsDefaultPrompt()
    {
        var missing = Path.Combine(_dir, "does-not-exist");

        var prompt = Function.LoadSystemPrompt(missing);

        Assert.Equal("You are an AI assistant on a developer portfolio site.", prompt);
    }

    [Fact]
    public void MultipleFiles_ConcatenatedInNameOrderSeparatedByBlankLine()
    {
        File.WriteAllText(Path.Combine(_dir, "02-projects.txt"), "PROJECTS");
        File.WriteAllText(Path.Combine(_dir, "01-resume.txt"), "RESUME");

        var prompt = Function.LoadSystemPrompt(_dir);

        // Ordered by filename: 01 before 02, joined by a blank line.
        Assert.Equal("RESUME\n\nPROJECTS", prompt);
    }

    [Fact]
    public void WhitespaceOnlyFiles_AreSkipped()
    {
        File.WriteAllText(Path.Combine(_dir, "01-a.txt"), "REAL CONTENT");
        File.WriteAllText(Path.Combine(_dir, "02-blank.txt"), "   \n  ");

        var prompt = Function.LoadSystemPrompt(_dir);

        Assert.Equal("REAL CONTENT", prompt);
    }

    [Fact]
    public void NonTxtFiles_AreIgnored()
    {
        File.WriteAllText(Path.Combine(_dir, "01-keep.txt"), "KEEP");
        File.WriteAllText(Path.Combine(_dir, "notes.md"), "IGNORE ME");

        var prompt = Function.LoadSystemPrompt(_dir);

        Assert.Equal("KEEP", prompt);
    }
}
