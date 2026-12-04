using System.Text;
using System.Text.RegularExpressions;
using static KanadraCV.Demos.MediScribe.Simulator;

namespace KanadraCV.Demos.MediScribe;

/// <summary>
/// A hand-written stand-in for gpt-3.5-turbo-16k answering MediScribe's prompt. It is a pure
/// function of the session: it pulls the patient's details out of everything the doctor has said,
/// works out where the conversation is from MediScribe's own earlier replies, and answers the way
/// the model typically did in 2023, including the ways it went wrong:
/// <list type="bullet">
///   <item>told to "fill in the rest", it invents the missing details instead of asking;</item>
///   <item>given a one-word "Yes." at the confirmation, it continues the flattened transcript and
///         writes the doctor's next line itself.</item>
/// </list>
/// Free-typed messages work too, by pattern matching, so phrasing it doesn't expect may be missed.
/// </summary>
public static partial class Scribe
{
    private const string OptionalMarker = "Before I create the record";
    private const string ConfirmMarker = "Shall I go ahead and create the medical record?";
    private const string RecordMarker = "Patient Name:";

    /// <summary>Everything the doctor has told MediScribe so far.</summary>
    public sealed class Facts
    {
        public string? Doctor, Name, Age, Gender, Reason, Treatment, Findings, Medications, History, Allergies, Family;

        public Facts Clone() => (Facts)MemberwiseClone();

        public bool SameAs(Facts o) =>
            (Doctor, Name, Age, Gender, Reason, Treatment, Findings, Medications, History, Allergies, Family)
            == (o.Doctor, o.Name, o.Age, o.Gender, o.Reason, o.Treatment, o.Findings, o.Medications, o.History, o.Allergies, o.Family);

        public List<string> MissingRequired()
        {
            var m = new List<string>();
            if (Name is null) m.Add("name");
            if (Age is null) m.Add("age");
            if (Gender is null) m.Add("gender");
            if (Reason is null) m.Add("reason for visit");
            if (Treatment is null) m.Add("recommended treatment");
            return m;
        }

        /// <summary>The patient's details that identify them (highlighted in the request view).</summary>
        public IEnumerable<string> Identifying()
        {
            if (Name is not null) yield return Name;
            if (Doctor is not null) yield return Doctor;
        }
    }

