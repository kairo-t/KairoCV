namespace KanadraCV.Demos.CodeAugmentor;

/// <summary>
/// The fictional "TodoApi" project the demo runs against, plus the saved prompt templates and
/// the code a model returns for each (template, file) pair. There is no model in this demo:
/// every response is written out here and then bent by <see cref="Simulator"/> the way the
/// 2023 API really bent them (context limits, truncation, chatty preambles, lazy elision).
/// </summary>
public static class SampleProject
{
    public sealed record Template(string Key, string Name, string Prompt, string[] Keywords);

    public static readonly Template[] Templates =
    [
        new("docs", "Add XML doc comments",
            "Add XML documentation comments to every public type and member.",
            ["doc", "comment", "xml", "summary"]),
        new("async", "Convert to async/await",
            "Convert all file and I/O operations to async/await, and update callers.",
            ["async", "await", "asynchronous", "task"]),
        new("validate", "Add input validation",
            "Add input validation and null checks wherever user input enters the code.",
            ["valid", "null", "guard", "check", "sanitize"]),
    ];

    /// <summary>File paths in the order the file picker lists them.</summary>
    public static readonly string[] Paths =
    [
        "Models/TodoItem.cs",
        "Services/TodoService.cs",
        "Controllers/TodoController.cs",
        "Data/SeedData.cs",
    ];

    public static Dictionary<string, string> OriginalFiles() => new()
    {
        ["Models/TodoItem.cs"] = TodoItem,
        ["Services/TodoService.cs"] = TodoService,
        ["Controllers/TodoController.cs"] = TodoController,
        ["Data/SeedData.cs"] = SeedData(docs: false),
    };

    /// <summary>The complete, correct code a model would return, before anything goes wrong.</summary>
    public static string IdealResponse(string templateKey, string path) => (templateKey, path) switch
    {
        ("docs", "Models/TodoItem.cs") => TodoItemDocs,
        ("docs", "Services/TodoService.cs") => TodoServiceDocs,
        ("docs", "Controllers/TodoController.cs") => TodoControllerDocs,
        ("docs", "Data/SeedData.cs") => SeedData(docs: true),
        ("async", "Services/TodoService.cs") => TodoServiceAsync,
        ("async", "Controllers/TodoController.cs") => TodoControllerAsync,
        ("validate", "Models/TodoItem.cs") => TodoItemValidate,
        ("validate", "Services/TodoService.cs") => TodoServiceValidate,
        ("validate", "Controllers/TodoController.cs") => TodoControllerValidate,
        // Nothing to change: a careful model hands the file back untouched.
        _ => OriginalFiles()[path],
    };

    // ── SeedData.cs: long and repetitive on purpose, so it is big enough (~5,000 tokens)
    //    to run into the 4K and 8K context windows of mid-2023. ──

    private static readonly string[] Verbs =
    [
        "Water", "Email", "Review", "Fix", "Call", "Order", "Book", "Clean", "Update", "Plan",
        "Renew", "Archive", "Test", "Draft", "Pay",
    ];

    private static readonly string[] Objects =
    [
        "the office plants", "the landlord about the lease", "the pull request backlog",
        "the flaky login test", "the dentist", "new printer toner", "the team offsite venue",
        "the shared fridge", "the onboarding checklist", "the Q3 roadmap", "the SSL certificate",
        "last year's invoices", "the staging deploy script",
    ];

    public const int SeedCount = 160;

    /// <summary>One seed line, as the file holds it.</summary>
    public static string SeedLine(int id)
    {
        var verb = Verbs[(id * 7) % Verbs.Length];
        var obj = Objects[(id * 5) % Objects.Length];
        var due = new DateTime(2023, 7, 1).AddDays((id * 3) % 62);
        var done = id % 4 == 0 ? ", IsDone = true" : "";
        return $"        new TodoItem {{ Id = {id}, Title = \"{verb} {obj}\", DueDate = new DateTime({due.Year}, {due.Month}, {due.Day}){done} }},";
    }

