using System.Globalization;
using System.Text;

namespace KanadraCV.Demos.MdnLabels;

/// <summary>
/// Minimal Code 128 encoder, the symbology the original labels printed. All-digit values of
/// even length use code set C (two digits per symbol); anything else uses code set B.
/// The output is an SVG path of bars, so labels stay sharp at any zoom and in print.
/// </summary>
public static class Code128
{
    // Bar/space widths for symbol values 0-106 (106 is the stop pattern, which has 7 elements).
    private static readonly string[] Patterns =
    [
        "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312", "132212", "221213",
        "221312", "231212", "112232", "122132", "122231", "113222", "123122", "123221", "223211", "221132",
        "221231", "213212", "223112", "312131", "311222", "321122", "321221", "312212", "322112", "322211",
        "212123", "212321", "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313",
        "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121", "313121", "211331",
        "231131", "213113", "213311", "213131", "311123", "311321", "331121", "312113", "312311", "332111",
        "314111", "221411", "431111", "111224", "111422", "121124", "121421", "141122", "141221", "112214",
        "112412", "122114", "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111",
        "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112", "421211", "212141",
        "214121", "412121", "111143", "111341", "131141", "114113", "114311", "411113", "411311", "113141",
        "114131", "311141", "411131", "211412", "211214", "211232", "2331112",
    ];

    private const int StartB = 104, StartC = 105, Stop = 106;

    /// <summary>The symbol values for <paramref name="text"/>, start through stop, checksum included.</summary>
    public static List<int> Encode(string text)
    {
        var codes = new List<int>();
        if (text.Length > 0 && text.Length % 2 == 0 && text.All(char.IsAsciiDigit))
        {
            codes.Add(StartC);
            for (var i = 0; i < text.Length; i += 2)
                codes.Add((text[i] - '0') * 10 + (text[i + 1] - '0'));
        }
        else
        {
            codes.Add(StartB);
            foreach (var c in text)
            {
                if (c < ' ' || c > '~')
                    throw new ArgumentException($"Code set B cannot encode '{c}'.", nameof(text));
                codes.Add(c - ' ');
            }
        }

        var checksum = codes[0];
        for (var i = 1; i < codes.Count; i++)
            checksum += codes[i] * i;
        codes.Add(checksum % 103);
        codes.Add(Stop);
        return codes;
    }

    /// <summary>Total width in modules, without quiet zones.</summary>
    public static int ModuleCount(IReadOnlyList<int> codes) => (codes.Count - 1) * 11 + 13;

    /// <summary>
    /// SVG path data drawing each bar as a rectangle, with x in modules and a height of 1
    /// (scale it with the viewBox). Returns the path and the width in modules.
    /// </summary>
    public static (string Path, int Modules) SvgPath(string text)
    {
        var codes = Encode(text);
        var path = new StringBuilder();
        var x = 0;
        foreach (var code in codes)
        {
            var pattern = Patterns[code];
            for (var i = 0; i < pattern.Length; i++)
            {
                var width = pattern[i] - '0';
                if (i % 2 == 0) // even elements are bars, odd ones are spaces
                    path.Append(CultureInfo.InvariantCulture, $"M{x} 0h{width}v1h-{width}z");
                x += width;
            }
        }
        return (path.ToString(), x);
    }
}
