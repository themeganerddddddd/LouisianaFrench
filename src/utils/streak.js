function calendarDaysBetween(later, earlier) {
  const utcDay = (date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((utcDay(later) - utcDay(earlier)) / 86400000);
}

// Calendar days from the last study to now, or null when there is no readable study date.
// Negative when the last study is ahead of the device clock.
function daysSinceStudy(lastStudyDate, now) {
  const last = lastStudyDate ? new Date(lastStudyDate) : null;
  if (!last || Number.isNaN(last.getTime())) return null;
  return calendarDaysBetween(now, last);
}

// A streak lives while the learner studied today or yesterday. A study date one day ahead
// is allowed for a device clock moved back; anything further ahead is not trusted.
function isStreakAlive(daysSince) {
  return daysSince !== null && daysSince >= -1 && daysSince <= 1;
}

export function shownStreak(profile, now) {
  return isStreakAlive(daysSinceStudy(profile.lastStudyDate, now)) ? profile.streak || 0 : 0;
}

export function streakAfterStudy(profile, now) {
  const daysSince = daysSinceStudy(profile.lastStudyDate, now);
  if (!isStreakAlive(daysSince)) return 1;
  const saved = profile.streak || 0;
  return daysSince === 1 ? saved + 1 : Math.max(saved, 1);
}
