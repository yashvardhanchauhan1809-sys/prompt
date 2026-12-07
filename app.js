import {
  CATEGORY_POINTS,
  createReportsCsv,
  findDuplicateCandidate,
  isValidReport,
  nextReportId,
  priorityFor,
  priorityScore,
  rankHotspots,
  responseTarget,
  validReports,
} from './triage.js';

const STORAGE_KEY = 'campuscare-reports-v1';
const DAY = 24 * 60 * 60 * 1000;
const CATEGORY_ICONS = {
  Facilities: '⌂',
  Accessibility: '↗',
  Electrical: 'ϟ',
  Water: '≈',
  HVAC: '◌',
  IT: '⌘',
  Cleaning: '✳',
  Other: '＋',
};
const STATUS_OPTIONS = ['Open', 'In progress', 'Resolved'];
const seedReports = [
  { id: 'CC-1048', title: 'Water leak near the main entrance', category: 'Water', building: 'Science Centre', room: 'Ground floor lobby', people: '26-100', disruption: 'high', safety: true, description: 'Water is spreading from the ceiling near the main entrance. The floor is slippery.', status: 'In progress', createdAt: new Date(Date.now() - 34 * 60 * 1000).toISOString() },
  { id: 'CC-1047', title: 'Ramp access blocked by delivery pallets', category: 'Accessibility', building: 'Student Union', room: 'North entrance', people: '6-25', disruption: 'high', safety: false, description: 'A delivery has left pallets across the accessible ramp at the north entrance.', status: 'Open', createdAt: new Date(Date.now() - 2.2 * 60 * 60 * 1000).toISOString() },
  { id: 'CC-1046', title: 'Power outlet sparking in study area', category: 'Electrical', building: 'Main Library', room: 'Level 2, desk 18', people: '6-25', disruption: 'high', safety: true, description: 'The outlet sparked twice when a laptop was plugged in. It is now unplugged.', status: 'Open', createdAt: new Date(Date.now() - 4.4 * 60 * 60 * 1000).toISOString() },
  { id: 'CC-1045', title: 'Wi-Fi drops out in lecture rooms', category: 'IT', building: 'West Hall', room: 'Rooms 201–204', people: '26-100', disruption: 'medium', safety: false, description: 'Wi-Fi disconnects every few minutes during lectures in this part of the building.', status: 'Open', createdAt: new Date(Date.now() - 8 * 60 * 60 * 1000).toISOString() },
  { id: 'CC-1044', title: 'Heating is too high in the lab', category: 'HVAC', building: 'Engineering Block', room: 'Lab 3B', people: '6-25', disruption: 'medium', safety: false, description: 'The room is noticeably warmer than usual and the thermostat does not respond.', status: 'Resolved', createdAt: new Date(Date.now() - 29 * 60 * 60 * 1000).toISOString() },
  { id: 'CC-1043', title: 'Overflowing recycling bin', category: 'Cleaning', building: 'Arts Building', room: 'Cafeteria', people: '26-100', disruption: 'low', safety: false, description: 'The recycling bin by the cafeteria entrance is full and needs collection.', status: 'Resolved', createdAt: new Date(Date.now() - 2.4 * DAY).toISOString() },
  { id: 'CC-1042', title: 'Flickering light in corridor', category: 'Electrical', building: 'North Residence', room: 'Level 1 corridor', people: '6-25', disruption: 'low', safety: false, description: 'One ceiling light flickers intermittently in the residence corridor.', status: 'In progress', createdAt: new Date(Date.now() - 3.2 * DAY).toISOString() },
];

const viewNames = { overview: 'Overview', issues: 'Issue desk', insights: 'Insights' };
const state = {
  reports: loadReports(),
  query: '',
  statusFilter: 'all',
  priorityFilter: 'all',
};

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