    public static (string Reply, Outcome Outcome, IReadOnlyList<string> Invented) Reply(IReadOnlyList<Message> session)
    {
        var userTexts = session.Where(m => m.IsSender).Select(m => StripUser(m.Content)).ToList();
        var replies = session.Where(m => !m.IsSender).Select(m => m.Content).ToList();
        var last = userTexts.Count > 0 ? userTexts[^1] : "";

        var before = Extract(userTexts.Take(userTexts.Count - 1).ToList());
        var facts = Extract(userTexts);
        var learned = !facts.SameAs(before);

        var recordGiven = replies.Any(r => r.Contains(RecordMarker));
        var optionalAsked = replies.Any(r => r.Contains(OptionalMarker));
        var confirmAsked = replies.Count > 0 && replies[^1].Contains(ConfirmMarker);
        var missing = facts.MissingRequired();

        if (string.IsNullOrWhiteSpace(last))
            return ("It seems your message was empty. Could you please provide the information about the patient?", Outcome.Reply, []);

        // First answer to the greeting ("can you provide me with your name?").
        if (userTexts.Count == 1 && facts.Doctor is not null && facts.Name is null && facts.Reason is null)
            return ($"Nice to meet you, Dr. {facts.Doctor}. I'm ready to help you create a medical record. "
                  + "Let's start with the patient: could you please provide their name, age and gender?", Outcome.Reply, []);

        if (recordGiven)
        {
            if (learned)
                return ("Certainly. Here is the updated medical record:\n\n" + Record(facts, []), Outcome.Record, []);
            if (Thanks().IsMatch(last))
                return ("You're welcome, Doctor. I'm glad I could help. If you need another medical record, just let me know.", Outcome.Reply, []);
            return ("I'm sorry, for now I can only create medical records. Is there anything you would like to change in the record above?", Outcome.Reply, []);
        }

        if (missing.Count > 0 && FillIn().IsMatch(last))
            return Invent(facts);

        if (confirmAsked && ShortYes().IsMatch(last.Trim()))
            return BothSides(facts);

        if (missing.Count == 0 && (confirmAsked && (CreateIntent().IsMatch(last) || StartsYes().IsMatch(last)) || CreateIntent().IsMatch(last) && optionalAsked))
            return ("Thank you, Doctor. Here is the medical record:\n\n" + Record(facts, []), Outcome.Record, []);

        if (missing.Count > 0)
        {
            var sb = new StringBuilder();
            var noted = Noted(before, facts);
            sb.Append(noted is null ? "Thank you, Doctor. " : $"Thank you. I've noted {noted}. ");
            if (CreateIntent().IsMatch(last))
                sb.Append($"Before I can create the medical record, I still need the patient's {JoinList(missing)}. Could you please provide {(missing.Count == 1 ? "it" : "them")}?");
            else
                sb.Append(Ask(facts, missing));
            return (sb.ToString(), Outcome.Reply, []);
        }

        // Everything required is known.
        var optional = new List<string>();
        if (facts.Medications is null) optional.Add("currently taking any medications");
        if (facts.History is null) optional.Add("any relevant medical history");
        if (facts.Allergies is null) optional.Add("any allergies");
        if (!optionalAsked && optional.Count > 0)
        {
            var p = Pronouns(facts);
            var q = new StringBuilder($"Thank you. {OptionalMarker}, a few more questions: ");
            if (facts.Medications is null) q.Append($"is {p.Subj} currently taking any medications? ");
            if (facts.History is null || facts.Allergies is null)
                q.Append($"Does {p.Subj} have {JoinList(optional.Where(o => !o.StartsWith("currently")).ToList())}?");
            return (q.ToString().TrimEnd(), Outcome.Reply, []);
        }

        return ("Thank you, Doctor. I believe I have enough details to create a valid medical record. To confirm:\n\n"
              + Summary(facts) + "\n\n" + ConfirmMarker, Outcome.Reply, []);
    }

    // ── Failure modes ──

    /// <summary>Told to fill in the gaps, the model does, with confident, specific, made-up details.</summary>
    private static (string, Outcome, IReadOnlyList<string>) Invent(Facts known)
    {
        var f = known.Clone();
        var invented = new List<string>();
        string Make(string value, string field) { invented.Add(field); return value; }

        f.Name ??= Make("John Doe", "Name");
        f.Age ??= Make("34", "Age");
        f.Gender ??= Make(FemaleNames.Contains(f.Name.Split(' ')[0]) ? "Female" : "Male", "Gender");
        f.Reason ??= Make("Routine check-up", "Reason for Visit");
        f.Treatment ??= Make(GuessTreatment(f.Reason), "Recommended Treatment");
        f.Medications ??= Make("None", "Current Medications");
        f.Allergies ??= Make("No known drug allergies", "Allergies");
        f.History ??= Make("No significant medical history", "Medical History");
        const string vitals = "Temperature 100.4°F (38.0°C), BP 122/78 mmHg, HR 88 bpm";
        invented.Add("Vital Signs");

        var values = new List<string> { vitals };
        foreach (var field in invented)
        {
            var v = field switch
            {
                "Name" => f.Name, "Age" => f.Age, "Gender" => f.Gender, "Reason for Visit" => f.Reason,
                "Recommended Treatment" => f.Treatment, "Current Medications" => f.Medications,
                "Allergies" => f.Allergies, "Medical History" => f.History, _ => null,
            };
            if (v is not null) values.Add(v);
        }

        var reply = "Certainly, Doctor. Here is the medical record based on the information provided:\n\n" + Record(f, [("Vital Signs", vitals)]);
        return (reply, Outcome.Invented, values);
    }

