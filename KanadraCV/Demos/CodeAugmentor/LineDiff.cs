namespace KanadraCV.Demos.CodeAugmentor;

/// <summary>A minimal line diff (longest common subsequence), enough for files of a few hundred lines.</summary>
public static class LineDiff
{
    public enum Kind { Same, Added, Removed }

    public sealed record Line(Kind Kind, string Text, int? OldNumber, int? NewNumber);

    public static List<Line> Compute(string before, string after)
    {
        var a = Split(before);
        var b = Split(after);
        int n = a.Length, m = b.Length;

        // lcs[i, j] = length of the LCS of a[i..] and b[j..]
        var lcs = new int[n + 1, m + 1];
        for (var i = n - 1; i >= 0; i--)
            for (var j = m - 1; j >= 0; j--)
                lcs[i, j] = a[i] == b[j] ? lcs[i + 1, j + 1] + 1 : Math.Max(lcs[i + 1, j], lcs[i, j + 1]);

        var result = new List<Line>(n + m);
        int x = 0, y = 0;
        while (x < n && y < m)
        {
            if (a[x] == b[y]) { result.Add(new(Kind.Same, a[x], x + 1, y + 1)); x++; y++; }
            else if (lcs[x + 1, y] >= lcs[x, y + 1]) { result.Add(new(Kind.Removed, a[x], x + 1, null)); x++; }
            else { result.Add(new(Kind.Added, b[y], null, y + 1)); y++; }
        }
        for (; x < n; x++) result.Add(new(Kind.Removed, a[x], x + 1, null));
        for (; y < m; y++) result.Add(new(Kind.Added, b[y], null, y + 1));
        return result;
    }

    public static string[] Split(string text) =>
        text.Length == 0 ? [] : text.TrimEnd('\n').Split('\n');
}
