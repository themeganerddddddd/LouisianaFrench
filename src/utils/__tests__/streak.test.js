import { shownStreak, streakAfterStudy } from '../streak';

// jest.globalSetup.js sets TZ=America/Chicago. US DST starts 2:00 AM Sun Mar 14, 2027,
// so local midnight Sun -> Mon is 23 hours and Sat -> Mon is 47 hours.
const at = (month, day, hour) => new Date(2027, month, day, hour);
const monday = at(2, 15, 9);
const profileStudied = (lastStudyDate) => ({ streak: 7, lastStudyDate });

describe('streak for a 7-day streak, seen and after studying on Mon Mar 15, 2027', () => {
  it.each([
    ['today', at(2, 15, 7).toISOString(), 7, 7],
    ['yesterday, across the DST change', at(2, 14, 9).toISOString(), 7, 8],
    ['2 days ago, across the DST change', at(2, 13, 9).toISOString(), 0, 1],
    ['3 days ago', at(2, 12, 9).toISOString(), 0, 1],
    ['tomorrow, after the device clock moved back', at(2, 16, 9).toISOString(), 7, 7],
    ['on an unreadable date', 'not-a-date', 0, 1],
    ['never (null)', null, 0, 1]
  ])('last studied %s: shows %d, then %d after studying', (_label, lastStudyDate, shown, afterStudy) => {
    const profile = profileStudied(lastStudyDate);

    expect(shownStreak(profile, monday)).toBe(shown);
    expect(streakAfterStudy(profile, monday)).toBe(afterStudy);
  });

  it('uses the local calendar day, not 24-hour blocks, on the 23-hour DST day', () => {
    const lateSaturday = at(2, 13, 23).toISOString();
    const earlySunday = new Date(2027, 2, 14, 0, 30);

    expect(shownStreak(profileStudied(lateSaturday), earlySunday)).toBe(7);
    expect(streakAfterStudy(profileStudied(lateSaturday), earlySunday)).toBe(8);
  });

  it('treats a missing saved streak as 0', () => {
    expect(shownStreak({ lastStudyDate: monday.toISOString() }, monday)).toBe(0);
    expect(streakAfterStudy({ lastStudyDate: at(2, 14, 9).toISOString() }, monday)).toBe(1);
  });
});