function loadReports() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved !== null) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        const reports = validReports(parsed);
        if (reports.length !== parsed.length) {
          console.warn(`Ignored ${parsed.length - reports.length} invalid saved report(s).`);
        }
        return reports;
      }
      console.warn('Saved reports had an unexpected format; loading the demo reports.');
    }
  } catch (error) {
    console.warn('Could not read saved reports; loading the demo reports.', error);
  }
  return seedReports.map((report) => ({ ...report }));
}

function saveReports() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.reports));
    return true;
  } catch (error) {
    console.error('Could not save campus reports to this browser.', error);
    showToast('Changes could not be saved in this browser. Export your report to keep a copy.', true);
    return false;
  }
}

function timeAgo(value) {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 60000));
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr${hours === 1 ? '' : 's'} ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

function statusClass(status) {
  return status.toLowerCase().replace(/\s+/g, '-');
}

function sortedByPriority(reports) {
  return [...reports].sort((a, b) => priorityScore(b) - priorityScore(a) || new Date(b.createdAt) - new Date(a.createdAt));
}

function renderMetrics() {
  const open = state.reports.filter((report) => report.status !== 'Resolved').length;
  const urgent = state.reports.filter((report) => report.status !== 'Resolved' && priorityFor(report) === 'Urgent').length;
  const inProgress = state.reports.filter((report) => report.status === 'In progress').length;
  const resolved = state.reports.filter((report) => report.status === 'Resolved').length;
  const cards = [
    { label: 'Open reports', value: open, foot: 'Waiting for action', icon: '▤', tone: 'green' },
    { label: 'Urgent attention', value: urgent, foot: urgent ? 'Safety or major disruption' : 'No urgent reports right now', icon: '!', tone: urgent ? 'red' : 'orange' },
    { label: 'In progress', value: inProgress, foot: 'Being worked on', icon: '↻', tone: 'blue' },
    { label: 'Resolved', value: resolved, foot: 'In the current report list', icon: '✓', tone: 'green' },
  ];
  $('#overview-metrics').innerHTML = cards.map((card) => `
    <article class="metric-card">
      <div class="metric-top"><span>${card.label}</span><span class="metric-icon ${card.tone}" aria-hidden="true">${card.icon}</span></div>
      <p class="metric-value">${card.value}</p><span class="metric-foot">${card.foot}</span>
    </article>`).join('');
  $('#nav-open-count').textContent = String(open);
}

function issueTitleMarkup(report) {
  return `<span class="category-mark" aria-hidden="true">${CATEGORY_ICONS[report.category] || '＋'}</span>
    <span class="issue-name"><span>${escapeHtml(report.title)}</span><small>${escapeHtml(report.category)} · ${escapeHtml(report.id)}</small></span>`;
}

function locationMarkup(report) {
  const room = report.room ? ` · ${escapeHtml(report.room)}` : '';
  return `${escapeHtml(report.building)}${room}`;
}

function priorityMarkup(report) {
  const priority = priorityFor(report);
  return `<span class="priority-badge ${priority.toLowerCase()}">${priority}</span>`;
}

function statusMarkup(report, editable = false) {
  if (editable) {
    return `<select class="desk-status status-${statusClass(report.status)}" id="status-${escapeHtml(report.id)}" data-status-id="${escapeHtml(report.id)}" aria-label="Update status for ${escapeHtml(report.title)}">
      ${STATUS_OPTIONS.map((status) => `<option${status === report.status ? ' selected' : ''}>${status}</option>`).join('')}</select>`;
  }
  return `<span class="status-badge ${statusClass(report.status)}">${escapeHtml(report.status)}</span>`;
}

function renderQueue() {
  const pending = sortedByPriority(state.reports.filter((report) => report.status !== 'Resolved')).slice(0, 4);
  if (!pending.length) {
    $('#priority-queue').innerHTML = '<div class="empty-state"><strong>All caught up</strong><p>No open campus issues need attention.</p></div>';
    return;
  }
  $('#priority-queue').innerHTML = pending.map((report, index) => `
    <article class="queue-row">
      <span class="queue-rank">${String(index + 1).padStart(2, '0')}</span>
      <span class="queue-main"><strong>${escapeHtml(report.title)}</strong><small>${escapeHtml(report.building)} · ${timeAgo(report.createdAt)}</small></span>
      <span class="queue-meta">${priorityMarkup(report)}<span class="score-label">${priorityScore(report)} pts · ${responseTarget(report)} target</span></span>
    </article>`).join('');
}