    public static string SeedHeader(bool docs) => docs
        ? """
          using TodoApi.Models;

          namespace TodoApi.Data;

          /// <summary>
          /// Sample todo items for local development.
          /// </summary>
          public static class SeedData
          {
              /// <summary>
              /// Gets the seeded todo items, in id order.
              /// </summary>
              public static readonly TodoItem[] Items =
              {
          """
        : """
          using TodoApi.Models;

          namespace TodoApi.Data;

          // Sample todo items for local development.
          public static class SeedData
          {
              public static readonly TodoItem[] Items =
              {
          """;

    public const string SeedFooter = """
            };
        }
        """;

    private static string SeedData(bool docs) =>
        SeedHeader(docs) + "\n"
        + string.Join("\n", Enumerable.Range(1, SeedCount).Select(SeedLine)) + "\n"
        + SeedFooter + "\n";

    // ── Originals ──

    private const string TodoItem = """
        namespace TodoApi.Models;

        public class TodoItem
        {
            public int Id { get; set; }
            public string Title { get; set; } = "";
            public bool IsDone { get; set; }
            public DateTime? DueDate { get; set; }

            public bool IsOverdue() => !IsDone && DueDate < DateTime.Today;
        }

        """;

    private const string TodoService = """
        using System.Text.Json;
        using TodoApi.Models;

        namespace TodoApi.Services;

        public class TodoService
        {
            private const string StorePath = "todos.json";

            public List<TodoItem> GetAll()
            {
                if (!File.Exists(StorePath)) return new();
                var json = File.ReadAllText(StorePath);
                return JsonSerializer.Deserialize<List<TodoItem>>(json) ?? new();
            }

            public TodoItem Add(string title, DateTime? due)
            {
                var items = GetAll();
                var item = new TodoItem { Id = items.Count + 1, Title = title, DueDate = due };
                items.Add(item);
                Save(items);
                return item;
            }

            public bool Complete(int id)
            {
                var items = GetAll();
                var item = items.FirstOrDefault(i => i.Id == id);
                if (item == null) return false;
                item.IsDone = true;
                Save(items);
                return true;
            }

            private void Save(List<TodoItem> items)
            {
                var json = JsonSerializer.Serialize(items);
                File.WriteAllText(StorePath, json);
            }
        }

        """;

    private const string TodoController = """
        using Microsoft.AspNetCore.Mvc;
        using TodoApi.Models;
        using TodoApi.Services;

        namespace TodoApi.Controllers;

        [ApiController]
        [Route("api/todos")]
        public class TodoController : ControllerBase
        {
            private readonly TodoService _service;

            public TodoController(TodoService service)
            {
                _service = service;
            }

            [HttpGet]
            public IActionResult GetAll() => Ok(_service.GetAll());

            [HttpPost]
            public IActionResult Add(string title, DateTime? due)
            {
                var item = _service.Add(title, due);
                return Ok(item);
            }

            [HttpPost("{id}/complete")]
            public IActionResult Complete(int id)
            {
                if (!_service.Complete(id)) return NotFound();
                return NoContent();
            }
        }

        """;

    // ── "Add XML doc comments" ──

    private const string TodoItemDocs = """
        namespace TodoApi.Models;

        /// <summary>
        /// A single task on the todo list.
        /// </summary>
        public class TodoItem
        {
            /// <summary>
            /// Gets or sets the unique identifier of the item.
            /// </summary>
            public int Id { get; set; }

            /// <summary>
            /// Gets or sets the title of the item.
            /// </summary>
            public string Title { get; set; } = "";

            /// <summary>
            /// Gets or sets a value indicating whether the item is done.
            /// </summary>
            public bool IsDone { get; set; }

            /// <summary>
            /// Gets or sets the optional due date.
            /// </summary>
            public DateTime? DueDate { get; set; }

            /// <summary>
            /// Determines whether the item is past its due date and not yet done.
            /// </summary>
            /// <returns><c>true</c> if the item is overdue; otherwise, <c>false</c>.</returns>
            public bool IsOverdue() => !IsDone && DueDate < DateTime.Today;
        }

        """;

