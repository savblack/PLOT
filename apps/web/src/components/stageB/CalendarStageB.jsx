// Calendar: the data behind CalendarStageBView.jsx. The dates are the same
// ones the live Calendar builds (useCalendar); the rules for what each scope
// lists are shared with the iPhone app through @plot/core/calendarStageB.js.
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { calendarDays, shiftMonth } from '@plot/core/calendarStageB.js';
import { msUntilNextLocalMidnight } from '@plot/core/calendar.js';
import { useApp } from '../../hooks/useApp.js';
import { useCalendar } from '../../hooks/useCalendar.js';
import { localDateStr } from '../../utils/date.js';
import CalendarStageBView from './CalendarStageBView.jsx';

const monthOf = (dateStr) => ({ year: Number(dateStr.slice(0, 4)), month: Number(dateStr.slice(5, 7)) - 1 });

export default function CalendarStageB() {
  const { openPanel, watchlist, watching, reminders } = useApp();
  const navigate = useNavigate();
  const [todayStr, setTodayStr] = useState(() => localDateStr());
  const [scope, setScope] = useState(/** @type {import('@plot/core/calendarStageB.js').CalendarScope} */ ('upcoming'));
  const [month, setMonth] = useState(() => monthOf(todayStr));

  const listsReady = !watchlist.loading && !watching.loading && !reminders.loading;
  const { loading, events } = useCalendar(watchlist.items, watching.items, watching.fetchSeason, reminders.reminders, { ready: listsReady });
  const days = useMemo(
    () => calendarDays({ events, watchlist: watchlist.items, todayStr, scope }),
    [events, watchlist.items, todayStr, scope],
  );

  // "Today" moves on at midnight without a reload.
  useEffect(() => {
    let timer = null;
    const schedule = () => { timer = window.setTimeout(() => { setTodayStr(localDateStr()); schedule(); }, msUntilNextLocalMidnight()); };
    schedule();
    return () => { if (timer) window.clearTimeout(timer); };
  }, []);

  return (
    <CalendarStageBView
      scope={scope}
      onEmptyAction={() => navigate('/search')}
      onScope={setScope}
      days={days}
      // Released reads the watchlist alone, so it does not wait for episode dates.
      loading={scope === 'released' ? watchlist.loading : !listsReady || loading}
      todayStr={todayStr}
      month={month}
      onShiftMonth={(step) => setMonth(at => shiftMonth(at, step))}
      onOpen={(row) => openPanel(row.tmdbId, row.mediaType, 'calendar')}
    />
  );
}
