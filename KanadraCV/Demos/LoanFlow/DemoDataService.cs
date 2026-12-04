namespace KanadraCV.Demos.LoanFlow;

/// <summary>
/// In-memory store for the demo. Everything it holds is fictional and generated
/// deterministically from the loan id, so a restart produces the same dataset.
/// In the portfolio this runs client-side (Blazor WebAssembly) as a singleton, so each
/// browser tab gets its own private copy: one visitor's edits never reach another's.
/// Mutations last until the page is reloaded; <see cref="Reset"/> restores the seed.
/// </summary>
public sealed class DemoDataService
{
    private static readonly string[] Borrowers =
    [
        "Ashford", "Beaumont", "Calder", "Dunmore", "Ellison", "Fairbanks",
        "Grimshaw", "Holloway", "Ingleside", "Kestrel", "Marlowe", "Norwood",
        "Osborne", "Pemberton", "Quill", "Ravencroft", "Stonebridge", "Thornley",
        "Umber", "Verity", "Whitcombe", "Yarrow", "Zeller", "Ashworth"
    ];

    private static readonly string[] Partners =
    [
        "Northside Partners", "Blue Ridge Capital", "Meridian Group",
        "Harborline Advisors", "Copperline Ventures", "Summit Oak Partners"
    ];

    private static readonly string[] Channels = ["Retail", "Wholesale", "Correspondent", "Broker"];
    private static readonly string[] ProductTypes = ["Fixed Rate", "ARM", "Conventional", "FHA", "VA"];
    private static readonly string[] LoanReasons = ["Home Purchase", "Refinance", "Cash-Out", "Construction", "Rate-Term Refi"];
    private static readonly string[] Locations = ["TX", "FL", "AZ", "WA", "CO", "NC", "GA", "IL", "NY", "CA"];

    private static readonly Dictionary<string, string[]> ItemTitlesBySection = new()
    {
        ["Intake"] = ["Borrower application received", "Credit pre-approval verified", "Employment verification", "Income documentation reviewed", "Asset verification", "ID and address proof"],
        ["Processing"] = ["Property appraisal ordered", "Title search ordered", "Appraisal condition", "Underwriting package submitted", "Flood zone determination", "HOI certificate"],
        ["Closing"] = ["Closing disclosure issued", "Final walkthrough", "Funding wire initiated", "Recording ordered", "Post-closing documents filed"],
        ["Funding"] = ["Loan funded", "Escrow account set up", "Insurance binder issued", "Post-funding audit"],
    };

    private static readonly string[] Assignees =
    [
        "Alex Morgan", "Sam Carter", "Jordan Ellis", "Casey Rivera",
        "Riley Bennett", "Avery Quinn", "Taylor Brooks", "Quinn Harper"
    ];

    private readonly object _gate = new();
    private List<DemoLoan> _loans = [];
    private List<DemoTemplate> _templates = [];

    public DemoDataService() => Reset();

    public IReadOnlyList<DemoLoan> Loans { get { lock (_gate) return _loans.ToList(); } }
    public IReadOnlyList<DemoTemplate> Templates { get { lock (_gate) return _templates.ToList(); } }

    public DemoLoan? GetLoan(int simpleId)
    {
        lock (_gate) return _loans.FirstOrDefault(l => l.SimpleId == simpleId);
    }

    /// <summary>Restore the deterministic seed dataset.</summary>
    public void Reset()
    {
        lock (_gate)
        {
            _templates =
            [
                new DemoTemplate { Id = 101, Name = "Intake Packet", Section = "Intake", ItemCount = 6 },
                new DemoTemplate { Id = 201, Name = "Processing Packet", Section = "Processing", ItemCount = 6 },
                new DemoTemplate { Id = 301, Name = "Closing Packet", Section = "Closing", ItemCount = 5 },
                new DemoTemplate { Id = 401, Name = "Funding Packet", Section = "Funding", ItemCount = 4 },
            ];
            _loans = BuildLoans();
        }
    }

    public void ToggleTask(int loanId, int taskId)
    {
        lock (_gate)
        {
            var loan = _loans.FirstOrDefault(l => l.SimpleId == loanId);
            var task = loan?.Tasks.FirstOrDefault(t => t.Id == taskId);
            if (task == null || loan == null) return;
            task.Done = !task.Done;
            loan.LastModified = DateTime.UtcNow;
        }
    }

    public void ToggleChecklistItem(int loanId, int templateId, int itemId)
    {
        lock (_gate)
        {
            var loan = _loans.FirstOrDefault(l => l.SimpleId == loanId);
            var checklist = loan?.Checklists.FirstOrDefault(c => c.TemplateId == templateId);
            var item = checklist?.Items.FirstOrDefault(i => i.Id == itemId);
            if (item == null || checklist == null || loan == null) return;
            item.Complete = !item.Complete;
            var done = checklist.Items.Count(i => i.Complete);
            checklist.Status = done == checklist.Items.Count ? "Completed" : done > 0 ? "In Progress" : "Open";
            loan.LastModified = DateTime.UtcNow;
            loan.LoanStatus = SummarizeStatus(loan);
        }
    }

    public void SetTemplateActive(int templateId, bool active)
    {
        lock (_gate)
        {
            var t = _templates.FirstOrDefault(t => t.Id == templateId);
            if (t != null) t.Active = active;
        }
    }