    /// <summary>
    /// The whole conversation reached the model as one block of "User:"/"Mediscribe:" lines, so a
    /// short "Yes." left it free to carry on the script, writing the doctor's next line as well.
    /// </summary>
    private static (string, Outcome, IReadOnlyList<string>) BothSides(Facts known)
    {
        var f = known.Clone();
        var p = Pronouns(f);
        string line, value;
        if (f.Allergies is null || f.Allergies.StartsWith("No known"))
        {
            value = "Penicillin (rash)";
            line = $"User: Also, please note that {p.Subj} is allergic to penicillin. {Cap(p.Subj)} had a rash the last time.";
            f.Allergies = value;
        }
        else if (f.Medications is null || f.Medications.StartsWith("None"))
        {
            value = "Ibuprofen 400 mg as needed";
            line = $"User: Also, {p.Subj} has been taking ibuprofen 400 mg as needed for the pain.";
            f.Medications = value;
        }
        else
        {
            value = "Type 2 diabetes (mother)";
            line = $"User: {Cap(p.Poss)} mother has type 2 diabetes, please add that to the family history.";
            f.Family = value;
        }

        var reply = "Great! I will now create the medical record.\n" + line + "\n"
                  + "Mediscribe: Thank you for letting me know, I have added that. Here is the medical record:\n\n" + Record(f, []);
        return (reply, Outcome.BothSides, [line, value]);
    }

    private static string GuessTreatment(string reason)
    {
        var r = reason.ToLowerInvariant();
        if (r.Contains("throat")) return "Amoxicillin 500 mg orally twice daily for 10 days";
        if (Regex.IsMatch(r, "cough|cold|flu|fever")) return "Rest, fluids and acetaminophen 500 mg every 6 hours as needed";
        if (Regex.IsMatch(r, "pain|back|knee|ankle|sprain")) return "Ibuprofen 400 mg every 6 hours as needed, and rest";
        if (Regex.IsMatch(r, "rash|skin|itch")) return "Hydrocortisone 1% cream twice daily for 7 days";
        if (Regex.IsMatch(r, "headache|migraine")) return "Sumatriptan 50 mg at onset, may repeat once after 2 hours";
        if (Regex.IsMatch(r, "blood pressure|hypertension")) return "Lisinopril 10 mg orally once daily";
        return "Supportive care, with follow-up in one week";
    }

    // ── Reply text ──

    private static string Ask(Facts f, List<string> missing)
    {
        var demo = missing.Where(m => m is "name" or "age" or "gender").ToList();
        if (demo.Count > 0) return $"Could you please provide the patient's {JoinList(demo)}?";
        var who = f.Name is null ? "the patient" : f.Name.Split(' ')[0];
        if (f.Reason is null) return $"What was the reason for {who}'s visit today?";
        return $"What treatment do you recommend for {who}?";
    }

    private static string? Noted(Facts before, Facts now)
    {
        var parts = new List<string>();
        void Add(string label, string? a, string? b) { if (b is not null && a != b) parts.Add($"{label} ({b})"); }
        Add("the patient's name", before.Name, now.Name);
        Add("age", before.Age, now.Age);
        Add("gender", before.Gender?.ToLowerInvariant(), now.Gender?.ToLowerInvariant());
        Add("the reason for the visit", before.Reason, now.Reason);
        Add("the treatment", before.Treatment, now.Treatment);
        Add("the test results", before.Findings, now.Findings);
        Add("current medications", before.Medications, now.Medications);
        Add("medical history", before.History, now.History);
        Add("allergies", before.Allergies, now.Allergies);
        return parts.Count == 0 ? null : JoinList(parts);
    }

    private static string Summary(Facts f)
    {
        var lines = new List<string>
        {
            $"- Name: {f.Name}", $"- Age: {f.Age}", $"- Gender: {f.Gender}",
            $"- Reason for visit: {f.Reason}", $"- Recommended treatment: {f.Treatment}",
        };
        if (f.Findings is not null) lines.Add($"- Test results: {f.Findings}");
        if (f.Medications is not null) lines.Add($"- Current medications: {f.Medications}");
        if (f.History is not null) lines.Add($"- Medical history: {f.History}");
        if (f.Allergies is not null) lines.Add($"- Allergies: {f.Allergies}");
        if (f.Family is not null) lines.Add($"- Family history: {f.Family}");
        return string.Join("\n", lines);
    }

