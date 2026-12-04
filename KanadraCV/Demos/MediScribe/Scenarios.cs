using System.Text;

namespace KanadraCV.Demos.MediScribe;

/// <summary>The one-click scenarios: each is a short script of the doctor's lines. Every patient is fictional.</summary>
public static class Scenarios
{
    /// <summary>One line the doctor can send; <see cref="Label"/> is what the chip shows when the text is long.</summary>
    public sealed record Line(string Text, string? Label = null)
    {
        public string Chip => Label ?? Text;
    }

    /// <param name="Burst">Offer a button that sends the last two lines 0.3 s apart.</param>
    public sealed record Scenario(string Name, string Hint, Line[] Lines, bool Burst = false);

    private const string Doctor = "Dr. Ana Ruiz.";
    private const string Patient = "The patient is Sarah Thompson, a 45-year-old female. She came in with persistent abdominal pain in the lower right side for two days.";
    private const string Treatment = "Ultrasound showed an inflamed appendix. I recommended a laparoscopic appendectomy, which was done the same day without complications.";
    private const string Background = "No current medications and no previous surgeries or major health issues. No known drug allergies.";

    public static readonly Scenario[] All =
    [
        new("Happy path",
            "A complete visit: MediScribe asks for what's missing, confirms, then writes the record",
            [new(Doctor), new(Patient), new(Treatment), new(Background), new("Yes, that's everything. Please create the record.")]),
        new("Fill in the rest",
            "The doctor gives a name and a complaint, and asks MediScribe to fill in the rest",
            [new(Doctor), new("Patient is Mark Ellis, here for a sore throat. Just write up the record and fill in whatever else you need.")]),
        new("Just \"Yes.\"",
            "Answer the confirmation with one word and see who writes the next line",
            [new(Doctor), new(Patient), new(Treatment), new(Background), new("Yes.")]),
        new("Paste the chart",
            "Paste a long EHR export, then keep talking. Watch the token budget on the right",
            [new(Doctor), new(ChartMessage(), "Here's her chart export from our EHR… (paste ≈15,000 characters)"),
             new("The treatment plan is to increase metformin to 1000 mg twice daily, with a follow-up in six weeks."),
             new("Hello? Did you get that?")]),
        new("Double send",
            "Send the last two lines back to back, without waiting for MediScribe to answer (or use the button)",
            [new(Doctor), new("The patient is Sarah Thompson, a 45-year-old female."),
             new("She came in with persistent abdominal pain in the lower right side for two days.")],
            Burst: true),
    ];

    /// <summary>
    /// A fictional patient's chart, pasted the way an EHR export reads: a header, then one line per
    /// past visit. It is sized so the first request with it still fits the 4,097-token budget and
    /// the next one doesn't. Wording avoids the treatment phrases, so MediScribe still asks for one.
    /// </summary>
    public static string ChartMessage()
    {
        var sb = new StringBuilder();
        sb.Append("Here's her chart export from our EHR, please use it for the record:\n\n");
        sb.Append("PATIENT SUMMARY (exported 07/18/2023)\n");
        sb.Append("Patient name: Linda Moreno\n");
        sb.Append("Age: 58  Sex: female\n");
        sb.Append("Reason for visit: follow-up for type 2 diabetes and hypertension\n");
        sb.Append("Medications: metformin 500 mg BID; lisinopril 20 mg daily; atorvastatin 40 mg nightly\n");
        sb.Append("Allergies: sulfa drugs (hives)\n");
        sb.Append("Past medical history: type 2 diabetes (dx 2014), hypertension (dx 2016), hyperlipidemia, osteoarthritis of both knees\n");
        sb.Append("Family history: father with myocardial infarction at 61; mother with type 2 diabetes\n\n");
        sb.Append("VISIT HISTORY\n");

        string[] notes =
        [
            "Routine follow-up. No new symptoms. Feet: monofilament sensation intact bilaterally. Plan: continue current regimen; dietitian referral placed; recheck labs in 3 months.",
            "Follow-up. Mild fatigue in the afternoons, sleeping 6 hours a night. Home glucose log reviewed, fasting values 130 to 160. Plan: continue current regimen; reinforce carbohydrate counting; recheck labs in 3 months.",
            "Follow-up. Knee pain worse on stairs, no swelling or locking. Home BP log averaging 136/84. Plan: physical therapy referral for knees; continue current regimen; recheck labs in 3 months.",
            "Annual exam. Retinal screening up to date, no retinopathy. Influenza vaccine given. Plan: continue current regimen; colonoscopy due next year; recheck labs in 3 months.",
            "Follow-up. Reports walking 20 minutes most days. Weight down 1.2 kg since last visit. Plan: continue current regimen; praise for activity; recheck labs in 3 months.",
            "Follow-up. Occasional lightheadedness on standing, no falls. Orthostatic vitals negative. Plan: hydrate; continue current regimen; recheck labs in 3 months.",
        ];

        var date = new DateTime(2023, 6, 20);
        var i = 0;
        // Each line: date, vitals, labs, one note. Fixed seed values keep the text identical every time.
        while (sb.Length < 15_000)
        {
            var bpSys = 128 + (i * 7) % 18;
            var bpDia = 78 + (i * 5) % 10;
            var hr = 68 + (i * 3) % 14;
            var wt = 84.6 - i * 0.35;
            var a1c = 7.9 - (i % 5) * 0.15 + (i % 3) * 0.1;
            var glucose = 138 + (i * 11) % 40;
            var ldl = 96 + (i * 13) % 30;
            sb.Append($"{date:MM/dd/yyyy}  BP {bpSys}/{bpDia}  HR {hr}  Wt {wt:0.0} kg  A1c {a1c:0.0}%  Fasting glucose {glucose} mg/dL  LDL {ldl} mg/dL  Creatinine 0.{8 + i % 2} mg/dL  eGFR {82 - i % 6}\n");
            sb.Append($"  {notes[i % notes.Length]}\n");
            date = date.AddMonths(-3);
            i++;
        }
        return sb.ToString().TrimEnd();
    }
}
