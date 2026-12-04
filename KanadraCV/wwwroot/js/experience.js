function highlightJobsForYear(year) {
    document.querySelectorAll(".job-box").forEach(box => {
        let years = box.getAttribute("data-years").split(",").map(y => parseInt(y.trim()));
        if (years.includes(year)) {
            box.classList.add("highlight");
        } else {
            box.classList.remove("highlight");
        }
    });
}

function highlightYearsForJob(jobId) {
    let jobElement = document.getElementById(jobId);
    let years = jobElement.getAttribute("data-years").split(",").map(y => parseInt(y.trim()));

    document.querySelectorAll(".timeline-dot").forEach(dot => {
        let dotYear = parseInt(dot.getAttribute("data-year"));
        if (years.includes(dotYear)) {
            dot.classList.add("highlight");
        } else {
            dot.classList.remove("highlight");
        }
    });
}

function resetHighlight() {
    document.querySelectorAll(".job-box").forEach(box => box.classList.remove("highlight"));
    document.querySelectorAll(".timeline-dot").forEach(dot => dot.classList.remove("highlight"));
}
