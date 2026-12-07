export const CATEGORY_POINTS = Object.freeze({
  Facilities: 14,
  Accessibility: 20,
  Electrical: 20,
  Water: 18,
  HVAC: 16,
  IT: 12,
  Cleaning: 8,
  Other: 10,
});

const IMPACT_POINTS = Object.freeze({ '1-5': 4, '6-25': 10, '26-100': 18, '100+': 25 });
const DISRUPTION_POINTS = Object.freeze({ low: 3, medium: 10, high: 18, critical: 25 });
const VALID_STATUSES = new Set(['Open', 'In progress', 'Resolved']);
const VALID_PEOPLE_RANGES = new Set(Object.keys(IMPACT_POINTS));
const VALID_DISRUPTIONS = new Set(Object.keys(DISRUPTION_POINTS));

export function priorityScore(report) {
  const categoryPoints = Object.hasOwn(CATEGORY_POINTS, report.category)
    ? CATEGORY_POINTS[report.category]
    : CATEGORY_POINTS.Other;
  const impactPoints = Object.hasOwn(IMPACT_POINTS, report.people) ? IMPACT_POINTS[report.people] : 4;
  const disruptionPoints = Object.hasOwn(DISRUPTION_POINTS, report.disruption) ? DISRUPTION_POINTS[report.disruption] : 3;
  return Math.min((report.safety === true ? 45 : 0) + impactPoints + disruptionPoints + categoryPoints, 100);
}

export function priorityFromScore(score) {
  if (!Number.isFinite(score)) throw new TypeError('Priority score must be a finite number.');
  if (score >= 75) return 'Urgent';
  if (score >= 55) return 'High';
  if (score >= 35) return 'Medium';
  return 'Low';
}

export function priorityFor(report) {
  return priorityFromScore(priorityScore(report));
}

export function rankHotspots(reports) {
  const hotspots = new Map();
  for (const report of reports) {
    if (report.status === 'Resolved') continue;
    const building = report.building.trim();
    const key = building.toLowerCase();
    const hotspot = hotspots.get(key) || {
      building,
      reportCount: 0,
      safetyFlags: 0,
      priorityPoints: 0,
    };
    hotspot.reportCount += 1;
    hotspot.safetyFlags += report.safety ? 1 : 0;
    hotspot.priorityPoints += priorityScore(report);
    hotspots.set(key, hotspot);
  }
  return [...hotspots.values()].sort((a, b) => (
    b.priorityPoints - a.priorityPoints
    || b.safetyFlags - a.safetyFlags
    || b.reportCount - a.reportCount
    || a.building.localeCompare(b.building)
  ));
}

export function responseTarget(report) {
  const targets = { Urgent: '1 hour', High: '4 hours', Medium: '24 hours', Low: '72 hours' };
  return targets[priorityFor(report)];
}

export function isValidReport(report) {
  if (!report || typeof report !== 'object' || Array.isArray(report)) return false;
  const isText = (value, maxLength, required = false) => (
    typeof value === 'string'
    && value.length <= maxLength
    && (!required || value.trim().length > 0)
  );
  return isText(report.id, 43, true)
    && /^CC-[A-Za-z0-9-]{1,40}$/.test(report.id)
    && isText(report.title, 90, true)
    && Object.hasOwn(CATEGORY_POINTS, report.category)
    && isText(report.building, 60, true)
    && isText(report.room, 50)
    && VALID_PEOPLE_RANGES.has(report.people)
    && VALID_DISRUPTIONS.has(report.disruption)
    && typeof report.safety === 'boolean'
    && isText(report.description, 500, true)
    && VALID_STATUSES.has(report.status)
    && isText(report.createdAt, 40, true)
    && Number.isFinite(Date.parse(report.createdAt));
}

export function validReports(reports) {
  if (!Array.isArray(reports)) return [];
  const ids = new Set();
  return reports.filter((report) => {
    if (!isValidReport(report) || ids.has(report.id)) return false;
    ids.add(report.id);
    return true;
  });
}

function words(value) {
  return new Set(String(value).toLowerCase().match(/[a-z0-9]{3,}/g) || []);
}

export function findDuplicateCandidate(incoming, reports) {
  const incomingWords = words(`${incoming.title} ${incoming.description}`);
  return reports.find((existing) => {
    if (existing.status === 'Resolved' || existing.category !== incoming.category) return false;
    if (existing.building.trim().toLowerCase() !== incoming.building.trim().toLowerCase()) return false;
    const existingRoom = existing.room.trim().toLowerCase();
    const incomingRoom = incoming.room.trim().toLowerCase();
    if (existingRoom && incomingRoom && existingRoom !== incomingRoom) return false;
    const existingWords = words(`${existing.title} ${existing.description}`);
    const shared = [...incomingWords].filter((word) => existingWords.has(word)).length;
    return shared >= 2 && shared / Math.max(incomingWords.size, 1) >= 0.3;
  });
}

export function nextReportId(reports, timestamp = Date.now()) {
  if (!Number.isSafeInteger(timestamp) || timestamp < 0) {
    throw new TypeError('Report ID timestamp must be a non-negative safe integer.');
  }
  const usedIds = new Set(reports.map((report) => report.id));
  let next = timestamp;
  while (usedIds.has(`CC-${next}`)) next += 1;
  return `CC-${next}`;
}

function csvCell(value) {
  let text = String(value ?? '');
  if (/^[\s\u0000-\u001f]*[=+\-@]/u.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export function createReportsCsv(reports) {
  const headers = [
    'ID', 'Title', 'Category', 'Building', 'Room', 'People affected', 'Disruption',
    'Safety concern', 'Priority score', 'Priority', 'Status', 'Reported at', 'Description',
  ];
  const rows = reports.map((report) => [
    report.id,
    report.title,
    report.category,
    report.building,
    report.room,
    report.people,
    report.disruption,
    report.safety ? 'Yes' : 'No',
    priorityScore(report),
    priorityFor(report),
    report.status,
    new Date(report.createdAt).toISOString(),
    report.description,
  ]);
  return `\uFEFF${[headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n')}`;
}