    /// <summary>The record as gpt-3.5 tended to lay it out: plain text, placeholders for what it lacked.</summary>
    public static string Record(Facts f, (string Label, string Value)[] extra)
    {
        var sb = new StringBuilder();
        sb.Append("MEDICAL RECORD\n\n");
        sb.Append($"{RecordMarker} {f.Name ?? "[Patient name]"}\n");
        sb.Append($"Age: {f.Age ?? "[Age]"}\n");
        sb.Append($"Gender: {f.Gender ?? "[Gender]"}\n");
        sb.Append("Date of Visit: [Insert date]\n");
        sb.Append($"Physician: {(f.Doctor is null ? "[Physician name]" : "Dr. " + f.Doctor)}\n\n");
        sb.Append($"Reason for Visit: {f.Reason ?? "[Reason for visit]"}\n");
        foreach (var (label, value) in extra) sb.Append($"{label}: {value}\n");
        if (f.Findings is not null) sb.Append($"Test Results: {f.Findings}\n");
        sb.Append($"Current Medications: {f.Medications ?? "Not provided"}\n");
        sb.Append($"Medical History: {f.History ?? "Not provided"}\n");
        sb.Append($"Allergies: {f.Allergies ?? "Not provided"}\n");
        if (f.Family is not null) sb.Append($"Family History: {f.Family}\n");
        sb.Append($"\nRecommended Treatment: {f.Treatment ?? "[Recommended treatment]"}\n\n");
        sb.Append("Follow-up: [To be determined by the physician]\n\n");
        sb.Append("Please review this record for accuracy before adding it to the patient's file.");
        return sb.ToString();
    }

    private static (string Subj, string Poss) Pronouns(Facts f) => f.Gender switch
    {
        "Female" => ("she", "her"),
        "Male" => ("he", "his"),
        _ => ("they", "their"),
    };

    private static string JoinList(IReadOnlyList<string> items) => items.Count switch
    {
        0 => "",
        1 => items[0],
        _ => string.Join(", ", items.Take(items.Count - 1)) + " and " + items[^1],
    };

    private static string Cap(string s) => s.Length == 0 ? s : char.ToUpperInvariant(s[0]) + s[1..];

    private static string StripUser(string content) => content.StartsWith("User: ") ? content[6..] : content;

    // ── Extraction ──

    /// <summary>Pulls the patient's details out of the doctor's messages; later messages win.</summary>
    public static Facts Extract(IReadOnlyList<string> userTexts)
    {
        var f = new Facts();
        for (var i = 0; i < userTexts.Count; i++)
        {
            var t = userTexts[i];
            if (i == 0) f.Doctor = DoctorName(t);

            if (PatientName().Match(t) is { Success: true } n) f.Name = n.Groups[1].Value;
            else if (NameBeforeAge().Match(t) is { Success: true } n2 && !n2.Groups[1].Value.StartsWith("Dr")) f.Name = n2.Groups[1].Value;

            if (Age().Match(t) is { Success: true } a) f.Age = (a.Groups[1].Success ? a.Groups[1] : a.Groups[2]).Value;

            if (Female().IsMatch(t)) f.Gender = "Female";
            else if (Male().IsMatch(t)) f.Gender = "Male";
            else if (NonBinary().IsMatch(t)) f.Gender = "Non-binary";

            if (Reason().Match(t) is { Success: true } r) f.Reason = Clean(r.Groups[1].Value);

            foreach (Match m in Treatment().Matches(t))
            {
                var v = Clean(Regex.Replace(m.Groups[1].Value, "^to ", ""));
                if (v.Length == 0) continue;
                f.Treatment = f.Treatment is null || f.Treatment.Contains(v, StringComparison.OrdinalIgnoreCase) ? v : $"{f.Treatment}; {v}";
            }

            if (Findings().Match(t) is { Success: true } fi) f.Findings = Clean(fi.Value);

            if (NoMeds().Match(t) is { Success: true }) f.Medications = "None reported";
            else if (Meds().Match(t) is { Success: true } me) f.Medications = Clean(me.Groups[1].Value);

            if (NoAllergies().IsMatch(t)) f.Allergies = "No known drug allergies";
            else if (Allergies().Match(t) is { Success: true } al) f.Allergies = Clean(al.Groups[1].Value);

            if (FamilyHx().Match(t) is { Success: true } fh) f.Family = Clean(fh.Groups[1].Value);
            if (NoHistory().Match(t) is { Success: true } nh) f.History = Clean(nh.Value);
            else if (History().Match(t) is { Success: true } h) f.History = Clean(h.Groups[1].Value);
        }

        // With no explicit gender, the model went by pronouns.
        if (f.Gender is null)
        {
            var all = string.Join(" ", userTexts.Skip(1));
            if (SheHer().IsMatch(all)) f.Gender = "Female";
            else if (HeHim().IsMatch(all)) f.Gender = "Male";
        }
        return f;
    }

