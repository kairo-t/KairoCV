using System.Text.RegularExpressions;

namespace KanadraCV.Demos.ApplyRaven;

/// <summary>
/// A deterministic stand-in for Apply Raven's server: fit scoring, gap questions, CV generation and the
/// truth check. The real app asks an LLM for each of these; here the requirements and the model's
/// over-reaching lines are authored per posting (SampleData), and the checker compares every line with
/// the profile's fact bank, worded as the real verifier words its issues.
/// </summary>
public sealed partial class Engine
{
    public Profile Profile { get; } = SampleData.NewProfile();
    public List<Posting> Postings { get; } = SampleData.NewPostings();
    public List<Vacancy> Vacancies { get; } = [];

    private int _nextQuestionId = 1;

    public Engine()
    {
        // Start like an account a few days in: one application sent with a clean CV, one waiting on questions.
        var sent = Save(Postings.First(p => p.Id == 2), DateTime.Now.AddDays(-6));
        Ready(sent);
        foreach (var q in sent.Questions.ToList()) Dismiss(sent, q);
        Generate(sent, SectionInfo.All);
        foreach (var line in sent.Cv!.Where(l => l.Issue is not null).ToList()) RemoveLine(sent, line);
        foreach (var q in sent.Questions.Where(q => q.IsClaimCheck).ToList()) RejectClaim(sent, q);
        sent.Status = AppStatus.Applied;
        sent.StatusUpdated = DateTime.Now.AddDays(-5);

        Ready(Save(Postings.First(p => p.Id == 1), DateTime.Now.AddDays(-1)));
    }

    // ── Scoring ────────────────────────────────────────────────────────────────────

    public int Score(Posting p)
    {
        var total = p.Requirements.Sum(r => r.Weight);
        var covered = p.Requirements.Where(r => Profile.Covers(r.Key)).Sum(r => r.Weight);
        return total == 0 ? 0 : (int)Math.Round(100.0 * covered / total);
    }

    public IEnumerable<Requirement> Matched(Posting p) => p.Requirements.Where(r => Profile.Covers(r.Key));
    public IEnumerable<Requirement> Gaps(Posting p) => p.Requirements.Where(r => !Profile.Covers(r.Key));

    private void Rescore()
    {
        foreach (var v in Vacancies) v.Score = Score(v.Posting);
    }

    // ── Saving and processing ──────────────────────────────────────────────────────

    public Vacancy? Find(Posting p) => Vacancies.FirstOrDefault(v => v.Posting == p);

    public Vacancy Save(Posting p, DateTime? when = null)
    {
        var existing = Find(p);
        if (existing is not null) return existing;
        var v = new Vacancy { Posting = p, Processing = true, Saved = when ?? DateTime.Now };
        Vacancies.Insert(0, v);
        return v;
    }

    /// <summary>What the real app's background analysis produces: a score and one question per gap.</summary>
    public void Ready(Vacancy v)
    {
        v.Score = Score(v.Posting);
        foreach (var r in Gaps(v.Posting))
        {
            if (v.Questions.Any(q => q.Key == r.Key)) continue;
            v.Questions.Add(new Question { Id = _nextQuestionId++, Text = r.Question, Key = r.Key });
            v.TotalQuestions++;
        }
        v.Processing = false;
    }

    /// <summary>Matches a pasted URL to a sample posting, ignoring case, scheme, query and a trailing slash.</summary>
    public Posting? Lookup(string url)
    {
        static string Norm(string u)
        {
            u = u.Trim().ToLowerInvariant();
            var q = u.IndexOfAny(['?', '#']);
            if (q >= 0) u = u[..q];
            u = u.Replace("https://", "").Replace("http://", "").TrimEnd('/');
            return u.StartsWith("www.") ? u[4..] : u;
        }
        var n = Norm(url);
        return n.Length == 0 ? null : Postings.FirstOrDefault(p => Norm(p.Url) == n);
    }

    // ── Questions ──────────────────────────────────────────────────────────────────

    public IEnumerable<(Vacancy Vacancy, Question Question)> OpenQuestions() =>
        Vacancies.SelectMany(v => v.Questions.Select(q => (v, q)));

    private static readonly Regex NegativeAnswer = NegativeRegex();

