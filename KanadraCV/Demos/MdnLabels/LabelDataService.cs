namespace KanadraCV.Demos.MdnLabels;

/// <summary>
/// In-memory stand-in for the two databases the original app talked to: SAP Business One
/// (catalog, prices, shelf locations) and the app's own database (label orders, settings).
/// The branding is real; every product, price, barcode, person and order here is made up.
/// Barcodes use the GS1 "2" prefix (restricted, in-store numbering), so none can collide
/// with a real retail product. Dates are generated relative to today, so the price-change
/// lookup always has recent changes to find.
/// Registered as a singleton: in Blazor WebAssembly that is one private copy per browser tab,
/// which lasts until reload.
/// </summary>
public sealed class LabelDataService
{
    public const string Branch = "Main store";

    // Name, price (tax included), currency, bin. Bins group related products, the way
    // aisles do, so "Add by location" has something sensible to load.
    private static readonly (string Name, decimal Price, string Currency, string Bin)[] Catalog =
    [
        ("PVC PIPE 1/2 IN X 6 M SCHEDULE 40", 89.90m, "MXN", "12-A-1"),
        ("PVC ELBOW 90 DEG 1/2 IN", 6.50m, "MXN", "12-A-1"),
        ("PVC TEE 3/4 IN", 9.80m, "MXN", "12-A-1"),
        ("PVC CEMENT 250 ML", 74.00m, "MXN", "12-A-1"),
        ("TOILET FILL VALVE UNIVERSAL ADJUSTABLE", 189.00m, "MXN", "12-A-2"),
        ("TOILET FLAPPER 2 IN RUBBER", 64.50m, "MXN", "12-A-2"),
        ("SINK FAUCET SINGLE HANDLE CHROME", 1249.00m, "MXN", "12-A-2"),
        ("SHOWER HEAD 5 SETTING WHITE", 329.00m, "MXN", "12-A-2"),
        ("TEFLON TAPE 1/2 IN X 10 M", 12.00m, "MXN", "12-A-2"),
        ("FLEX WATER HOSE 1/2 IN X 40 CM", 58.90m, "MXN", "12-A-2"),
        ("ROMEX CABLE 12 AWG X 100 M", 2890.00m, "MXN", "18-C-3"),
        ("THHN WIRE 14 AWG BLACK X 100 M", 1150.00m, "MXN", "18-C-3"),
        ("DUPLEX OUTLET 15 A WHITE", 39.90m, "MXN", "18-C-3"),
        ("SINGLE POLE SWITCH 15 A IVORY", 34.50m, "MXN", "18-C-3"),
        ("BREAKER 1 POLE 20 A PLUG-IN", 129.00m, "MXN", "18-C-4"),
        ("LOAD CENTER 8 SPACE 125 A", 1399.00m, "MXN", "18-C-4"),
        ("LED BULB A19 9 W WARM WHITE 4 PACK", 159.00m, "MXN", "18-C-4"),
        ("EXTENSION CORD 3 OUTLET 5 M ORANGE", 219.00m, "MXN", "18-C-4"),
        ("ELECTRICAL TAPE 3/4 IN X 18 M BLACK", 22.50m, "MXN", "18-C-4"),
        ("CLAW HAMMER 16 OZ FIBERGLASS HANDLE", 249.00m, "MXN", "23-B-1"),
        ("SCREWDRIVER SET 6 PIECE MAGNETIC", 199.00m, "MXN", "23-B-1"),
        ("ADJUSTABLE WRENCH 10 IN", 189.00m, "MXN", "23-B-1"),
        ("TAPE MEASURE 8 M X 1 IN", 159.00m, "MXN", "23-B-1"),
        ("UTILITY KNIFE RETRACTABLE 18 MM", 69.00m, "MXN", "23-B-1"),
        ("LOCKING PLIERS 10 IN", 179.00m, "MXN", "23-B-2"),
        ("TORPEDO LEVEL 9 IN MAGNETIC", 129.00m, "MXN", "23-B-2"),
        ("HACKSAW 12 IN ADJUSTABLE FRAME", 145.00m, "MXN", "23-B-2"),
        ("CORDLESS DRILL 20 V 1/2 IN KIT", 189.00m, "USD", "31-D-2"),
        ("ANGLE GRINDER 4 1/2 IN 850 W", 1499.00m, "MXN", "31-D-2"),
        ("CIRCULAR SAW 7 1/4 IN 1400 W", 2399.00m, "MXN", "31-D-2"),
        ("ROTARY HAMMER SDS PLUS 800 W", 149.00m, "USD", "31-D-2"),
        ("DRILL BIT SET HSS 13 PIECE", 289.00m, "MXN", "31-D-3"),
        ("MASONRY BIT 3/8 IN X 6 IN", 49.90m, "MXN", "31-D-3"),
        ("CUTTING DISC METAL 4 1/2 IN 10 PACK", 179.00m, "MXN", "31-D-3"),
        ("INTERIOR PAINT MATTE WHITE 19 L", 1689.00m, "MXN", "37-E-4"),
        ("INTERIOR PAINT MATTE WHITE 4 L", 429.00m, "MXN", "37-E-4"),
        ("EXTERIOR ENAMEL GLOSS RED 1 L", 219.00m, "MXN", "37-E-4"),
        ("PRIMER SEALER 4 L", 389.00m, "MXN", "37-E-4"),
        ("PAINT ROLLER 9 IN WITH FRAME", 99.00m, "MXN", "37-E-1"),
        ("PAINT BRUSH 3 IN NATURAL BRISTLE", 54.00m, "MXN", "37-E-1"),
        ("MASKING TAPE 1 IN X 50 M", 39.90m, "MXN", "37-E-1"),
        ("SPRAY PAINT FLAT BLACK 400 ML", 79.00m, "MXN", "37-E-1"),
        ("STRING TRIMMER 25 CC 2 STROKE", 2899.00m, "MXN", "44-F-3"),
        ("GARDEN HOSE 5/8 IN X 15 M", 349.00m, "MXN", "44-F-3"),
        ("HOSE NOZZLE 7 PATTERN", 119.00m, "MXN", "44-F-3"),
        ("ROUND POINT SHOVEL LONG HANDLE", 269.00m, "MXN", "44-F-3"),
        ("LEAF RAKE 24 TINE STEEL", 159.00m, "MXN", "44-F-3"),
        ("WHEELBARROW 5 CU FT STEEL TRAY", 1290.00m, "MXN", "44-F-1"),
        ("PRUNING SHEARS BYPASS 8 IN", 189.00m, "MXN", "44-F-1"),
        ("PORTLAND CEMENT GRAY 50 KG", 249.00m, "MXN", "52-B-2"),
        ("MORTAR MIX 40 KG", 149.00m, "MXN", "52-B-2"),
        ("TILE ADHESIVE GRAY 20 KG", 165.00m, "MXN", "52-B-2"),
        ("REBAR 3/8 IN X 12 M", 179.00m, "MXN", "52-B-2"),
        ("TIE WIRE 16 GA 1 KG", 49.00m, "MXN", "52-B-2"),
        ("CONCRETE BLOCK 15 X 20 X 40 CM", 18.90m, "MXN", "52-B-1"),
        ("DRYWALL PANEL 1/2 IN 4 X 8 FT", 289.00m, "MXN", "58-A-1"),
        ("DRYWALL SCREWS 1 1/4 IN 1 KG", 119.00m, "MXN", "58-A-1"),
        ("JOINT COMPOUND 21 KG", 349.00m, "MXN", "58-A-1"),
        ("METAL STUD 2 1/2 IN X 3.05 M", 64.00m, "MXN", "58-A-1"),
        ("WOOD SCREWS #8 X 1 1/2 IN 100 PACK", 89.00m, "MXN", "63-D-3"),
        ("HEX BOLT 3/8 X 2 IN ZINC 10 PACK", 59.00m, "MXN", "63-D-3"),
        ("ANCHOR PLUGS 1/4 IN 100 PACK", 45.00m, "MXN", "63-D-3"),
        ("COMMON NAILS 2 1/2 IN 1 KG", 52.00m, "MXN", "63-D-3"),
        ("DOOR HINGE 3 1/2 IN SATIN NICKEL 2 PACK", 89.00m, "MXN", "63-D-4"),
        ("PADLOCK 40 MM LAMINATED STEEL", 149.00m, "MXN", "63-D-4"),
        ("ENTRY DOOR KNOB SET BRUSHED NICKEL", 429.00m, "MXN", "63-D-4"),
        ("SILICONE SEALANT CLEAR 280 ML", 109.00m, "MXN", "70-F-1"),
        ("CONSTRUCTION ADHESIVE 300 ML", 129.00m, "MXN", "70-F-1"),
        ("EXPANDING FOAM 750 ML", 179.00m, "MXN", "70-F-1"),
        ("WD MULTI-USE LUBRICANT 311 G", 119.00m, "MXN", "70-F-1"),
        ("WORK GLOVES LEATHER LARGE", 99.00m, "MXN", "70-F-2"),
        ("SAFETY GLASSES CLEAR ANTI-FOG", 69.00m, "MXN", "70-F-2"),
        ("DUST MASK N95 10 PACK", 249.00m, "MXN", "70-F-2"),
    ];