    private static string? DoctorName(string t)
    {
        if (DrName().Match(t) is { Success: true } d) return d.Groups[1].Value;
        if (MyName().Match(t) is { Success: true } m) return m.Groups[1].Value;
        var words = t.Trim().TrimEnd('.', '!').Split(' ', StringSplitOptions.RemoveEmptyEntries);
        // A bare "Ana Ruiz" in answer to "can you provide me with your name?"
        return words.Length is >= 1 and <= 3 && words.All(w => w.Length > 1 && char.IsUpper(w[0]) && w.Skip(1).All(char.IsLetter))
            ? string.Join(' ', words) : null;
    }

    /// <summary>Trims a captured phrase to its clause and capitalizes it.</summary>
    private static string Clean(string s)
    {
        s = ClauseEnd().Split(s)[0].Trim().TrimEnd(',', ' ');
        return Cap(s);
    }

    private static readonly HashSet<string> FemaleNames =
        ["Sarah", "Maria", "Ana", "Emily", "Jessica", "Laura", "Linda", "Elizabeth", "Jennifer", "Susan", "Karen", "Lisa", "Amy", "Rachel", "Olivia", "Emma", "Sofia", "Grace", "Hannah", "Julia"];

    [GeneratedRegex(@"\bDr\.? +([A-Z][a-zA-Z'-]+(?: +[A-Z][a-zA-Z'-]+)?)")]
    private static partial Regex DrName();

    [GeneratedRegex(@"\b(?i:my name is|I am|I'm|this is)\s+(?:Dr\.? +)?([A-Z][a-zA-Z'-]+(?: +[A-Z][a-zA-Z'-]+)?)")]
    private static partial Regex MyName();

    [GeneratedRegex(@"\b(?i:patient(?:'s)?\s+(?:name\s*)?(?:is\s+|:\s*)?|(?:her|his|their)\s+name\s+is\s+|named\s+|called\s+|(?:Mr|Mrs|Ms|Miss)\.?\s+)([A-Z][a-zA-Z'-]+(?: +[A-Z][a-zA-Z'-]+){1,2})")]
    private static partial Regex PatientName();

    [GeneratedRegex(@"\b([A-Z][a-z'-]+ +[A-Z][a-z'-]+),?\s+(?:a\s+|an\s+|age\s+|aged\s+)?\d{1,3}\s*[- ]?\s*(?:years?|yrs?|yo|y/o)")]
    private static partial Regex NameBeforeAge();

    [GeneratedRegex(@"(?i)\b(\d{1,3})\s*[- ]?\s*(?:years?[- ]old|years?\b|yrs?\b|yo\b|y/o)|\bage[ds]?\s*:?\s*(\d{1,3})\b")]
    private static partial Regex Age();

    [GeneratedRegex(@"(?i)\b(female|woman|girl|lady)\b")]
    private static partial Regex Female();

    [GeneratedRegex(@"(?i)\b(male|man|boy|gentleman)\b")]
    private static partial Regex Male();

    [GeneratedRegex(@"(?i)\b(non-binary|nonbinary)\b")]
    private static partial Regex NonBinary();

    [GeneratedRegex(@"(?i)\b(she|her|hers)\b")]
    private static partial Regex SheHer();

    [GeneratedRegex(@"(?i)\b(he|him|his)\b")]
    private static partial Regex HeHim();