    private const string TodoServiceDocs = """
        using System.Text.Json;
        using TodoApi.Models;

        namespace TodoApi.Services;

        /// <summary>
        /// Stores todo items in a JSON file on disk.
        /// </summary>
        public class TodoService
        {
            private const string StorePath = "todos.json";

            /// <summary>
            /// Loads every todo item from the store.
            /// </summary>
            /// <returns>The stored items, or an empty list if the store does not exist yet.</returns>
            public List<TodoItem> GetAll()
            {
                if (!File.Exists(StorePath)) return new();
                var json = File.ReadAllText(StorePath);
                return JsonSerializer.Deserialize<List<TodoItem>>(json) ?? new();
            }

            /// <summary>
            /// Adds a new todo item and saves the store.
            /// </summary>
            /// <param name="title">The title of the new item.</param>
            /// <param name="due">The optional due date.</param>
            /// <returns>The item that was added.</returns>
            public TodoItem Add(string title, DateTime? due)
            {
                var items = GetAll();
                var item = new TodoItem { Id = items.Count + 1, Title = title, DueDate = due };
                items.Add(item);
                Save(items);
                return item;
            }

            /// <summary>
            /// Marks a todo item as done.
            /// </summary>
            /// <param name="id">The identifier of the item.</param>
            /// <returns><c>true</c> if the item was found; otherwise, <c>false</c>.</returns>
            public bool Complete(int id)
            {
                var items = GetAll();
                var item = items.FirstOrDefault(i => i.Id == id);
                if (item == null) return false;
                item.IsDone = true;
                Save(items);
                return true;
            }

            /// <summary>
            /// Writes the items to the store, replacing its contents.
            /// </summary>
            /// <param name="items">The items to save.</param>
            private void Save(List<TodoItem> items)
            {
                var json = JsonSerializer.Serialize(items);
                File.WriteAllText(StorePath, json);
            }
        }

        """;

    private const string TodoControllerDocs = """
        using Microsoft.AspNetCore.Mvc;
        using TodoApi.Models;
        using TodoApi.Services;

        namespace TodoApi.Controllers;

        /// <summary>
        /// HTTP endpoints for reading and updating todo items.
        /// </summary>
        [ApiController]
        [Route("api/todos")]
        public class TodoController : ControllerBase
        {
            private readonly TodoService _service;

            /// <summary>
            /// Initializes a new instance of the <see cref="TodoController"/> class.
            /// </summary>
            /// <param name="service">The service that stores todo items.</param>
            public TodoController(TodoService service)
            {
                _service = service;
            }

            /// <summary>
            /// Gets every todo item.
            /// </summary>
            [HttpGet]
            public IActionResult GetAll() => Ok(_service.GetAll());

            /// <summary>
            /// Creates a todo item.
            /// </summary>
            /// <param name="title">The title of the new item.</param>
            /// <param name="due">The optional due date.</param>
            [HttpPost]
            public IActionResult Add(string title, DateTime? due)
            {
                var item = _service.Add(title, due);
                return Ok(item);
            }

            /// <summary>
            /// Marks a todo item as done.
            /// </summary>
            /// <param name="id">The identifier of the item.</param>
            [HttpPost("{id}/complete")]
            public IActionResult Complete(int id)
            {
                if (!_service.Complete(id)) return NotFound();
                return NoContent();
            }
        }

        """;

    // ── "Convert to async/await" ──

    private const string TodoServiceAsync = """
        using System.Text.Json;
        using TodoApi.Models;

        namespace TodoApi.Services;

        public class TodoService
        {
            private const string StorePath = "todos.json";

            public async Task<List<TodoItem>> GetAllAsync()
            {
                if (!File.Exists(StorePath)) return new();
                await using var stream = File.OpenRead(StorePath);
                return await JsonSerializer.DeserializeAsync<List<TodoItem>>(stream) ?? new();
            }

            public async Task<TodoItem> AddAsync(string title, DateTime? due)
            {
                var items = await GetAllAsync();
                var item = new TodoItem { Id = items.Count + 1, Title = title, DueDate = due };
                items.Add(item);
                await SaveAsync(items);
                return item;
            }

            public async Task<bool> CompleteAsync(int id)
            {
                var items = await GetAllAsync();
                var item = items.FirstOrDefault(i => i.Id == id);
                if (item == null) return false;
                item.IsDone = true;
                await SaveAsync(items);
                return true;
            }

            private async Task SaveAsync(List<TodoItem> items)
            {
                await using var stream = File.Create(StorePath);
                await JsonSerializer.SerializeAsync(stream, items);
            }
        }

        """;