    private static readonly string[] People =
    [
        "Laura Garza", "Hector Villarreal", "Monica Salinas", "Raul Trevino", "Diana Cantu", "Oscar Elizondo",
    ];

    public static readonly string[] FormatNames = ["Small price label", "Large price label", "Letter price label"];

    public static string FormatName(LabelFormat format) => FormatNames[(int)format];

    private readonly List<Product> _products = [];
    private readonly Dictionary<string, Product> _byCode = new(StringComparer.OrdinalIgnoreCase);
    private readonly List<LabelOrder> _orders = [];

    public LabelDataService() => Reset();

    /// <summary>The main grid's rows, kept here so they survive navigating away and back.</summary>
    public List<LabelRow> Labels { get; } = [];

    public IReadOnlyList<Product> Products => _products;

    /// <summary>Default start of the price-change lookup. The original saved the day of its last run.</summary>
    public DateTime LastPriceCheck { get; set; }

    public ConnectionSettings SapSettings { get; private set; } = new();
    public ConnectionSettings AppSettings { get; private set; } = new();

    public void Reset()
    {
        var today = DateTime.Today;

        _products.Clear();
        _byCode.Clear();
        for (var i = 0; i < Catalog.Length; i++)
        {
            var (name, price, currency, bin) = Catalog[i];
            // Unique 5-digit item numbers: 3571 is coprime with 90000, so (i+1)*3571 mod 90000 never repeats.
            var itemNumber = (10000 + (i + 1) * 3571 % 90000).ToString();
            var updated = today.AddDays(-(i * 5 % 21)).AddHours(8 + i % 9).AddMinutes(i * 13 % 60);
            var product = new Product(itemNumber, Upc("2" + itemNumber + (i * 7 + 11).ToString("D5")[..5]),
                name, price, currency, bin, updated);
            _products.Add(product);
            _byCode[product.ItemNumber] = product;
            _byCode[product.Barcode] = product;
        }

        _orders.Clear();
        for (var o = 0; o < 8; o++)
        {
            var lines = new List<(string, LabelFormat, int)>();
            var lineCount = 2 + o % 4;
            for (var l = 0; l < lineCount; l++)
            {
                var product = _products[(o * 11 + l * 7) % _products.Count];
                var format = (LabelFormat)((o + l) % 5 == 0 ? 2 : (o + l) % 2);
                lines.Add((product.ItemNumber, format, format == LabelFormat.Letter ? 1 : 1 + (o + l) % 3));
            }
            _orders.Add(new LabelOrder
            {
                Id = 1041 + o,
                OrderedBy = People[o % People.Length],
                Date = today.AddDays(-(16 - o * 2)).AddHours(9 + o),
                Lines = lines,
                Printed = o < 3,
            });
        }

        Labels.Clear();
        LastPriceCheck = today.AddDays(-3);
        SapSettings = new ConnectionSettings
        {
            Server = "sapb1-sql.demo.local", Database = "SBO_MDN_DEMO", User = "labels_reader", Password = "demo-password",
            UpdateFolder = @"\\files.demo.local\labels\updates",
        };
        AppSettings = new ConnectionSettings
        {
            Server = "apps-sql.demo.local", Database = "MDNE_DEMO", User = "labels_app", Password = "demo-password",
            UpdateFolder = @"\\files.demo.local\labels\updates",
        };
    }

