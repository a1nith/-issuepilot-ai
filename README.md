IssuePilot AI

Intelligent GitHub Issue Triage & Prioritization

IssuePilot AI helps open-source maintainers sort incoming GitHub issues. Enter a public repository URL and the app fetches its open issues and uses Gemini to generate structured triage recommendations: category, priority, summary and missing information.

Built by Aahwaanith for Doomsnight ML Sprint 2026, organised by GDG On Campus NSEC.

Live demo: add deployed URL after publishing
Demo video: add link if required
Problem

Maintainers receive bug reports, feature requests, documentation issues and user questions. Reading, categorising, prioritising and labelling each one by hand is slow and inconsistent, and incomplete or duplicate reports are easy to miss.

Features
Feature	Description
Repository analysis	Fetches open issues from any public GitHub repository (pull requests excluded)
Issue classification	Bug, Feature Request, Documentation, Question, Enhancement, Other
Priority detection	Critical, High, Medium or Low, with a short rationale
AI summary	Condenses long issue descriptions
Missing information	Flags absent details such as OS, version or reproduction steps
Suggested labels	Recommends labels from the repository's existing label set
Dashboard	Issue counts and category/priority distribution

Duplicate detection is planned future work.

Priority is an AI-generated recommendation, not an objective fact. Maintainers review every suggestion before acting.

How It Works
Repository URL -> React frontend -> Server API layer -> GitHub REST API (issues)
                                          |
                                          v
                                   Gemini API (structured JSON)
                                          |
                                          v
                                  Validation -> Triage dashboard
Fetch: retrieve open issues (up to 30 per request in the MVP), skipping pull requests.
Prepare: validate the URL, extract owner/repository, handle empty descriptions, clean and bound text.
Analyse: Gemini returns schema-constrained JSON.
Validate: check that categories, priorities and labels are allowed values.
Present: show recommendations with confidence/uncertainty.

Example output (illustrative, not a measured result):

json
{
  "category": "Bug",
  "priority": "High",
  "confidence": 0.91,
  "summary": "PDF uploads cause application crashes.",
  "suggested_labels": ["bug", "high-priority"],
  "missing_information": ["Operating system", "Application version"],
  "reasoning": "The reported behaviour prevents users from completing a core application function."
}
Priority criteria
Priority	Rule
Critical	Security risk, data loss, or app unusable for most users
High	A main feature is broken with no workaround
Medium	Something is broken but has a workaround, or an important improvement
Low	Cosmetic problems, typos, minor suggestions or questions
Tech Stack
React + TypeScript, Tailwind CSS
Node.js server-side API routes (keeps API keys off the browser)
GitHub REST API (issue data)
Gemini API (issue analysis)
Git + GitHub
AI/ML Approach
Pre-trained LLM (Gemini) used for classification, prioritisation and summarisation.
Structured output with a predefined schema; only allowed categories and priorities are accepted.
Suggested labels must come from the repository's existing labels.
Uncertain predictions are marked as uncertain; the model must not invent technical details.
Human-in-the-loop: recommendations are advisory.
Evaluation

A manually labelled sample of GitHub issues is used as the reference. Existing GitHub labels are hidden from the model during testing to avoid label leakage.

Metric	Result
Sample size	to be added
Accuracy	to be added
Precision	to be added
Recall	to be added
F1-score	to be added

Category-wise performance, confusion matrix and known limitations: to be added after testing.

Getting Started

Prerequisites: Node.js (LTS), a Gemini API key, and optionally a GitHub personal access token (raises GitHub API rate limits).

bash
git clone https://github.com/<your-username>/issuepilot-ai.git
cd issuepilot-ai
npm install

Create a .env file (never commit it):

GEMINI_API_KEY=your_key_here
GITHUB_TOKEN=optional_token_here
bash
npm run dev

Check package.json for the exact script names in this project.

Security
API keys are used only on the server and are never exposed in frontend code.
.env is listed in .gitignore.
Limitations
Works with public repositories only.
Analyses a limited number of issues per fetch (MVP).
Output quality depends on the issue text and the model; suggestions need human review.
Future Work
GitHub App integration for authorised workflows
Embedding-based duplicate detection across larger issue histories
Repository-specific label mapping and configurable triage rules
Human feedback loop to improve recommendations
Team assignment suggestions from ownership and past activity
Trend analytics for recurring bugs, components and response times
Screenshots

Add dashboard and issue-analysis screenshots here.

Acknowledgements

Google Developer Groups on Campus, Netaji Subhash Engineering College, the Doomsnight ML Sprint 2026 organisers and mentors, and the open-source maintainers whose public issues make this project possible.