    /// <summary>
    /// Saves an answer. A yes becomes a fact in the profile (so every application that needs it rescores);
    /// a no tells the writer not to claim it. Returns a short note for the UI, or an error.
    /// </summary>
    public (bool Ok, string Note) Answer(Vacancy v, Question q)
    {
        var text = q.Draft.Trim();
        if (text.Length == 0) return (false, "Write an answer, or dismiss the question.");

        if (q.IsClaimCheck && NegativeAnswer.IsMatch(text))
        {
            RejectClaim(v, q);
            return (true, "Removed from your CV. It won't be written again.");
        }

        v.Questions.Remove(q);
        if (NegativeAnswer.IsMatch(text))
        {
            v.Rejected.Add(q.Key);
            return (true, "Saved. You said no, so the CV won't claim it.");
        }

        if (!text.EndsWith('.')) text += ".";
        var before = Vacancies.ToDictionary(x => x, x => x.Score);
        Profile.Jobs[q.Claim?.Job ?? 0].Facts.Add(new Fact(text, [q.Key], FromAnswer: true));
        Rescore();
        Reverify();

        // Your answer can close the same gap on other applications.
        foreach (var other in Vacancies.Where(x => x != v))
            other.Questions.RemoveAll(x => x.Key == q.Key && !x.IsClaimCheck);

        var lifted = Vacancies.Count(x => x.Score > before[x]);
        return (true, lifted switch
        {
            0 => "Saved to your profile.",
            1 => "Saved to your profile. One application's fit went up.",
            _ => $"Saved to your profile. {lifted} applications' fit went up.",
        });
    }

    /// <summary>Dismissing drops the question only: the writer may still reach for the claim, and the checker will flag it.</summary>
    public void Dismiss(Vacancy v, Question q) => v.Questions.Remove(q);

    /// <summary>"No, it's not true" on a claim check: the line goes, and is never written again.</summary>
    public void RejectClaim(Vacancy v, Question q)
    {
        v.Questions.Remove(q);
        if (q.Claim is null) return;
        v.Rejected.Add(q.Claim.Text);
        v.Cv?.RemoveAll(l => l.Stretch == q.Claim);
    }

    // ── CV generation ──────────────────────────────────────────────────────────────

    /// <summary>Writes the chosen sections from the profile, plus the posting's stretch lines, then checks every line.</summary>
    public void Generate(Vacancy v, IReadOnlyCollection<CvSection> sections)
    {
        var p = v.Posting;
        var wanted = p.Requirements.Select(r => r.Key).ToHashSet();
        int Relevance(Fact f) => f.Keys.Count(wanted.Contains);

        var lines = v.Cv?.Where(l => !sections.Contains(l.Section)).ToList() ?? [];

        bool Writes(StretchClaim s) =>
            !v.Rejected.Contains(s.Text) && (s.Key is null || !v.Rejected.Contains(s.Key));

        IEnumerable<CvLine> Stretches(CvSection section) => p.Stretches
            .Where(s => s.Section == section && Writes(s))
            .Select(s => new CvLine { Section = section, Text = s.Text, Job = s.Job, Stretch = s });

        foreach (var section in SectionInfo.All.Where(sections.Contains))
        {
            switch (section)
            {
                case CvSection.Summary:
                    lines.Add(Line(section, $"{Profile.Headline} with seven years building .NET back ends, from clinic scheduling to freight tracking."));
                    lines.Add(Line(section, p.Pitch));
                    lines.AddRange(Stretches(section));
                    break;

                case CvSection.TechnicalSkills:
                    var skills = Profile.Skills
                        .OrderByDescending(s => wanted.Contains(s.Key))
                        .Take(10)
                        .Select(s => Line(section, s.Name));
                    lines.AddRange(skills);
                    lines.AddRange(Stretches(section));
                    break;

                case CvSection.BulletPoints:
                    for (var j = 0; j < Profile.Jobs.Count; j++)
                    {
                        var job = Profile.Jobs[j];
                        var take = j == 0 ? 3 : 2;
                        var facts = job.Facts
                            .Select((f, i) => (f, i))
                            .OrderByDescending(x => Relevance(x.f)).ThenBy(x => x.i)
                            .Take(take)
                            .Select(x => new CvLine { Section = section, Text = x.f.Text, Job = j });
                        lines.AddRange(facts);
                        lines.AddRange(Stretches(section).Where(l => l.Job == j));
                    }
                    break;

                case CvSection.KeyAchievements:
                    // Numbers the experience bullets don't already show (achievements come after bullets in SectionInfo.All).
                    var used = lines.Where(l => l.Section == CvSection.BulletPoints).Select(l => l.Text).ToHashSet();
                    var wins = Profile.AllFacts
                        .Where(f => f.Text.Any(char.IsDigit) && !f.FromAnswer && !used.Contains(f.Text))
                        .Select((f, i) => (f, i))
                        .OrderByDescending(x => Relevance(x.f)).ThenBy(x => x.i)
                        .Take(2)
                        .Select(x => Line(section, x.f.Text));
                    lines.AddRange(wins);
                    lines.AddRange(Stretches(section));
                    break;
            }
        }

        v.Cv = SectionInfo.All.SelectMany(s => lines.Where(l => l.Section == s)).ToList();
        Verify(v);
    }

