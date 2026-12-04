using System.Globalization;

namespace KanadraCV.Demos.MdnLabels;

/// <summary>
/// Formatting helpers. Everything goes through the invariant culture: Blazor WebAssembly
/// picks up the visitor's browser culture, and a decimal comma in "12,5mm" would break CSS.
/// </summary>
public static class MdnFormat
{
    private static readonly CultureInfo Inv = CultureInfo.InvariantCulture;

    /// <summary>A length in millimetres, as a CSS value.</summary>
    public static string Mm(double mm) => mm.ToString("0.###", Inv) + "mm";

    /// <summary>The labels' price format, "{0:$#,#.00}" in the original reports.</summary>
    public static string Price(decimal price) => price.ToString("$#,0.00", Inv);

    /// <summary>Long date, as the orders grid showed it (.NET's "D" format, in English).</summary>
    public static string LongDate(DateTime date) => date.ToString("dddd, MMMM d, yyyy", Inv);

    public static string ShortDate(DateTime date) => date.ToString("MM/dd/yyyy", Inv);

    public static string Time(DateTime date) => date.ToString("h:mm tt", Inv);

    /// <summary>
    /// Font size (mm) that makes <paramref name="text"/> fill a box, standing in for the
    /// reports' ShrinkAndGrow fit mode. Uses Arial's advance widths, in ems.
    /// </summary>
    public static double FitFont(string text, double boxWidthMm, double boxHeightMm, bool black)
    {
        double digit = black ? 0.667 : 0.556, punct = black ? 0.333 : 0.278;
        var em = text.Sum(c => char.IsAsciiDigit(c) || c == '$' ? digit : punct);
        return Math.Min(boxWidthMm * 0.94 / Math.Max(em, 1), boxHeightMm * 0.92);
    }

    /// <summary>Points to millimetres, for the report fonts specified in points.</summary>
    public static double Pt(double points) => points * 25.4 / 72;
}
