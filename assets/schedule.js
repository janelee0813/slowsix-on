import { koreaDate, monthLabel, renderCalendar, shiftMonth, stamp } from './membership-shared.js?v=spaces1';

const element = id => document.getElementById(id);
const calendar = element('schedule-calendar');
const status = element('schedule-status');
let month = koreaDate().slice(0, 7);
let activeRequest;

async function load() {
  activeRequest?.abort();
  const request = new AbortController();
  activeRequest = request;
  const timer = setTimeout(() => request.abort(), 20000);
  element('schedule-month-label').textContent = monthLabel(month);
  status.textContent = '스페이스클라우드 예약을 불러오는 중입니다.';
  status.classList.remove('schedule-error');
  calendar.replaceChildren();
  calendar.setAttribute('aria-busy', 'true');
  try {
    const response = await fetch('/api/schedule?month=' + month, { signal: request.signal });
    if (!response.ok) throw Error('Schedule unavailable');
    const data = await response.json();
    if (request !== activeRequest) return;
    renderCalendar(calendar, month, data.items);
    const message = data.items.length ? '예약된 시간이 표시됩니다.' : '이 달에 등록된 예약이 없습니다.';
    status.textContent = message + ' · 마지막 확인 ' + stamp(data.checked_at);
  } catch {
    if (request !== activeRequest) return;
    status.textContent = '예약 현황을 불러오지 못했습니다. 새로고침하거나 ON점 예약하기에서 확인해주세요.';
    status.classList.add('schedule-error');
  } finally {
    clearTimeout(timer);
    if (request === activeRequest) calendar.setAttribute('aria-busy', 'false');
  }
}

function showMonth(value) {
  month = value;
  load();
}
element('schedule-prev').addEventListener('click', () => showMonth(shiftMonth(month, -1)));
element('schedule-next').addEventListener('click', () => showMonth(shiftMonth(month, 1)));
element('schedule-today').addEventListener('click', () => showMonth(koreaDate().slice(0, 7)));
element('schedule-refresh').addEventListener('click', load);
document.addEventListener('slowsix:pagechange', event => {
  if (event.detail === 'schedule') load();
});
if (!element('page-schedule').classList.contains('hidden')) load();
