namespace KanadraCV.Demos.LoanFlow;

/// <summary>
/// A fictional loan shown in the demo. No real loan data is stored anywhere
/// in this project — everything is seeded in memory by <c>DemoDataService</c>.
/// </summary>
public sealed class DemoLoan
{
    public required int SimpleId { get; init; }
    public required string BorrowerLastName { get; set; }
    public required DateTime SubmissionDate { get; init; }
    public DateTime? ClosingDate { get; set; }
    public required string Channel { get; set; }
    public required string ProductType { get; set; }
    public required string LoanReason { get; set; }
    public required string PartnerName { get; set; }
    public required string State { get; set; }
    public required string LoanStatus { get; set; }
    public required DateTime LastModified { get; set; }
    public required decimal Amount { get; set; }
    public required int Milestone { get; set; } // 0 = Draft, 1 = Submitted, 2 = Processing, 3 = Closing, 4 = Funded
    public List<DemoTask> Tasks { get; set; } = new();
    public List<DemoLoanChecklist> Checklists { get; set; } = new();

    public int ChecklistTotal => Checklists.Sum(c => c.Items.Count);
    public int ChecklistDone => Checklists.Sum(c => c.Items.Count(i => i.Complete));
    public int PercentComplete => ChecklistTotal == 0 ? 0 : (int)Math.Round(100.0 * ChecklistDone / ChecklistTotal);
}

public sealed class DemoTask
{
    public required int Id { get; init; }
    public required string Text { get; set; }
    public required string Assignee { get; set; }
    public required DateTime DueDate { get; init; }
    public bool Done { get; set; }

    public string State() => Done ? "Done" : DateTime.UtcNow.Date > DueDate.Date ? "Overdue" : "Open";
}

/// <summary>A loan's assigned checklist: one template, instantiated per loan, with its own items.</summary>
public sealed class DemoLoanChecklist
{
    public required int TemplateId { get; init; }
    public required string TemplateName { get; set; }
    public required string Status { get; set; } // "Open" | "In Progress" | "Completed" | "Overdue"
    public List<DemoChecklistItem> Items { get; set; } = new();

    public int Completed => Items.Count(i => i.Complete);
    public int Total => Items.Count;
    public bool IsComplete => Total > 0 && Completed == Total;
}

public sealed class DemoChecklistItem
{
    public required int Id { get; init; }
    public required string Title { get; set; }
    public required string Owner { get; set; }
    public bool Complete { get; set; }
}

/// <summary>A checklist template in the (fictional) global catalog.</summary>
public sealed class DemoTemplate
{
    public required int Id { get; init; }
    public required string Name { get; set; }
    public required string Section { get; set; } // Intake / Processing / Closing / Funding
    public required int ItemCount { get; set; }
    public bool Active { get; set; } = true;
}