    public void SetMilestone(int loanId, int milestone)
    {
        lock (_gate)
        {
            var loan = _loans.FirstOrDefault(l => l.SimpleId == loanId);
            if (loan == null) return;
            loan.Milestone = Math.Clamp(milestone, 0, 4);
            loan.LoanStatus = SummarizeStatus(loan);
            loan.LastModified = DateTime.UtcNow;
        }
    }

    private static string SummarizeStatus(DemoLoan loan)
    {
        if (loan.Checklists.Count > 0 && loan.Checklists.All(c => c.IsComplete)) return "Complete";
        var overdueTask = loan.Tasks.Any(t => !t.Done && DateTime.UtcNow.Date > t.DueDate.Date);
        if (overdueTask) return "At Risk";
        return loan.ChecklistDone > 0 ? "In Progress" : "Pending";
    }

    private static List<DemoLoan> BuildLoans()
    {
        var loans = new List<DemoLoan>();
        for (var i = 0; i < 26; i++)
        {
            var simpleId = 810000 + i * 137;
            var rng = new Rng(simpleId);
            var submission = DateTime.UtcNow.Date.AddDays(-rng.Next(3, 160));
            var milestone = rng.Next(0, 5);
            DateTime? closing = milestone >= 3 ? submission.AddDays(rng.Next(10, 60)) : (DateTime?)null;
            var loan = new DemoLoan
            {
                SimpleId = simpleId,
                BorrowerLastName = Borrowers[rng.Next(Borrowers.Length)],
                SubmissionDate = submission,
                ClosingDate = closing,
                Channel = Channels[rng.Next(Channels.Length)],
                ProductType = ProductTypes[rng.Next(ProductTypes.Length)],
                LoanReason = LoanReasons[rng.Next(LoanReasons.Length)],
                PartnerName = Partners[rng.Next(Partners.Length)],
                State = Locations[rng.Next(Locations.Length)],
                LoanStatus = "In Progress",
                // Capped at today so no loan shows an update date in the future.
                LastModified = Min(submission.AddDays(rng.Next(1, 90)), DateTime.UtcNow),
                Amount = Math.Round((decimal)(180_000 + rng.NextDouble() * (1_350_000 - 180_000)) / 5000m) * 5000m,
                Milestone = milestone,
                Tasks = BuildTasks(rng, submission),
                Checklists = BuildChecklists(rng, milestone),
            };
            loan.LoanStatus = SummarizeStatus(loan);
            loans.Add(loan);
        }
        return loans;
    }

    private static DateTime Min(DateTime a, DateTime b) => a < b ? a : b;

    private static List<DemoTask> BuildTasks(Rng rng, DateTime submission)
    {
        var count = rng.Next(2, 5);
        var tasks = new List<DemoTask>();
        for (var i = 0; i < count; i++)
        {
            tasks.Add(new DemoTask
            {
                Id = 1000 + rng.Next(0, 9000),
                Text = new[]
                {
                    "Confirm borrower commitment", "Order appraisal", "Verify occupancy",
                    "Review insurance binder", "Coordinate closing agent", "Pre-closing condition review"
                }[rng.Next(6)],
                Assignee = Assignees[rng.Next(Assignees.Length)],
                DueDate = submission.AddDays(rng.Next(5, 70)),
                Done = rng.NextDouble() < 0.55,
            });
        }
        return tasks;
    }

    private static List<DemoLoanChecklist> BuildChecklists(Rng rng, int milestone)
    {
        var openCount = milestone switch
        {
            0 => 1,
            1 => 2,
            2 => 2,
            3 => 3,
            4 => 4,
            _ => 1,
        };
        var templates = new[]
        {
            (id: 101, name: "Intake Packet", section: "Intake"),
            (id: 201, name: "Processing Packet", section: "Processing"),
            (id: 301, name: "Closing Packet", section: "Closing"),
            (id: 401, name: "Funding Packet", section: "Funding"),
        };

        var checklists = new List<DemoLoanChecklist>();
        for (var i = 0; i < openCount; i++)
        {
            var (id, name, section) = templates[i];
            var pool = ItemTitlesBySection[section];
            var itemCount = Math.Min(pool.Length, rng.Next(3, pool.Length + 1));
            var items = new List<DemoChecklistItem>();
            for (var j = 0; j < itemCount; j++)
            {
                var complete = rng.NextDouble() < (0.25 + milestone * 0.18);
                items.Add(new DemoChecklistItem
                {
                    Id = 100 + i * 100 + j * 10 + rng.Next(0, 10),
                    Title = pool[j],
                    Owner = Assignees[rng.Next(Assignees.Length)],
                    Complete = complete,
                });
            }
            var completed = items.Count(x => x.Complete);
            checklists.Add(new DemoLoanChecklist
            {
                TemplateId = id,
                TemplateName = name,
                Status = completed == items.Count ? "Completed" : completed > 0 ? "In Progress" : "Open",
                Items = items,
            });
        }
        return checklists;
    }

    private sealed class Rng
    {
        private int _state;
        public Rng(int seed) => _state = unchecked(seed ^ 0x1234567);

        private int NextInt()
        {
            _state = unchecked(_state * 1664525 + 1013904223);
            return _state & 0x7fffffff;
        }

        public int Next(int maxExclusive) => NextInt() % maxExclusive;

        public int Next(int minInclusive, int maxExclusive) => minInclusive + Next(maxExclusive - minInclusive);

        public double NextDouble() => NextInt() / (double)int.MaxValue;
    }
}
