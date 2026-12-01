import test from 'node:test';
import assert from 'node:assert/strict';
import schedule, { monthlyReservations } from '../api/schedule.mjs';

const event = (start, end, extra = '') => [
  'BEGIN:VEVENT', 'DTSTART' + start, 'DTEND' + end, 'SUMMARY:김가상', 'DESCRIPTION:private',
  ...(extra ? [extra] : []), 'END:VEVENT'
].join('\r\n');
const wrap = (...events) => ['BEGIN:VCALENDAR', ...events, 'END:VCALENDAR'].join('\r\n');

test('calendar uses KST month overlaps, masks names and excludes cancellations and free time', () => {
  const events = [
    event(':20261130T145900Z', ':20261130T151000Z'),
    event(';TZID=Asia/Seoul:20261202T100000', ';TZID=Asia/Seoul:20261202T110000'),
    event(':20261201T090000', ':20261201T100000', 'STATUS:CANCELLED'),
    event(':20261205T090000', ':20261205T100000', 'TRANSP:TRANSPARENT'),
    event(':20261231T150000Z', ':20261231T160000Z')
  ];
  const items = monthlyReservations(wrap(...events), '2026-12');
  assert.equal(items.length, 2);
  assert.deepEqual(items[1], { starts_at:'2026-12-02T01:00:00.000Z', ends_at:'2026-12-02T02:00:00.000Z', masked_name:'김**', source:'spacecloud' });
  assert.throws(() => monthlyReservations('unavailable', '2026-12'));
  assert.deepEqual(monthlyReservations(wrap(), '2026-12'), []);
});

test('other branches cannot be queried', async () => {
  const res = { setHeader() {}, status(code) { this.code = code; return this; }, json() {} };
  await schedule({ method: 'GET', query: { month:'2026-12', space:'d' } }, res);
  assert.equal(res.code, 400);
});
