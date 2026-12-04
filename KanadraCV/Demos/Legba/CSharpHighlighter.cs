namespace KanadraCV.Demos.Legba;

/// <summary>A small, line-at-a-time C# highlighter: enough for views and the fixture's source, no parser.</summary>
public static class CSharpHighlighter
{
    public readonly record struct Token(string Css, string Text);

    private static readonly HashSet<string> Keywords =
    [
        "abstract", "as", "async", "await", "base", "bool", "break", "case", "catch", "char", "class", "const", "continue",
        "decimal", "default", "delegate", "do", "double", "else", "enum", "event", "explicit", "extern", "false", "finally",
        "fixed", "float", "for", "foreach", "get", "goto", "if", "implicit", "in", "init", "int", "interface", "internal", "is",
        "lock", "long", "namespace", "new", "null", "object", "operator", "out", "override", "params", "partial", "private",
        "protected", "public", "readonly", "record", "ref", "required", "return", "sealed", "set", "short", "static", "string",
        "struct", "switch", "this", "throw", "true", "try", "typeof", "uint", "ulong", "using", "var", "virtual", "void",
        "volatile", "where", "while", "with", "yield", "nameof", "region", "endregion", "#region", "#endregion",
    ];

    public static List<Token> Line(string line)
    {
        var tokens = new List<Token>();
        var trimmed = line.TrimStart();

        // Whole-line cases first: legba markers, comments, XML docs.
        if (trimmed.StartsWith("// @legba") || trimmed.StartsWith("// ──"))
        {
            tokens.Add(new("", line[..(line.Length - trimmed.Length)]));
            tokens.Add(new("lg-tk-marker", trimmed));
            return tokens;
        }

        var i = 0;
        var start = 0;

        void Flush(int upTo)
        {
            if (upTo > start) tokens.Add(new("", line[start..upTo]));
            start = upTo;
        }

        while (i < line.Length)
        {
            var c = line[i];

            if (c == '/' && i + 1 < line.Length && line[i + 1] == '/')
            {
                Flush(i);
                tokens.Add(new(line.AsSpan(i).StartsWith("///") ? "lg-tk-doc" : "lg-tk-comment", line[i..]));
                return tokens;
            }

            if (c == '"' || (c is '$' or '@' && i + 1 < line.Length && line[i + 1] == '"'))
            {
                Flush(i);
                var j = c == '"' ? i + 1 : i + 2;
                while (j < line.Length && line[j] != '"')
                {
                    if (line[j] == '\\' && c != '@') j++;
                    j++;
                }

                j = Math.Min(j + 1, line.Length);
                tokens.Add(new("lg-tk-string", line[i..j]));
                i = start = j;
                continue;
            }

            if (c == '\'' && i + 2 < line.Length)
            {
                var close = line.IndexOf('\'', i + 2);
                if (close > 0 && close - i <= 4)
                {
                    Flush(i);
                    tokens.Add(new("lg-tk-string", line[i..(close + 1)]));
                    i = start = close + 1;
                    continue;
                }
            }

            if (char.IsDigit(c) && (i == 0 || !char.IsLetterOrDigit(line[i - 1])))
            {
                Flush(i);
                var j = i;
                while (j < line.Length && (char.IsLetterOrDigit(line[j]) || (line[j] == '.' && j + 1 < line.Length && char.IsDigit(line[j + 1])))) j++;
                tokens.Add(new("lg-tk-number", line[i..j]));
                i = start = j;
                continue;
            }

            if (char.IsLetter(c) || c == '_' || (c == '#' && i + 1 < line.Length && char.IsLetter(line[i + 1])))
            {
                var j = i + 1;
                while (j < line.Length && (char.IsLetterOrDigit(line[j]) || line[j] == '_')) j++;
                var word = line[i..j];
                string? css = Keywords.Contains(word) ? "lg-tk-keyword"
                    : char.IsUpper(word[0]) ? "lg-tk-type"
                    : null;
                if (css is not null)
                {
                    Flush(i);
                    tokens.Add(new(css, word));
                    start = j;
                }

                i = j;
                continue;
            }

            i++;
        }

        Flush(line.Length);
        return tokens;
    }
}
