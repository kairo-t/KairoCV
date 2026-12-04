namespace KanadraCV.Demos.NeedleFinder;

// Shapes of wwwroot/data/demos/needlefinder.json. That file was produced by running the real checkpoints
// (needlefinder-v1 and needlefinder-v5) and the project's own BM25 scorer over four haystacks built from
// public-domain Project Gutenberg books (PG-19) with the project's held-out test generators. Nothing in it
// is simulated: each score is the model's output for that chunk.

public sealed class NeedleData
{
    public List<Haystack> Haystacks { get; set; } = [];
}

public sealed class Haystack
{
    public string Id { get; set; } = "";
    public string Label { get; set; } = "";
    public string Title { get; set; } = "";
    public string File { get; set; } = "";
    public int Tokens { get; set; }
    /// <summary>Character range of each 1,024-token chunk (stride 512).</summary>
    public List<int[]> Chunks { get; set; } = [];
    /// <summary>The whole text, or null when only <see cref="Windows"/> are shipped (the 1M-token haystack).</summary>
    public string? Text { get; set; }
    public List<TextWindow> Windows { get; set; } = [];
    public string Question { get; set; } = "";
    public string Answer { get; set; } = "";
    public string? Unrelated { get; set; }
    public List<int[]> Gold { get; set; } = [];
    public List<int[]> Decoys { get; set; } = [];
    /// <summary>State tracking: every fact needed to follow the person, [start, end, weight].</summary>
    public List<double[]> Needed { get; set; } = [];
    public Dictionary<string, QuestionRun> Runs { get; set; } = [];
}

public sealed class TextWindow
{
    public int A { get; set; }
    public int B { get; set; }
    public string Text { get; set; } = "";
}

public sealed class QuestionRun
{
    public double[] Bm25 { get; set; } = [];
    public double[] V1 { get; set; } = [];
    public double[] V5 { get; set; } = [];
    public List<Selected> Sel1024 { get; set; } = [];
    public List<Selected> Sel3072 { get; set; } = [];
    /// <summary>How many chunks the v5 cascade re-scored at 512 and at 128 tokens.</summary>
    public Dictionary<string, int> Cascade { get; set; } = [];
}

public sealed class Selected
{
    public int A { get; set; }
    public int B { get; set; }
    public double Score { get; set; }
    public int Tokens { get; set; }
}

public enum Method { Bm25, V1, V5 }

/// <summary>Benchmark numbers copied from the project's results/COMPARE_v1-v6_opensource.md (all items, 1,024-token ranking).</summary>
public static class Benchmarks
{
    public static readonly string[] Models = ["BM25", "gte-reranker", "v1", "v2", "v3", "v4", "v5", "v6"];

    public static readonly string[] ModelNotes =
    [
        "word-match ranking, no model",
        "Alibaba-NLP/gte-reranker-modernbert-base, off the shelf, 150M",
        "ModernBERT-base cross-encoder, 149M",
        "+ neighbour scores as input, two passes, key/value and state-tracking data",
        "one pass + a sequence head",
        "one encoder at 1,024 / 512 / 128 + document head",
        "v4 without the document head, plus the reader-budget selection rule",
        "the cascade run twice: hop 2 re-reads with what hop 1 found",
    ];

    public sealed record Family(string Name, int Items, bool TrainedKind, bool Aggregate);

    public static readonly Family[] Families =
    [
        new("Key/value lookup", 300, true, false),
        new("State tracking", 200, true, false),
        new("HotpotQA / MuSiQue / SQuAD", 600, true, false),
        new("TriviaQA / LongBench", 225, true, false),
        new("BABILong qa1", 250, false, false),
        new("BABILong qa2", 300, false, false),
        new("BABILong qa3", 200, false, false),
        new("LongBook", 195, false, false),
        new("All 9 sets never trained on", 945, false, true),
        new("All 23 sets", 2270, false, true),
    ];

    public static readonly string[] Metrics = ["hit@1", "hit@5", "MRR"];

    // Rows follow Families; columns follow Models (v6 = the two-hop default).
    public static readonly double[][][] Values =
    [
        // hit@1
        [
            [.447, .247, .320, 1.000, 1.000, .977, .967, .980],
            [.840, .975, .620, .985, 1.000, 1.000, .975, 1.000],
            [.700, .795, .850, .865, .860, .845, .833, .855],
            [.643, .753, .750, .747, .743, .743, .730, .750],
            [.390, .313, .143, .490, .520, .607, .557, .527],
            [.457, .560, .360, .410, .433, .407, .393, .457],
            [.295, .280, .225, .305, .295, .225, .220, .230],
            [.323, .462, .369, .364, .313, .385, .374, .359],
            [.384, .405, .259, .408, .418, .431, .407, .419],
            [.548, .581, .516, .699, .702, .700, .683, .700],
        ],
        // hit@5
        [
            [.913, .763, .780, 1.000, 1.000, .990, .987, .993],
            [.990, 1.000, .895, 1.000, 1.000, 1.000, 1.000, 1.000],
            [.917, .965, .973, .970, .973, .973, .970, .972],
            [.940, .947, .967, .957, .953, .947, .957, .960],
            [.723, .673, .427, .853, .873, .927, .893, .913],
            [.747, .883, .647, .697, .740, .693, .633, .700],
            [.670, .690, .640, .655, .685, .510, .525, .600],
            [.554, .728, .651, .667, .636, .631, .656, .646],
            [.700, .753, .572, .736, .761, .723, .698, .743],
            [.841, .856, .784, .883, .893, .877, .867, .886],
        ],
        // MRR
        [
            [.623, .463, .507, 1.000, 1.000, .983, .976, .985],
            [.901, .987, .736, .992, 1.000, 1.000, .988, 1.000],
            [.788, .867, .899, .910, .907, .896, .889, .905],
            [.759, .827, .837, .826, .828, .827, .817, .834],
            [.511, .472, .284, .634, .670, .729, .689, .685],
            [.577, .694, .488, .533, .568, .526, .502, .567],
            [.463, .447, .392, .459, .465, .373, .366, .394],
            [.441, .585, .505, .492, .458, .497, .496, .497],
            [.515, .553, .400, .545, .567, .557, .533, .560],
            [.666, .697, .631, .775, .784, .775, .760, .780],
        ],
    ];
}