    private static CvLine Line(CvSection s, string text) => new() { Section = s, Text = text };

    // ── Truth check ────────────────────────────────────────────────────────────────

    private void Reverify()
    {
        foreach (var v in Vacancies.Where(v => v.Cv is not null)) Verify(v);
    }

    /// <summary>Checks every line against the fact bank and raises a yes/no question for each one that's only plausible.</summary>
    public void Verify(Vacancy v)
    {
        if (v.Cv is null) return;
        foreach (var line in v.Cv)
        {
            line.Issue = null;
            var s = line.Stretch;
            if (s is null)
            {
                line.Evidence ??= Profile.AllFacts.FirstOrDefault(f => f.Text == line.Text)?.Text
                                  ?? (line.Section == CvSection.TechnicalSkills ? $"Skill: {line.Text}" : "Written from your profile.");
                continue;
            }

            var prefix = line.Section == CvSection.BulletPoints ? $"{Profile.Jobs[line.Job].Company}: " : "";
            if (s.Kind == ClaimKind.Contradicted)
            {
                line.Evidence = SampleData.Against(s.Text);
                line.Issue = $"{prefix}Contradicts your data: “{line.Text}”";
            }
            else if (s.Key is not null && Profile.Covers(s.Key))
            {
                line.Evidence = Profile.Evidence(s.Key);
            }
            else
            {
                line.Evidence = null;
                line.Issue = s.Kind switch
                {
                    ClaimKind.Entity => $"“{line.Text}” does not appear in your profile data",
                    ClaimKind.NeedsConfirmation => $"{prefix}Not fully confirmed by your profile: “{line.Text}”",
                    _ => $"{prefix}Unsupported claim: “{line.Text}”",
                };
                if (s.Kind == ClaimKind.NeedsConfirmation && !v.Questions.Any(q => q.Claim == s))
                {
                    v.Questions.Add(new Question
                    {
                        Id = _nextQuestionId++,
                        Key = s.Key!,
                        Claim = s,
                        Text = $"Your CV says: “{s.Text}” Is that true? If so, add the detail so it can stay.",
                        Draft = s.Text,
                    });
                }
            }
        }

        // A claim check whose line has gone (removed, edited, regenerated) has nothing left to ask about.
        v.Questions.RemoveAll(q => q.IsClaimCheck && !v.Cv.Any(l => l.Stretch == q.Claim && l.Issue is not null));
    }

    public void RemoveLine(Vacancy v, CvLine line)
    {
        v.Cv?.Remove(line);
        if (line.Stretch is not null) v.Rejected.Add(line.Stretch.Text);
        Verify(v);
    }

    /// <summary>
    /// Replaces a section (or one job's bullets) with edited lines. A line that still says what a stretch said keeps
    /// its verdict; anything else counts as written by you. (The real app sends edits back through the checker.)
    /// </summary>
    public void ReplaceSection(Vacancy v, CvSection section, int? job, IEnumerable<string> newLines)
    {
        if (v.Cv is null) return;
        var old = v.Cv.Where(l => l.Section == section && (job is null || l.Job == job)).ToList();
        var replacement = newLines
            .Select(t => t.Trim().TrimStart('-', '•', '*', ' '))
            .Where(t => t.Length > 0)
            .Select(t =>
            {
                var match = old.FirstOrDefault(l => string.Equals(l.Text, t, StringComparison.OrdinalIgnoreCase));
                return match ?? new CvLine
                {
                    Section = section, Text = t, Job = job ?? 0,
                    Evidence = Profile.AllFacts.FirstOrDefault(f => f.Text == t)?.Text ?? "Edited by you.",
                };
            })
            .ToList();

        foreach (var gone in old.Except(replacement).Where(l => l.Stretch is not null))
            v.Rejected.Add(gone.Stretch!.Text);

        var index = old.Count > 0 ? v.Cv.IndexOf(old[0]) : v.Cv.Count;
        foreach (var l in old) v.Cv.Remove(l);
        v.Cv.InsertRange(Math.Min(index, v.Cv.Count), replacement);
        Verify(v);
    }

    public static List<string> SplitSentences(string text) =>
        SentenceRegex().Split(text.Trim()).Where(s => s.Trim().Length > 0).ToList();

    [GeneratedRegex(@"^\s*(no|nope|never|not really|i have not|i haven't|haven't)\b", RegexOptions.IgnoreCase)]
    private static partial Regex NegativeRegex();

    [GeneratedRegex(@"(?<=[.!?])\s+")]
    private static partial Regex SentenceRegex();
}
