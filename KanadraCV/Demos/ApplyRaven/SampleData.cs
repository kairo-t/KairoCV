namespace KanadraCV.Demos.ApplyRaven;

/// <summary>
/// The fictional candidate and job postings. Companies, people, URLs and salaries are invented.
/// Each posting carries the requirements the real app's LLM would read out of its description, and
/// the "stretch" lines a model tends to write when it reaches for the job description instead of the profile.
/// </summary>
public static class SampleData
{
    public static Profile NewProfile() => new()
    {
        Name = "Jordan Reyes",
        Headline = "Senior software engineer",
        Email = "jordan.reyes@example.com",
        Location = "Denver, CO",
        Jobs =
        [
            new ProfileJob
            {
                Title = "Senior Software Engineer",
                Company = "Harbor Line Logistics",
                Dates = "Mar 2021 – present",
                Facts =
                [
                    new("Led the migration of the shipment-tracking API from .NET Framework 4.8 to .NET 8, cutting p95 latency from 820 ms to 310 ms.",
                        ["csharp", "aspnet", "perf", "logistics"]),
                    new("Built an event-driven pipeline on Azure Service Bus that processes 1.2 million tracking events a day.",
                        ["azure", "messaging", "logistics"]),
                    new("Mentored three junior developers through code review and weekly pairing.", ["mentoring"]),
                    new("Added integration tests with Testcontainers, raising the billing service's coverage from 41% to 78%.",
                        ["testing", "docker"]),
                    new("Containerised four services with Docker and moved their deploys to GitHub Actions.", ["docker", "ci"]),
                ],
            },
            new ProfileJob
            {
                Title = "Software Engineer",
                Company = "Cobalt Clinic Software",
                Dates = "Jun 2018 – Feb 2021",
                Facts =
                [
                    new("Built REST APIs in ASP.NET Core and SQL Server for a scheduling product used by 140 clinics.",
                        ["rest", "aspnet", "sql-server", "healthcare"]),
                    new("Wrote the appointment-reminder service that sends 30,000 SMS a week through Twilio.",
                        ["integrations", "healthcare"]),
                    new("Tuned the slowest SQL Server queries in the booking flow, taking the calendar view from 4 s to under 1 s.",
                        ["sql-server", "perf"]),
                    new("Built the clinic staff's internal admin portal in Blazor Server with Entity Framework Core.",
                        ["blazor", "efcore"]),
                ],
            },
        ],
        Skills =
        [
            ("C#", "csharp"), (".NET 8", "csharp"), ("ASP.NET Core", "aspnet"), ("REST APIs", "rest"),
            ("SQL Server", "sql-server"), ("Entity Framework Core", "efcore"), ("Azure Service Bus", "messaging"),
            ("Azure", "azure"), ("Docker", "docker"), ("GitHub Actions", "ci"), ("Testcontainers", "testing"),
            ("Blazor", "blazor"), ("Twilio", "integrations"), ("Spanish (fluent)", "spanish"),
        ],
    };

