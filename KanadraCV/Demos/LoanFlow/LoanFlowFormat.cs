using System.Globalization;

namespace KanadraCV.Demos.LoanFlow;

/// <summary>
/// Route and formatting helpers for the LoanFlow demo.
/// Formatting is pinned to en-US: under WebAssembly the current culture comes from the
/// visitor's browser, which would otherwise render the (USD) loan amounts as "¤" or in
/// another currency's format.
/// </summary>
public static class LoanFlowFormat
{
    /// <summary>Root route of the demo; every demo page lives under it.</summary>
    public const string Base = "/demos/loanflow";

    private static readonly CultureInfo Us = CultureInfo.GetCultureInfo("en-US");

    public static string Money(decimal amount) => amount.ToString("C0", Us);

    public static string Date(DateTime date, string format = "MMM d, yyyy") => date.ToString(format, Us);

    public static string LoanHref(int simpleId) => $"{Base}/loan/{simpleId}";

    public static string ChecklistsHref(int simpleId) => $"{Base}/checklists/{simpleId}";
}
