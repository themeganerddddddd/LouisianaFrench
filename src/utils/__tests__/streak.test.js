import { shownStreak, streakAfterStudy } from '../streak';

// jest.globalSetup.js sets TZ=America/Chicago. US DST starts 2:00 AM Sun Mar 14, 2027,
// so local midnight Sun -> Mon is 23 hours and Sat -> Mon is 47 hours.
const at = (month, day, hour) => new Date(2027, month, day, hour);
const monday = at(2, 15, 9);
const profileStudied = (lastStudyDate) => ({ streak: 7, lastStudyDate });

describe('streak for a 7-day streak, seen and after studying on Mon Mar 15, 2027', () => {
  it.each([
    [7, 7, 'today', at(2, 15, 7).toISOString()],
    [7, 8, 'yesterday, across the DST change', at(2, 14, 9).toISOString()],
    [0, 1, '2 days ago, across the DST change', at(2, 13, 9).toISOString()],
    [0, 1, '3 days ago', at(2, 12, 9).toISOString()],
    [7, 7, 'tomorrow, after the device clock moved back', at(2, 16, 9).toISOString()],
    [0, 1, '2 days ahead of the device clock', at(2, 17, 9).toISOString()],
    [0, 1, 'on an unreadable date', 'not-a-date'],
    [0, 1, 'never (null)', null]
  ])('shows %d, then %d after studying, when last studied %s', (shown, afterStudy, _label, lastStudyDate) => {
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

  it.each([
    ['a saved streak of 0', { streak: 0 }],
    ['no saved streak', {}]
  ])('gives at least 1 after studying again today with %s', (_label, saved) => {
    const profile = { ...saved, lastStudyDate: at(2, 15, 7).toISOString() };

    expect(streakAfterStudy(profile, monday)).toBe(1);
  });
});
