namespace KanadraCV.Demos.ApplyRaven;

// The real app's ApplicationStatus, same order and values.
public enum AppStatus { None = 0, Applied = 1, Interviewing = 2, Rejected = 3, Offer = 4 }

public enum CvSection { Summary, TechnicalSkills, BulletPoints, KeyAchievements }

/// <summary>How a stretch claim fails the truth check when nothing in the profile backs it.</summary>
public enum ClaimKind
{
    /// <summary>"Unsupported claim: “…”" — a sentence with no evidence.</summary>
    Unsupported,
    /// <summary>"“X” does not appear in your profile data" — a skill or tool name.</summary>
    Entity,
    /// <summary>"Not fully confirmed by your profile: “…”" — plausible; becomes a yes/no question.</summary>
    NeedsConfirmation,
    /// <summary>"Contradicts your data: “…”" — the profile says otherwise.</summary>
    Contradicted,
}

/// <summary>One fact in the profile's fact bank. Keys are the capabilities it proves.</summary>
public sealed record Fact(string Text, string[] Keys, bool FromAnswer = false);

public sealed class ProfileJob
{
    public required string Title { get; init; }
    public required string Company { get; init; }
    public required string Dates { get; init; }
    public List<Fact> Facts { get; init; } = [];
}

public sealed class Profile
{
    public required string Name { get; init; }
    public required string Headline { get; init; }
    public required string Email { get; init; }
    public required string Location { get; init; }
    public List<ProfileJob> Jobs { get; init; } = [];
    public List<(string Name, string Key)> Skills { get; init; } = [];

    public IEnumerable<Fact> AllFacts => Jobs.SelectMany(j => j.Facts);

    public bool Covers(string key) =>
        Skills.Any(s => s.Key == key) || AllFacts.Any(f => f.Keys.Contains(key));

    /// <summary>The first fact (or skill) that proves <paramref name="key"/>, for the truth-check evidence column.</summary>
    public string? Evidence(string key) =>
        AllFacts.FirstOrDefault(f => f.Keys.Contains(key))?.Text
        ?? Skills.Where(s => s.Key == key).Select(s => $"Skill: {s.Name}").FirstOrDefault();
}

/// <summary>A requirement read out of a job description. Uncovered ones become gap questions.</summary>
public sealed record Requirement(string Key, string Label, int Weight, string Question);

/// <summary>
/// A line the stand-in model writes that goes beyond the profile, the way a real model reaches for the job
/// description. <see cref="Key"/> is what would back it; null means nothing can (a contradiction).
/// <see cref="Job"/> picks the experience entry for bullet claims.
/// </summary>
public sealed record StretchClaim(CvSection Section, string Text, ClaimKind Kind, string? Key, int Job = 0);

public sealed class Posting
{
    public required int Id { get; init; }
    public required string Title { get; init; }
    public required string Company { get; init; }
    public required string Location { get; init; }
    public required string Source { get; init; }       // Adzuna, Jooble, Greenhouse, Lever, Ashby
    public required string Url { get; init; }
    public required string Salary { get; init; }
    public required string Posted { get; init; }
    public bool Remote { get; init; }
    public required string Description { get; init; }
    public required string Pitch { get; init; }        // the summary's tailored sentence
    public List<Requirement> Requirements { get; init; } = [];
    public List<StretchClaim> Stretches { get; init; } = [];
}

public sealed class Question
{
    public required int Id { get; init; }
    public required string Text { get; init; }
    public required string Key { get; init; }
    /// <summary>A yes/no check on a CV line, raised by the truth check rather than by the job description.</summary>
    public StretchClaim? Claim { get; init; }
    public string Draft { get; set; } = "";
    public bool IsClaimCheck => Claim is not null;
}

/// <summary>One line of the generated CV with its truth-check verdict.</summary>
public sealed class CvLine
{
    public required CvSection Section { get; init; }
    public required string Text { get; set; }
    public int Job { get; init; }
    /// <summary>The stretch it came from, or null for a line written straight from a fact.</summary>
    public StretchClaim? Stretch { get; init; }
    public string? Evidence { get; set; }
    public string? Issue { get; set; }
}

public sealed class Vacancy
{
    public required Posting Posting { get; init; }
    public AppStatus Status { get; set; }
    public DateTime? StatusUpdated { get; set; }
    public bool Processing { get; set; }
    public int Score { get; set; }
    public List<Question> Questions { get; } = [];
    /// <summary>Claims the user said are not true: never written again.</summary>
    public HashSet<string> Rejected { get; } = [];
    public List<CvLine>? Cv { get; set; }
    public DateTime Saved { get; init; } = DateTime.Now;
    /// <summary>How many gap questions the analysis asked, so the questions step stays (as done) once they are answered.</summary>
    public int TotalQuestions { get; set; }

    public bool Flagged => Cv?.Any(l => l.Issue is not null) ?? false;
    public int FlaggedSections => Cv?.Where(l => l.Issue is not null).Select(l => l.Section).Distinct().Count() ?? 0;
}

public static class FitTier
{
    public static string Label(int score) => score switch
    {
        >= 80 => "Perfect candidate",
        >= 60 => "High match",
        >= 40 => "Medium match",
        >= 20 => "Low match",
        _ => "Poor fit",
    };

    public static string Tone(int score) => score switch
    {
        >= 80 => "perfect",
        >= 60 => "high",
        >= 40 => "mid",
        >= 20 => "low",
        _ => "poor",
    };

    public static string Meaning(int score) => score switch
    {
        >= 80 => "your experience covers every key requirement at the level the role needs",
        >= 60 => "most requirements are covered by comparable experience, with only minor gaps",
        >= 40 => "about half of the requirements are covered, with clear gaps",
        >= 20 => "some relevant overlap, but most requirements or the required level are missing",
        _ => "your experience barely overlaps with this role",
    };
}

public static class SectionInfo
{
    public static string Title(CvSection s) => s switch
    {
        CvSection.Summary => "Career summary",
        CvSection.TechnicalSkills => "Skills",
        CvSection.BulletPoints => "Experience bullets",
        CvSection.KeyAchievements => "Key achievements",
        _ => s.ToString(),
    };

    public static readonly CvSection[] All =
        [CvSection.Summary, CvSection.TechnicalSkills, CvSection.BulletPoints, CvSection.KeyAchievements];
}
