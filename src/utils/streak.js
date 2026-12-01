function calendarDaysBetween(later, earlier) {
  const utcDay = (date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((utcDay(later) - utcDay(earlier)) / 86400000);
}

// Calendar days from the last study to now, or null when there is no readable study date.
// Negative when the device clock moved back past the last study.
function daysSinceStudy(lastStudyDate, now) {
  const last = lastStudyDate ? new Date(lastStudyDate) : null;
  if (!last || Number.isNaN(last.getTime())) return null;
  return calendarDaysBetween(now, last);
}

// A streak lives while the learner studied today or yesterday.
function isStreakAlive(daysSince) {
  return daysSince !== null && daysSince <= 1;
}

export function shownStreak(profile, now) {
  return isStreakAlive(daysSinceStudy(profile.lastStudyDate, now)) ? profile.streak || 0 : 0;
}

export function streakAfterStudy(profile, now) {
  const daysSince = daysSinceStudy(profile.lastStudyDate, now);
  if (!isStreakAlive(daysSince)) return 1;
  return (profile.streak || 0) + (daysSince === 1 ? 1 : 0);
}
