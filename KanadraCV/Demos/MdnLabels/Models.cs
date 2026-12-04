namespace KanadraCV.Demos.MdnLabels;

/// <summary>The three printable label layouts of the original app, in its dropdown order.</summary>
public enum LabelFormat
{
    Small = 0,
    Large = 1,
    Letter = 2,
}

/// <summary>A catalog item, as the original read it from SAP Business One (OITM/OBCD).</summary>
public sealed record Product(
    string ItemNumber,
    string Barcode,
    string Name,
    decimal Price,      // shelf price, tax included
    string Currency,    // the item's exchange-rate code, printed on the label
    string Bin,         // shelf location at the user's branch, e.g. "44-F-3"
    DateTime PriceUpdated);

/// <summary>One row of the main grid: a product to print, in one format, some number of times.</summary>
public sealed class LabelRow
{
    private static int _nextId;

    public int Id { get; } = Interlocked.Increment(ref _nextId);
    public required Product Product { get; init; }
    public LabelFormat Format { get; set; }
    public int Quantity { get; set; } = 1;
}

/// <summary>A batch of labels that a store employee ordered for printing.</summary>
public sealed class LabelOrder
{
    public required int Id { get; init; }
    public required string OrderedBy { get; init; }
    public required DateTime Date { get; init; }
    public required IReadOnlyList<(string ItemNumber, LabelFormat Format, int Quantity)> Lines { get; init; }
    public bool Printed { get; set; }

    public int TotalLabels => Lines.Sum(l => l.Quantity);
}

/// <summary>The fields of the two connection-settings dialogs.</summary>
public sealed class ConnectionSettings
{
    public string Server { get; set; } = "";
    public string Database { get; set; } = "";
    public string User { get; set; } = "";
    public string Password { get; set; } = "";
    public string UpdateFolder { get; set; } = "";

    public ConnectionSettings Clone() => (ConnectionSettings)MemberwiseClone();
}
