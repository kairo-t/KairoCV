namespace KanadraCV.Models;

/// <summary>
/// A professional project, shown under its job on the Experience page. Populated from
/// wwwroot/data/projects.json (the single source of truth shared by the Experience page
/// and the chatbot context).
/// </summary>
public class Project
{
    public string Title { get; set; } = "";
    public string Description { get; set; } = "";
    public string ImageUrl { get; set; } = "";
    public string? Link { get; set; }
    public string CompanyName { get; set; } = "";

    /// <summary>The <see cref="JobExperience.Id"/> this project was built at.</summary>
    public string JobId { get; set; } = "";

    /// <summary>Optional site-relative link to a demo of this project (e.g. "demos/mdn-labels").</summary>
    public string? Demo { get; set; }

    public List<string> TechStack { get; set; } = new();
    public List<string> Impacts { get; set; } = new();
    public List<string> TeamSkills { get; set; } = new();
}