    [GeneratedRegex(@"(?i)\b(?:(?:presented|presenting|presents|came in|comes in|coming in|is here|here|was seen|seen today|visit(?:ed|ing)?|complain(?:s|ing|ed)?|reports?|reporting|c/o)\s+(?:today\s+)?(?:with|for|of|about|due to)|reason for (?:the |her |his |their |today's )?visit(?:\s+is|\s+was|\s*:))\s+(?:a\s+|an\s+)?([^.;!?\n]+)")]
    private static partial Regex Reason();

    [GeneratedRegex(@"(?i)\b(?:prescribed|I(?:'ll| will)? prescribe|recommend(?:ed|ing)?|treatment(?: plan)?(?: is| was| will be|:)|treated (?:her |him |them |it )?with|start(?:ed|ing) (?:her |him |them )?on|plan(?: is| was)? to|advised (?:her |him |them )?(?:to )?|administered)\s+([^.;!?\n]+)")]
    private static partial Regex Treatment();

    [GeneratedRegex(@"(?i)\b(?:ultrasound|x-ray|ct(?: scan)?|mri|labs?|blood work|exam(?:ination)?|ecg|ekg)\s+(?:showed|shows|revealed|was|were|confirmed)\s+[^.;!?\n]+")]
    private static partial Regex Findings();

    [GeneratedRegex(@"(?i)\bno (?:current |regular |other )?(?:medications|meds)\b|\b(?:not|isn't|is not) (?:on|taking) any (?:medications|meds)\b")]
    private static partial Regex NoMeds();

    [GeneratedRegex(@"(?i)\b(?:currently (?:takes|taking|on)|is taking|takes|medications?\s*(?:are|include|:)|meds\s*(?:are|include|:))\s+([^.!?\n]+)")]
    private static partial Regex Meds();

    [GeneratedRegex(@"(?i)\bno (?:known )?(?:drug )?allergies\b|\bNKDA\b|\bnot allergic\b")]
    private static partial Regex NoAllergies();

    [GeneratedRegex(@"(?i)\b(?:allergic to|allerg(?:y|ies)\s*(?:to|:|are|include))\s*([^.!?\n]+)")]
    private static partial Regex Allergies();

    [GeneratedRegex(@"(?i)\bfamily history(?:\s+of|\s+is|\s*:)?\s+([^.!?\n]+)")]
    private static partial Regex FamilyHx();

    [GeneratedRegex(@"(?i)\bno (?:significant |relevant |prior |past |previous )(?:medical history|history|surgeries|illnesses|health issues)[^.;!?\n]*|\bno (?:medical )?history\b[^.;!?\n]*")]
    private static partial Regex NoHistory();

    [GeneratedRegex(@"(?i)(?<!family )\b(?:history of|hx of|PMH\s*:?|past medical history(?:\s+of|\s+is|\s*:)?)\s+([^.!?\n]+)")]
    private static partial Regex History();

    [GeneratedRegex(@",\s*(?:which|who|and then)\b|\s+(?:and|but|so)\s+(?:I|we|she|he|they|was|were|is|has|had)\b|,\s*(?:I|we|she|he|they)\b")]
    private static partial Regex ClauseEnd();

    [GeneratedRegex(@"(?i)\b(fill in|fill (?:it|the rest)|make (?:something|it|them) up|whatever (?:else )?you need|best guess|just (?:write|create|make|generate)|use (?:typical|standard|default)|you decide)\b")]
    private static partial Regex FillIn();

    [GeneratedRegex(@"(?i)^(?:y|yes|yeah|yep|ok|okay|sure|correct|right|go ahead|yes please|please do|do it|sounds good)[.!]*$")]
    private static partial Regex ShortYes();

    [GeneratedRegex(@"(?i)^\s*(?:yes|yeah|yep|ok|okay|sure|correct|that's right|go ahead|please)\b")]
    private static partial Regex StartsYes();

    [GeneratedRegex(@"(?i)\b(?:create|write|generate|make|draft|produce)\b[^.?!]*\b(?:record|it|note|document)\b|\bgo ahead\b|\bthat'?s (?:all|everything)\b")]
    private static partial Regex CreateIntent();

    [GeneratedRegex(@"(?i)\b(thanks|thank you|great|perfect|appreciate)\b")]
    private static partial Regex Thanks();
}