function renderRecent() {
  const reports = [...state.reports].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 5);
  $('#recent-issues').innerHTML = reports.map((report) => `
    <tr>
      <td class="issue-title-cell">${issueTitleMarkup(report)}</td>
      <td>${locationMarkup(report)}</td>
      <td>${priorityMarkup(report)}</td>
      <td>${statusMarkup(report)}</td>
      <td>${timeAgo(report.createdAt)}</td>
    </tr>`).join('');
}

function renderChart() {
  const today = new Date();
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(today);
    date.setDate(today.getDate() - (6 - index));
    return date;
  });
  const counts = days.map((date) => {
    const start = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
    const end = start + DAY;
    const dayReports = state.reports.filter((report) => {
      const time = new Date(report.createdAt).getTime();
      return time >= start && time < end;
    });
    return {
      reported: dayReports.length,
      resolved: dayReports.filter((report) => report.status === 'Resolved').length,
      label: date.toLocaleDateString(undefined, { weekday: 'short' }).slice(0, 2),
    };
  });
  const max = Math.max(1, ...counts.map((day) => day.reported));
  $('#weekly-chart').innerHTML = counts.map((day) => `
    <div class="chart-day" aria-label="${escapeHtml(day.label)}: ${day.reported} reported, ${day.resolved} resolved">
      <div class="chart-columns">
        <span class="chart-bar" style="height:${day.reported ? Math.max(4, day.reported / max * 70) : 0}px"></span>
        <span class="chart-bar resolved" style="height:${day.resolved ? Math.max(4, day.resolved / max * 70) : 0}px"></span>
      </div><small>${escapeHtml(day.label)}</small>
    </div>`).join('');
  $('#resolved-number').textContent = String(state.reports.filter((report) => report.status === 'Resolved').length);
}

