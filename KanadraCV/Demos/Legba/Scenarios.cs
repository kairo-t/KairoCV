namespace KanadraCV.Demos.Legba;

/// <summary>
/// The edits the demo can make to the POST /orders view. Each id matches a scenario in legba.json, where the
/// edited view text, the commands and their output were recorded by running the real tool on that edit.
/// This file only adds the words around them.
/// </summary>
public sealed record Scenario(string Id, string Title, string Summary, string What, bool Applies);

public static class Scenarios
{
    public static readonly Scenario[] All =
    [
        new("body", "Validate the request",
            "Reject an order with no lines inside the endpoint's own handler.",
            "Five lines go into CreateOrder.Handle, an `edit` fragment (f3). `legba status` sees the pending edit, "
            + "`apply --dry-run` shows the planned change to src/ as a diff, and `legba build` writes it and runs the real dotnet build.",
            true),
        new("newmember", "Add a method to a service",
            "A new member inside an existing type, under a bare `// @legba new` marker.",
            "PlaceOneAsync is written into the OrderService block of the view. legba inserts it into src/ right after the fragment "
            + "before it, in the right file, and leaves every other byte of OrderService.cs alone.",
            true),
        new("newtype", "Add a new type",
            "A new class in the new-code zone, with the level it belongs to.",
            "OrderLimits goes below the `── new code below ──` line with `level=Shop.Api.Features.Orders`. legba picks the project whose "
            + "namespace is the longest prefix, maps the rest to folders, creates OrderLimits.cs and matches that project's namespace style.",
            true),
        new("compile", "Break the build",
            "A typo the compiler catches, reported against the view, not src/.",
            "`placed.Id` should be `placed.OrderId`. Compile errors never block the write: legba applies the edit, runs dotnet build, "
            + "and maps the CS1061 error from CreateOrder.cs back to line 26 of the view the agent is editing.",
            true),
        new("readonly", "Edit shared code",
            "Change Guard.NotNull, which five endpoints use.",
            "Guard.NotNull is `readonly used-by=5` in this view. The edit is rejected with exit code 2, nothing is written, and the message "
            + "names the command that opens a view where it is editable: `legba view --symbol Guard.NotNull`.",
            false),
        new("unmarked", "Skip the marker",
            "Add a helper method without saying where it goes.",
            "A declaration with no `// @legba` marker above it could belong anywhere, so the whole apply is rejected and the message says "
            + "which marker to add.",
            false),
        new("level", "Misspell a level",
            "A new type for `Shop.Domain.Ordres`.",
            "Levels are namespaces that exist in the solution. An unknown one is rejected with the five closest valid levels.",
            false),
        new("rule", "Put EF Core in the domain",
            "A new Domain class that takes a DbContext.",
            "legba.json says Shop.Domain may not reference Microsoft.EntityFrameworkCore (rule DOM-01). The rule is checked on the "
            + "in-memory compilation before anything is written, and the message carries the rule's hint.",
            false),
        new("conflict", "Edit what a human just changed",
            "Someone edits OrderService.PlaceAsync in src/ while the agent edits it in the view.",
            "Three-way check: the view changed and src/ changed since the view was generated. legba writes nothing, prints both "
            + "versions and tells the agent to discard the view and redo the edit on a fresh one. A human edit is never overwritten.",
            false),
    ];

    public static Scenario Get(string id) => All.First(s => s.Id == id);
}
