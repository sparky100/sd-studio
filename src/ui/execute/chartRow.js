// Shared row shape for every chart-data builder in this folder — a plain
// { time, [date,] ...values } object. `date`, when present, is an epoch-ms
// number (serializable, sortable, a valid Recharts category value) — only
// added when experimentDefaults has a usable startDate+timeUnit, so models
// without a start date produce byte-identical rows to before this existed.

import { dateForTime } from '../../engine/calendarTime.js';

export function buildRow(time, experimentDefaults) {
  const row = { time: Math.round(time * 1000) / 1000 };
  const d = dateForTime(experimentDefaults?.startDate, time, experimentDefaults?.timeUnit);
  if (d) row.date = d.valueOf();
  return row;
}