function filteredReports() {
  const query = state.query.trim().toLowerCase();
  return [...state.reports]
    .filter((report) => state.statusFilter === 'all' || report.status === state.statusFilter)
    .filter((report) => state.priorityFilter === 'all' || priorityFor(report) === state.priorityFilter)
    .filter((report) => !query || [report.title, report.description, report.category, report.building, report.room, report.id].some((value) => value.toLowerCase().includes(query)))
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

function renderIssueDesk() {
  const reports = filteredReports();
  $('#result-count').textContent = `${reports.length} ${reports.length === 1 ? 'report' : 'reports'}`;
  $('#all-issues').innerHTML = reports.map((report) => `
    <tr>
      <td class="issue-title-cell">${issueTitleMarkup(report)}</td>
      <td>${locationMarkup(report)}</td>
      <td>${priorityMarkup(report)}</td>
      <td class="score-cell">${priorityScore(report)} / 100</td>
      <td>${statusMarkup(report, true)}</td>
      <td>${timeAgo(report.createdAt)}</td>
    </tr>`).join('');
  $('#empty-state').hidden = reports.length > 0;
  $('.issue-desk-table').hidden = reports.length === 0;
}

function resetIssueFilters() {
  state.query = '';
  state.statusFilter = 'all';
  state.priorityFilter = 'all';
  $('#issue-search').value = '';
  $('#status-filter').value = 'all';
  $('#priority-filter').value = 'all';
}

function renderInsights() {
  const counts = Object.entries(CATEGORY_POINTS).map(([category]) => ({
    category,
    count: state.reports.filter((report) => report.category === category).length,
  })).filter((item) => item.count > 0).sort((a, b) => b.count - a.count);
  const max = Math.max(1, ...counts.map((item) => item.count));
  $('#category-breakdown').innerHTML = counts.length ? counts.map((item) => `
    <div class="category-row"><span>${escapeHtml(item.category)}</span><span class="category-track"><span class="category-fill" style="display:block;width:${item.count / max * 100}%"></span></span><strong>${item.count}</strong></div>`).join('')
    : '<p class="page-subtitle">Category insights will appear when reports are submitted.</p>';

  const hotspots = rankHotspots(state.reports).slice(0, 5);
  $('#hotspot-list').innerHTML = hotspots.length ? hotspots.map((hotspot) => `
    <div class="hotspot-row" role="listitem">
      <button class="hotspot-button" type="button" data-hotspot-building="${escapeHtml(hotspot.building)}" aria-label="View reports for ${escapeHtml(hotspot.building)}">
        <span class="hotspot-location"><strong>${escapeHtml(hotspot.building)}</strong><small>${hotspot.reportCount} open · ${hotspot.safetyFlags} safety ${hotspot.safetyFlags === 1 ? 'flag' : 'flags'}</small></span>
        <strong class="hotspot-score">${hotspot.priorityPoints}<small>combined priority points</small></strong>
      </button>
    </div>`).join('')
    : '<p class="page-subtitle">No open issue hotspots yet.</p>';

  const mostCommon = counts[0];
  const open = state.reports.filter((report) => report.status !== 'Resolved');
  const safety = open.filter((report) => report.safety).length;
  let headline = 'Keep up the good work';
  let detail = 'There are no open reports in the queue. New submissions will appear here with a transparent priority score.';
  if (open.length && safety) {
    headline = `${safety} open ${safety === 1 ? 'report flags' : 'reports flag'} a safety concern`;
    detail = 'Safety flags add 45 points to the priority score. Review these reports first and use your team’s judgment to confirm the right response.';
  } else if (mostCommon) {
    headline = `${mostCommon.category} is the most reported category`;
    detail = `${mostCommon.count} of ${state.reports.length} reports ${mostCommon.count === 1 ? 'is' : 'are'} about ${mostCommon.category.toLowerCase()}. Consider a proactive check in high-traffic areas to prevent repeat issues.`;
  }
  $('#insight-callout').innerHTML = `<span class="insight-icon" aria-hidden="true">✦</span><div><h3>${escapeHtml(headline)}</h3><p>${escapeHtml(detail)}</p></div>`;
}

function render() {
  renderMetrics();
  renderQueue();
  renderRecent();
  renderChart();
  renderIssueDesk();
  renderInsights();
}

function navigate(view) {
  if (!viewNames[view]) return;
  $$('.page-view').forEach((section) => {
    const active = section.id === `view-${view}`;
    section.hidden = !active;
    section.classList.toggle('active', active);
  });
  $$('.nav-link').forEach((button) => {
    const active = button.dataset.viewLink === view;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  $('#breadcrumb-current').textContent = viewNames[view];
}

function showToast(message, isError = false) {
  const toast = document.createElement('div');
  toast.className = `toast${isError ? ' error' : ''}`;
  toast.textContent = message;
  $('#toast-region').append(toast);
  window.setTimeout(() => toast.remove(), 4200);
}

function exportCsv() {
  const csv = createReportsCsv(state.reports);
  const link = document.createElement('a');
  const objectUrl = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  link.href = objectUrl;
  link.download = `campuscare-reports-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  showToast('Your campus report is ready to download.');
}

function openDialog() {
  $('#form-error').hidden = true;
  $('#report-dialog').showModal();
  $('#report-title').focus();
}

$$('[data-view-link]').forEach((button) => button.addEventListener('click', () => navigate(button.dataset.viewLink)));
$$('[data-open-report]').forEach((button) => button.addEventListener('click', openDialog));
$$('[data-export]').forEach((button) => button.addEventListener('click', exportCsv));
$('#close-dialog').addEventListener('click', () => $('#report-dialog').close());
$('#cancel-report').addEventListener('click', () => $('#report-dialog').close());
$('#report-dialog').addEventListener('click', (event) => {
  if (event.target === $('#report-dialog')) $('#report-dialog').close();
});
$('#issue-search').addEventListener('input', (event) => {
  state.query = event.target.value;
  renderIssueDesk();
});
$('#status-filter').addEventListener('change', (event) => {
  state.statusFilter = event.target.value;
  renderIssueDesk();
});
$('#priority-filter').addEventListener('change', (event) => {
  state.priorityFilter = event.target.value;
  renderIssueDesk();
});
$('#clear-filters').addEventListener('click', () => {
  resetIssueFilters();
  renderIssueDesk();
});
$('#hotspot-list').addEventListener('click', (event) => {
  const button = event.target.closest('[data-hotspot-building]');
  if (!button) return;
  resetIssueFilters();
  state.query = button.dataset.hotspotBuilding;
  $('#issue-search').value = state.query;
  renderIssueDesk();
  navigate('issues');
  $('#issue-search').focus();
});
$('#all-issues').addEventListener('change', (event) => {
  const select = event.target.closest('[data-status-id]');
  if (!select) return;
  const report = state.reports.find((item) => item.id === select.dataset.statusId);
  if (!report || !STATUS_OPTIONS.includes(select.value)) return;
  const previousStatus = report.status;
  report.status = select.value;
  if (!saveReports()) {
    report.status = previousStatus;
    render();
    return;
  }
  render();
  showToast(`${report.id} marked ${report.status.toLowerCase()}.`);
});

$('#report-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  if (!form.reportValidity()) return;
  const data = new FormData(form);
  const report = {
    id: nextReportId(state.reports),
    title: String(data.get('title')).trim(),
    category: String(data.get('category')),
    building: String(data.get('building')).trim(),
    room: String(data.get('room')).trim(),
    people: String(data.get('people')),
    disruption: String(data.get('disruption')),
    safety: data.get('safety') === 'on',
    description: String(data.get('description')).trim(),
    status: 'Open',
    createdAt: new Date().toISOString(),
  };
  if (!isValidReport(report)) {
    $('#form-error').textContent = 'Please provide a title, location, and details using the listed options.';
    $('#form-error').hidden = false;
    return;
  }
  $('#form-error').hidden = true;
  const duplicate = findDuplicateCandidate(report, state.reports);
  if (duplicate) {
    const shouldLink = window.confirm(`This may be similar to ${duplicate.id}: “${duplicate.title}” at ${duplicate.building}. Submit it as a new report anyway?`);
    if (!shouldLink) return;
  }
  state.reports.unshift(report);
  if (!saveReports()) {
    state.reports.shift();
    return;
  }
  resetIssueFilters();
  render();
  form.reset();
  $('#report-dialog').close();
  navigate('issues');
  showToast(`Report ${report.id} submitted · ${priorityFor(report)} priority (${priorityScore(report)}/100).`);
});

window.addEventListener('storage', (event) => {
  if (event.key !== STORAGE_KEY && event.key !== null) return;
  if (event.newValue === null) {
    state.reports = seedReports.map((report) => ({ ...report }));
    render();
    showToast('Demo reports restored from another tab.');
    return;
  }

  let saved;
  try {
    saved = JSON.parse(event.newValue);
  } catch (error) {
    console.warn('Could not sync reports from another tab.', error);
    showToast('Updates from another tab could not be read.', true);
    return;
  }
  if (!Array.isArray(saved)) {
    console.warn('Ignored an invalid report update from another tab.');
    showToast('An invalid report update from another tab was ignored.', true);
    return;
  }

  state.reports = validReports(saved);
  render();
  showToast(state.reports.length === saved.length
    ? 'Reports refreshed from another tab.'
    : 'Some invalid reports from another tab were ignored.', state.reports.length !== saved.length);
});

$('#today-label').textContent = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date()).toUpperCase();
render();
