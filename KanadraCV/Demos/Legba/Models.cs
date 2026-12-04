using System.Text.RegularExpressions;

namespace KanadraCV.Demos.Legba;

// Shapes of wwwroot/data/demos/legba.json. That file is generated from real runs of the legba tool on its
// own test solution (tests/fixtures/Shop): the views, the manifest entries, the source files and every
// command's output are what the tool produced, not text written for the demo.

public sealed class LegbaData
{
    public Dictionary<string, string> Files { get; set; } = [];
    public List<ViewFile> Views { get; set; } = [];
    public Dictionary<string, CommandRun> Commands { get; set; } = [];
    public string Base { get; set; } = "";
    public List<ScenarioRun> Scenarios { get; set; } = [];
}

public sealed class ViewFile
{
    public string Path { get; set; } = "";
    public string Kind { get; set; } = "";
    public string Target { get; set; } = "";
    public string Text { get; set; } = "";
    public List<ManifestFragment> Fragments { get; set; } = [];

    public string FileName => Path[(Path.LastIndexOf('/') + 1)..];

    /// <summary>"GET /orders" for endpoint views, "Order.CalculateTotal" for symbol views.</summary>
    public string Title => Kind == "endpoint" ? Target : FileName[..^3];

    public int Tokens => Text.Length / 4;
}

/// <summary>One fragment's entry in .legba/manifest.json (the hash shortened to 12 characters).</summary>
public sealed class ManifestFragment
{
    public string Key { get; set; } = "";
    public string SymbolId { get; set; } = "";
    public string Kind { get; set; } = "";
    public string Mode { get; set; } = "";
    public string Level { get; set; } = "";
    public string File { get; set; } = "";
    public int SourceStartLine { get; set; }
    public int SourceEndLine { get; set; }
    public int? UsedBy { get; set; }
    public string? Via { get; set; }
    public int Depth { get; set; }
    public int ViewStartLine { get; set; }
    public int ViewEndLine { get; set; }
    public string Hash { get; set; } = "";
}

public sealed class CommandRun
{
    public string Cmd { get; set; } = "";
    public string Out { get; set; } = "";
    public int Exit { get; set; }
}

public sealed class HumanEdit
{
    public string File { get; set; } = "";
    public string Old { get; set; } = "";
    public string New { get; set; } = "";
}

public sealed class ScenarioRun
{
    public string Id { get; set; } = "";
    public string View { get; set; } = "";
    public string Text { get; set; } = "";
    public List<int> Changed { get; set; } = [];
    public List<CommandRun> Runs { get; set; } = [];
    public string SrcDiff { get; set; } = "";
    public HumanEdit? HumanEdit { get; set; }
}

/// <summary>A fragment as it sits in a view's text right now: where its marker is and which lines it spans.</summary>
public sealed record ViewFragment(string Key, string Mode, int MarkerLine, int StartLine, int EndLine, string Notes);

public static partial class ViewParser
{
    [GeneratedRegex(@"^(\s*)// @legba (f\d+|new|delete)\b(.*)$")]
    private static partial Regex MarkerRegex();

    /// <summary>
    /// Finds every `// @legba` marker and the lines of the declaration under it. A fragment runs until the next
    /// marker at its indentation, a line indented less than the marker (the closing brace of its type), or the
    /// new-code zone. Line numbers are 1-based and include the marker line.
    /// </summary>
    public static List<ViewFragment> Parse(string[] lines)
    {
        var result = new List<ViewFragment>();
        for (var i = 0; i < lines.Length; i++)
        {
            var m = MarkerRegex().Match(lines[i]);
            if (!m.Success) continue;

            var indent = m.Groups[1].Value.Length;
            var key = m.Groups[2].Value;
            var rest = m.Groups[3].Value.Trim();
            var mode = key is "new" or "delete" ? key : rest.Split(' ', 2)[0];
            var notes = key is "new" or "delete" ? rest : (rest.Contains(' ') ? rest[(rest.IndexOf(' ') + 1)..] : "");

            var end = i;
            for (var j = i + 1; j < lines.Length; j++)
            {
                var line = lines[j];
                if (line.Trim().Length == 0) continue;
                var lineIndent = line.Length - line.TrimStart().Length;
                if (lineIndent < indent || line.TrimStart().StartsWith("// ──") || (lineIndent == indent && MarkerRegex().IsMatch(line)))
                    break;
                end = j;
            }

            result.Add(new ViewFragment(key, mode, i + 1, i + 1, end + 1, notes));
        }

        return result;
    }
}