    /// <summary>Looks up a product by item number or barcode, like the original's SAP query.</summary>
    public Product? Find(string? input)
    {
        var key = input?.Trim();
        return string.IsNullOrEmpty(key) ? null : _byCode.GetValueOrDefault(key);
    }

    /// <summary>Products whose price changed at or after <paramref name="since"/>.</summary>
    public List<Product> PriceChangesSince(DateTime since) =>
        _products.Where(p => p.PriceUpdated >= since).OrderBy(p => p.PriceUpdated).ToList();

    public List<string> Bins() => _products.Select(p => p.Bin).Distinct().Order().ToList();

    public List<Product> ProductsInBin(string bin) => _products.Where(p => p.Bin == bin).ToList();

    /// <summary>The order list; unprinted orders only unless <paramref name="includePrinted"/>.</summary>
    public List<LabelOrder> Orders(bool includePrinted) =>
        _orders.Where(o => includePrinted || !o.Printed).OrderByDescending(o => o.Date).ToList();

    /// <summary>Turns orders into label rows and marks them printed, as the original did on load.</summary>
    public List<LabelRow> TakeOrders(IEnumerable<LabelOrder> orders)
    {
        var rows = new List<LabelRow>();
        foreach (var order in orders)
        {
            foreach (var (itemNumber, format, quantity) in order.Lines)
            {
                rows.Add(new LabelRow { Product = _byCode[itemNumber], Format = format, Quantity = quantity });
            }
            order.Printed = true;
        }
        return rows;
    }

    /// <summary>
    /// The original tested a real SQL connection before saving. Here the connection "succeeds"
    /// only against the demo server it started with, so both outcomes can be tried.
    /// </summary>
    public bool TrySave(bool sap, ConnectionSettings candidate)
    {
        var current = sap ? SapSettings : AppSettings;
        var ok = string.Equals(candidate.Server.Trim(), current.Server, StringComparison.OrdinalIgnoreCase)
                 && candidate.Database.Trim().Length > 0
                 && candidate.User.Trim().Length > 0
                 && candidate.Password.Length > 0;
        if (!ok) return false;
        if (sap) SapSettings = candidate.Clone();
        else AppSettings = candidate.Clone();
        return true;
    }

    /// <summary>Appends the UPC-A check digit to an 11-digit number.</summary>
    public static string Upc(string elevenDigits)
    {
        var sum = 0;
        for (var i = 0; i < 11; i++)
        {
            var digit = elevenDigits[i] - '0';
            sum += i % 2 == 0 ? digit * 3 : digit;
        }
        return elevenDigits + (10 - sum % 10) % 10;
    }
}
