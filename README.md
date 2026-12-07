# CampusCare

CampusCare is a campus-operations issue desk for students, staff, and facilities teams. It turns scattered maintenance reports into a prioritized queue with clear locations, accountable status updates, and an explainable way to decide what needs attention first.

## The problem

When students and staff notice a broken fixture, an access barrier, a safety concern, or an unreliable campus service, reports can arrive through disconnected channels. Operations teams may not have a consistent view of impact, which makes it hard to spot urgent issues and communicate progress.

## The solution

CampusCare gives a campus team one practical place to review reports and move them toward resolution:

- Submit a report with its category, location, affected population, service impact, and safety concern.
- Automatically calculate a priority score and response target. Safety risk is weighted most heavily; the full scoring logic is visible in **Insights**.
- Review a ranked priority queue and a searchable issue desk; filter by status and priority.
- See location hotspots ranked by the combined priority of unresolved reports, including safety flags, and open a location's matching reports directly.
- Update report status and see dashboard metrics refresh immediately.
- Detect likely duplicate reports using matching category, building, nearby room, and shared description terms. The submitter is asked before a possible duplicate is added.
- See a category breakdown, a seven-day activity chart, and an operational prompt based on open reports.
- Export the complete report list as CSV.

## Approach and logic

This prototype deliberately uses explainable rules rather than claiming to predict outcomes with AI. The score is the sum of:

| Signal | Points |
| --- | ---: |
| Immediate safety concern | +45 |
| Number of people affected | +4 to +25 |
| Service disruption | +3 to +25 |
| Category risk | +8 to +20 |

The total is capped at 100. Scores of 75+ are **Urgent**, 55–74 **High**, 35–54 **Medium**, and 0–34 **Low**. Indicative response targets are 1 hour, 4 hours, 24 hours, and 72 hours respectively. These are prioritization guidance for the demo, not service guarantees; staff should verify each report and apply their judgment.

Possible duplicates are suggestions, not automatic rejections. A report is considered a possible match only when it is unresolved, shares a category and building (and compatible room if present), and has overlapping title/description terms.

Location hotspots group building names without regard to letter case and sum the scores of unresolved reports. They identify where work is concentrated; the total is not a building-level safety rating.

## Technology

- HTML, CSS, and vanilla JavaScript; no runtime framework or third-party API.
- Browser `localStorage` keeps reports in the current browser profile. Anyone with access to that profile can see them; the app does not upload or share reports across devices.
- CSV download is generated client-side.
- Static files can be hosted on GitHub Pages or any static web host.

## Run locally

Requires Node.js 18 or newer. From the project root:

```bash
npm run dev
```

Open [http://127.0.0.1:4173](http://127.0.0.1:4173). The app uses ES modules, so use HTTP rather than opening `index.html` as a `file://` URL. The local preview server binds only to `127.0.0.1` and serves only the app assets.

The dashboard starts with example records. New reports and status updates are saved in the current browser profile and synchronized between its open tabs; they are not uploaded to a server or synchronized across devices. Use the browser console to reset the demo data:

```js
localStorage.removeItem('campuscare-reports-v1');
location.reload();
```

## Tests

The scoring, priority thresholds, duplicate matching, input validation, report IDs, and CSV safety rules have dependency-free automated tests. With Node.js 18 or newer, run them from the project root:

```bash
npm test
```

## Deploy to Render

Create a **Static Site** connected to the repository. Leave the build command blank and set the publish directory to `.` (the repository root, where `index.html` lives). No start command or backend service is needed.

The included [`render.yaml`](./render.yaml) is an optional Render Blueprint for the same static site. Creating the site from this Blueprint also applies production security response headers; the Content Security Policy in `index.html` remains active for manual Static Site setup.

## Deploy

1. Create a **public** GitHub repository and push these source files to a single branch (for example, `main`).
2. In GitHub, open **Settings → Pages**, choose **Deploy from a branch**, select `main` and `/ (root)`, then save.
3. Wait for the Pages deployment and open the URL GitHub provides. Verify report submission, search/filter, status updates, and CSV export on the published site.

Keep the repository source-only and comfortably below the 10 MB limit. This app has no bundled assets or dependencies. The repository and public deployment must be created from a GitHub account with the participant's authorization; this local project does not publish itself.

## Assumptions and next steps

- One browser profile is a demo workspace; there is no shared database, login, notifications, or real-time multi-user sync.
- Sample reports are illustrative and are stored as initial browser data. Submitted reports should not include sensitive personal information.
- Response targets and category weights are example defaults; a real institution should agree on them with facilities, accessibility, safety, and student representatives.
- A production deployment should add authenticated roles, a secure shared backend, audit history, and institution-approved privacy and escalation practices.
