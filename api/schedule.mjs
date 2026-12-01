import ICAL from 'ical.js';
import { monthPeriod } from '../assets/membership-shared.js';

function timestamp(event, key) {
  const property = event.getFirstProperty(key);
  if (!property) throw Error('Missing reservation time');
  const [, params, type, value] = property.toJSON();
  if (!['date', 'date-time'].includes(type) || (params.tzid && !['Asia/Seoul', 'UTC'].includes(params.tzid))) {
    throw Error('Unsupported reservation time');
  }
  const local = type === 'date' ? value + 'T00:00:00' : value.replace(/Z$/, '');
  const utc = value.endsWith('Z') || params.tzid === 'UTC';
  const time = Date.parse(local + (utc ? 'Z' : '+09:00'));
  if (new Date(time + (utc ? 0 : 9 * 3600000)).toISOString().slice(0, 19) !== local) {
    throw Error('Invalid reservation time');
  }
  return new Date(time).toISOString();
}

export function monthlyReservations(raw, month) {
  const text = raw.trim();
  if (text.length > 2000000 || !text.startsWith('BEGIN:VCALENDAR') || !text.endsWith('END:VCALENDAR')) {
    throw Error('Invalid calendar');
  }
  const calendar = new ICAL.Component(ICAL.parse(text));
  if (calendar.name !== 'vcalendar') throw Error('Invalid calendar');
  const period = monthPeriod(month);
  const start = new Date(period.from).toISOString();
  const end = new Date(period.to).toISOString();
  const items = [];
  for (const event of calendar.getAllSubcomponents('vevent')) {
    if (event.getFirstPropertyValue('status') === 'CANCELLED' || event.getFirstPropertyValue('transp') === 'TRANSPARENT') continue;
    if (['rrule', 'rdate', 'recurrence-id'].some(key => event.hasProperty(key))) throw Error('Unsupported recurring reservation');
    const starts_at = timestamp(event, 'dtstart');
    const ends_at = timestamp(event, 'dtend');
    if (ends_at <= starts_at) throw Error('Invalid reservation interval');
    if (starts_at >= end || ends_at <= start) continue;
    const name = Array.from(String(event.getFirstPropertyValue('summary') || '').trim());
    items.push({ starts_at, ends_at, masked_name: name.length ? name[0] + '*'.repeat(Math.max(1, Math.min(30, name.length - 1))) : '예약자', source: 'spacecloud' });
  }
  return items.sort((a, b) => a.starts_at.localeCompare(b.starts_at));
}

export default async function schedule(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
  }
  const { month } = req.query;
  if (Object.keys(req.query).length !== 1 || typeof month !== 'string' || !/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)) {
    return res.status(400).json({ error: 'INVALID_MONTH' });
  }
  try {
    const uid = process.env.SPACECLOUD_ICAL_UID;
    if (!uid) throw Error('Missing calendar configuration');
    const url = new URL('https://api.spacecloud.kr/partner/reservations/ical');
    url.search = new URLSearchParams({ product_id: '133597', ical_uid: uid });
    const response = await fetch(url, { redirect: 'error', headers: { Accept: 'text/calendar' }, signal: AbortSignal.timeout(12000) });
    if (!response.ok) throw Error('Upstream unavailable');
    const items = monthlyReservations(await response.text(), month);
    res.setHeader('Vercel-CDN-Cache-Control', 'public, max-age=15');
    return res.status(200).json({ items, checked_at: new Date().toISOString() });
  } catch {
    return res.status(503).json({ error: 'CALENDAR_UNAVAILABLE' });
  }
}