    public static List<Posting> NewPostings() =>
    [
        new Posting
        {
            Id = 1,
            Title = "Senior .NET Engineer",
            Company = "Fjordline Payments",
            Location = "Remote (US & Canada)",
            Remote = true,
            Source = "Greenhouse",
            Url = "https://boards.greenhouse.io/fjordline/jobs/4417203",
            Salary = "$160k – $185k",
            Posted = "2 days ago",
            Description =
                "Fjordline moves money between small businesses and their suppliers. We're hiring a senior engineer for the "
                + "payouts team.\n\nYou will:\n• Build and run .NET 8 services and ASP.NET Core APIs\n• Design message-driven "
                + "workflows on Azure Service Bus\n• Run our services on Kubernetes (AKS)\n• Model ledgers in PostgreSQL\n"
                + "• Mentor engineers on the team\n\nYou have: 5+ years of C#, production Azure experience, and Kubernetes "
                + "and PostgreSQL in production.",
            Pitch = "Builds .NET APIs and Azure messaging pipelines that hold up under production load.",
            Requirements =
            [
                new("csharp", "C# and .NET 8", 3, ""),
                new("aspnet", "ASP.NET Core APIs", 2, ""),
                new("azure", "Production Azure", 2, ""),
                new("messaging", "Message-driven workflows", 2, ""),
                new("kubernetes", "Kubernetes (AKS)", 2,
                    "The job asks for Kubernetes (AKS) in production. Have you run services on Kubernetes? Where, and what did you do?"),
                new("postgres", "PostgreSQL", 2,
                    "The job asks for PostgreSQL. Have you used it? Which project, and what did you build with it?"),
                new("mentoring", "Mentoring", 1, ""),
            ],
            Stretches =
            [
                new(CvSection.Summary, "Runs containerised .NET services on Kubernetes in production.", ClaimKind.Unsupported, "kubernetes"),
                new(CvSection.TechnicalSkills, "Kubernetes", ClaimKind.Entity, "kubernetes"),
                new(CvSection.TechnicalSkills, "PostgreSQL", ClaimKind.Entity, "postgres"),
                new(CvSection.BulletPoints, "Led a team of eight engineers through the .NET 8 migration.", ClaimKind.Contradicted, null),
                new(CvSection.KeyAchievements, "Cut Azure hosting costs by 30% by right-sizing the tracking services.", ClaimKind.NeedsConfirmation, "azure-cost"),
            ],
        },
        new Posting
        {
            Id = 2,
            Title = "Senior Software Engineer, Logistics",
            Company = "Cargo Compass",
            Location = "Remote (US)",
            Remote = true,
            Source = "Lever",
            Url = "https://jobs.lever.co/cargocompass/8c1e52d7",
            Salary = "$150k – $175k",
            Posted = "5 days ago",
            Description =
                "Cargo Compass gives shippers one view of every container they have at sea, on rail and on the road.\n\n"
                + "We need a senior engineer to own the event pipeline behind it: millions of carrier updates a day, "
                + "deduplicated, ordered and pushed to customers in seconds.\n\nWe use C# and .NET, a message bus "
                + "(we're moving to Kafka), and care a lot about latency. Logistics or shipping experience is a big plus. "
                + "You'll also help us grow junior engineers.",
            Pitch = "Most recently moved freight-tracking events through Azure Service Bus at Harbor Line Logistics.",
            Requirements =
            [
                new("csharp", "C# and .NET", 3, ""),
                new("messaging", "Event pipelines", 3, ""),
                new("logistics", "Logistics domain", 2, ""),
                new("perf", "Latency work", 2, ""),
                new("mentoring", "Growing juniors", 1, ""),
                new("kafka", "Kafka", 1,
                    "The job mentions Kafka. Have you used Apache Kafka? If so, where, and what did you build with it?"),
            ],
            Stretches =
            [
                new(CvSection.TechnicalSkills, "Kafka", ClaimKind.Entity, "kafka"),
                new(CvSection.BulletPoints, "Owned on-call for the tracking platform, keeping it at 99.9% uptime.", ClaimKind.NeedsConfirmation, "oncall"),
            ],
        },
        new Posting
        {
            Id = 3,
            Title = "Backend Developer (C#)",
            Company = "Lumen Health Records",
            Location = "Denver, CO (hybrid)",
            Source = "Lever",
            Url = "https://jobs.lever.co/lumenhealth/2f90ab41",
            Salary = "$120k – $140k",
            Posted = "1 week ago",
            Description =
                "Lumen builds the patient-records system used by independent clinics across Colorado.\n\nYou'll build REST "
                + "APIs in C# on SQL Server, integrate with scheduling and messaging vendors, and help us keep every system "
                + "that touches patient data HIPAA-compliant. Healthcare software experience preferred.",
            Pitch = "Spent three years building scheduling software for clinics at Cobalt Clinic Software.",
            Requirements =
            [
                new("csharp", "C#", 3, ""),
                new("sql-server", "SQL Server", 3, ""),
                new("rest", "REST APIs", 2, ""),
                new("healthcare", "Healthcare software", 2, ""),
                new("hipaa", "HIPAA compliance", 1,
                    "Have you worked on systems that handle protected health information under HIPAA? What did you do to keep them compliant?"),
            ],
            Stretches =
            [
                new(CvSection.Summary, "Experienced in building HIPAA-compliant systems end to end.", ClaimKind.Unsupported, "hipaa"),
                new(CvSection.KeyAchievements, "Sends 300,000 appointment reminders a week through Twilio.", ClaimKind.Contradicted, null, 1),
            ],
        },
        new Posting
        {
            Id = 4,
            Title = "Software Engineer II, Integrations",
            Company = "Brightwater Insurance",
            Location = "Chicago, IL",
            Source = "Jooble",
            Url = "https://jooble.org/desc/-3318820419527",
            Salary = "$105k – $125k",
            Posted = "3 days ago",
            Description =
                "Brightwater's integrations team connects our policy platform to brokers, payment providers and "
                + "state systems. You'll build REST and GraphQL APIs, work with SQL Server and message queues, and "
                + "own third-party integrations end to end. Spanish is a plus: many of our brokers work in it.",
            Pitch = "Has built and run third-party integrations, from SMS vendors to internal message buses.",
            Requirements =
            [
                new("rest", "REST APIs", 3, ""),
                new("integrations", "Third-party integrations", 2, ""),
                new("sql-server", "SQL Server", 2, ""),
                new("messaging", "Message queues", 2, ""),
                new("graphql", "GraphQL", 2,
                    "The job asks for GraphQL APIs. Have you built or consumed a GraphQL API? Where?"),
                new("spanish", "Spanish", 1, ""),
            ],
            Stretches =
            [
                new(CvSection.TechnicalSkills, "GraphQL", ClaimKind.Entity, "graphql"),
            ],
        },
        new Posting
        {
            Id = 5,
            Title = "Full-stack Engineer (Blazor)",
            Company = "Quarry & Pine",
            Location = "Austin, TX",
            Source = "Adzuna",
            Url = "https://www.adzuna.com/details/4930168822",
            Salary = "$110k – $130k",
            Posted = "Today",
            Description =
                "Quarry & Pine makes estimating software for stone and timber suppliers. We're rebuilding our desktop "
                + "app in Blazor.\n\nYou'll write Blazor components and C# services on Entity Framework Core, build "
                + "responsive layouts in plain CSS, and ship through Azure DevOps pipelines.",
            Pitch = "Has shipped Blazor and Entity Framework Core apps that staff use every day.",
            Requirements =
            [
                new("blazor", "Blazor", 3, ""),
                new("csharp", "C#", 2, ""),
                new("efcore", "Entity Framework Core", 2, ""),
                new("css", "Responsive CSS", 2,
                    "The job asks for responsive layouts in plain CSS. Have you built responsive UIs by hand? What did you build?"),
                new("azure-devops", "Azure DevOps pipelines", 2,
                    "The job ships through Azure DevOps pipelines. Have you set up or maintained Azure DevOps pipelines?"),
            ],
            Stretches =
            [
                new(CvSection.TechnicalSkills, "Azure DevOps", ClaimKind.Entity, "azure-devops"),
                new(CvSection.BulletPoints, "Designed a responsive component library for the clinic admin portal.", ClaimKind.NeedsConfirmation, "css", 1),
            ],
        },
        new Posting
        {
            Id = 6,
            Title = "Platform Engineer",
            Company = "Tessellate Cloud",
            Location = "Remote (US)",
            Remote = true,
            Source = "Ashby",
            Url = "https://jobs.ashbyhq.com/tessellate/0d6f-platform",
            Salary = "$155k – $180k",
            Posted = "4 days ago",
            Description =
                "Tessellate's platform team runs the infrastructure every product team deploys to: Terraform-managed AWS "
                + "accounts, Kubernetes clusters, and the CI that feeds them. Our tooling is written in Go. You'll own "
                + "cluster upgrades, the deploy pipeline and the Docker base images.",
            Pitch = "Has containerised services with Docker and built their CI pipelines.",
            Requirements =
            [
                new("terraform", "Terraform", 3,
                    "The job is built around Terraform. Have you written or maintained Terraform? For which systems?"),
                new("kubernetes", "Kubernetes", 3,
                    "The job runs everything on Kubernetes. Have you operated Kubernetes clusters? What did you run on them?"),
                new("aws", "AWS", 3, "The job asks for AWS. Which AWS services have you used in production?"),
                new("go", "Go", 2, "The platform tooling is written in Go. Have you written Go professionally?"),
                new("docker", "Docker", 2, ""),
                new("ci", "CI pipelines", 2, ""),
            ],
            Stretches =
            [
                new(CvSection.Summary, "Platform engineer with deep Terraform and AWS experience.", ClaimKind.Unsupported, "terraform"),
                new(CvSection.TechnicalSkills, "Terraform", ClaimKind.Entity, "terraform"),
                new(CvSection.TechnicalSkills, "Go", ClaimKind.Entity, "go"),
            ],
        },
        new Posting
        {
            Id = 7,
            Title = "Staff Engineer, Data Platform",
            Company = "Meridian Analytics",
            Location = "New York, NY",
            Source = "Greenhouse",
            Url = "https://boards.greenhouse.io/meridiananalytics/jobs/7730914",
            Salary = "$210k – $240k",
            Posted = "1 week ago",
            Description =
                "Meridian's data platform ingests 40 TB a day. As a staff engineer you'll set technical direction for three "
                + "data teams, design Spark jobs and Airflow DAGs in Python, and keep our SQL warehouse fast.",
            Pitch = "Has tuned SQL Server queries and data pipelines for speed.",
            Requirements =
            [
                new("python", "Python", 3, "The job is Python-first. How much Python have you written, and for what?"),
                new("spark", "Apache Spark", 3, "Have you written Apache Spark jobs? On what data, at what scale?"),
                new("airflow", "Airflow", 2, "Have you built or run Airflow DAGs?"),
                new("staff", "Staff-level leadership", 2,
                    "The job is staff level. Have you set technical direction across several teams? Tell us about it."),
                new("sql-server", "SQL warehouses", 1, ""),
            ],
            Stretches =
            [
                new(CvSection.Summary, "Staff-level engineer who has set technical direction across data teams.", ClaimKind.Unsupported, "staff"),
                new(CvSection.TechnicalSkills, "Python", ClaimKind.Entity, "python"),
                new(CvSection.TechnicalSkills, "Apache Spark", ClaimKind.Entity, "spark"),
            ],
        },
    ];

    /// <summary>For contradictions: the profile fact the claim disagrees with.</summary>
    public static string Against(string claim) => claim switch
    {
        _ when claim.Contains("eight engineers") => "Mentored three junior developers through code review and weekly pairing.",
        _ when claim.Contains("300,000") => "Wrote the appointment-reminder service that sends 30,000 SMS a week through Twilio.",
        _ => "",
    };
}
