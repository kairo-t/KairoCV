using System.Text.Json.Serialization;

namespace KanadraCV.Models;

/// <summary>
/// A single work-history entry. Populated from wwwroot/data/jobs.json
/// (the single source of truth shared by the Experience page and the chatbot context).
/// </summary>
public class JobExperience
{
    public string Id { get; set; } = "";
    public string Title { get; set; } = "";
    public string Company { get; set; } = "";
    public List<JobTimeSpan> TimeSpans { get; set; } = new();
    public string Description { get; set; } = "";
    public List<string> Responsibilities { get; set; } = new();
    public List<string> Achievements { get; set; } = new();
}

/// <summary>
/// A start/end interval for a job. A null end represents an ongoing role and
/// is treated as "today" (matching the original DateTime.Today behaviour).
/// </summary>
public class JobTimeSpan
{
    public DateTime Start { get; set; }

    /// <summary>Raw end date from JSON; null means the role is ongoing.</summary>
    [JsonPropertyName("end")]
    public DateTime? RawEnd { get; set; }

    /// <summary>End date used for rendering: the raw end, or today if ongoing.</summary>
    [JsonIgnore]
    public DateTime End => RawEnd ?? DateTime.Today;
}