    private const string TodoControllerAsync = """
        using Microsoft.AspNetCore.Mvc;
        using TodoApi.Models;
        using TodoApi.Services;

        namespace TodoApi.Controllers;

        [ApiController]
        [Route("api/todos")]
        public class TodoController : ControllerBase
        {
            private readonly TodoService _service;

            public TodoController(TodoService service)
            {
                _service = service;
            }

            [HttpGet]
            public async Task<IActionResult> GetAll() => Ok(await _service.GetAllAsync());

            [HttpPost]
            public async Task<IActionResult> Add(string title, DateTime? due)
            {
                var item = await _service.AddAsync(title, due);
                return Ok(item);
            }

            [HttpPost("{id}/complete")]
            public async Task<IActionResult> Complete(int id)
            {
                if (!await _service.CompleteAsync(id)) return NotFound();
                return NoContent();
            }
        }

        """;

    // ── "Add input validation" ──

    private const string TodoItemValidate = """
        using System.ComponentModel.DataAnnotations;

        namespace TodoApi.Models;

        public class TodoItem
        {
            public int Id { get; set; }

            [Required]
            [StringLength(200, MinimumLength = 1)]
            public string Title { get; set; } = "";

            public bool IsDone { get; set; }
            public DateTime? DueDate { get; set; }

            public bool IsOverdue() => !IsDone && DueDate < DateTime.Today;
        }

        """;

    private const string TodoServiceValidate = """
        using System.Text.Json;
        using TodoApi.Models;

        namespace TodoApi.Services;

        public class TodoService
        {
            private const string StorePath = "todos.json";

            public List<TodoItem> GetAll()
            {
                if (!File.Exists(StorePath)) return new();
                var json = File.ReadAllText(StorePath);
                return JsonSerializer.Deserialize<List<TodoItem>>(json) ?? new();
            }

            public TodoItem Add(string title, DateTime? due)
            {
                if (string.IsNullOrWhiteSpace(title))
                    throw new ArgumentException("Title is required.", nameof(title));
                if (title.Length > 200)
                    throw new ArgumentException("Title must be 200 characters or fewer.", nameof(title));

                var items = GetAll();
                var item = new TodoItem { Id = items.Count + 1, Title = title.Trim(), DueDate = due };
                items.Add(item);
                Save(items);
                return item;
            }

            public bool Complete(int id)
            {
                if (id <= 0) return false;

                var items = GetAll();
                var item = items.FirstOrDefault(i => i.Id == id);
                if (item == null) return false;
                item.IsDone = true;
                Save(items);
                return true;
            }

            private void Save(List<TodoItem> items)
            {
                ArgumentNullException.ThrowIfNull(items);
                var json = JsonSerializer.Serialize(items);
                File.WriteAllText(StorePath, json);
            }
        }

        """;

    private const string TodoControllerValidate = """
        using Microsoft.AspNetCore.Mvc;
        using TodoApi.Models;
        using TodoApi.Services;

        namespace TodoApi.Controllers;

        [ApiController]
        [Route("api/todos")]
        public class TodoController : ControllerBase
        {
            private readonly TodoService _service;

            public TodoController(TodoService service)
            {
                _service = service ?? throw new ArgumentNullException(nameof(service));
            }

            [HttpGet]
            public IActionResult GetAll() => Ok(_service.GetAll());

            [HttpPost]
            public IActionResult Add(string title, DateTime? due)
            {
                if (string.IsNullOrWhiteSpace(title))
                    return BadRequest("Title is required.");
                if (due < DateTime.Today)
                    return BadRequest("Due date cannot be in the past.");

                var item = _service.Add(title, due);
                return Ok(item);
            }

            [HttpPost("{id}/complete")]
            public IActionResult Complete(int id)
            {
                if (id <= 0) return BadRequest("Id must be positive.");
                if (!_service.Complete(id)) return NotFound();
                return NoContent();
            }
        }

        """;
}
