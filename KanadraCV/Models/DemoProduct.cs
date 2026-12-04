namespace KanadraCV.Models;

/// <summary>
/// Which CSS mock the Demos page draws as a demo's preview thumbnail.
/// Stored by name in demos.json ("Raven", "Legba", ...).
/// </summary>
public enum DemoPreviewStyle { Dashboard, Ribbon, Augmentor, Scribe, Raven, Legba, Needle, Satchel }

/// <summary>
/// A product demo card. Populated from wwwroot/data/demos.json
/// (the single source of truth shared by the Demos page and the chatbot context).
/// </summary>
public class DemoProduct
{
    public string Name { get; set; } = "";
    public string Tagline { get; set; } = "";
    public string Description { get; set; } = "";
    public string Href { get; set; } = "";
    public List<string> Focus { get; set; } = new();
    public List<string> Features { get; set; } = new();
    public List<string> TechStack { get; set; } = new();
    public DemoPreviewStyle Preview { get; set; } = DemoPreviewStyle.Dashboard;
    public string? LiveUrl { get; set; }
}
