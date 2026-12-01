# BIO-107 evidence: Home shows 0 once the streak is broken

Android emulator (`lf-api35`, Expo Go), Louisiana French. Emulator clock: Mon Nov 30, 2026, 21:15 CST.

The saved data was seeded, not reached by studying. After choosing Louisiana French, the Expo Go AsyncStorage database got `lf_profile_cajun` = `{"xp":70,"streak":7,"lastStudyDate":...}` and one completed Lesson (`cajun_u01_l01`) on the same day, with `adb root` and `sqlite3`. Then the app was reopened.

| Shot | Code | Last study | Home shows |
| --- | --- | --- | --- |
| `01-before-home-stale-streak.png` | main (red-test commit 734cb6a) | Fri Nov 27 (3 days ago) | 🔥 7 |
| `02-after-home-broken-streak-zero.png` | fix (90a5c86) | Fri Nov 27 (3 days ago) | 🔥 0 |
| `03-after-home-yesterday-keeps-streak.png` | fix (90a5c86) | Sun Nov 29 (yesterday) | 🔥 7 |

After shot 02, the saved Profile still held `"streak":7`. Home changes only what it shows. The next study resets the saved streak to 1, as before.

The shots were taken before the branch was rebased onto #524, which changed only account and release code. The streak code in these commits is the same.

## Return to the foreground on a later day (31c8be2)

Emulator clock Tue Dec 1, 2026, 01:53 CST. Seeded the same way, last study Mon Nov 30 (yesterday).

| Shot | Step | Home shows |
| --- | --- | --- |
| `04-foreground-before-midnight.png` | Opened Home | 🔥 7 |
| `05-foreground-next-day-zero.png` | Pressed the Android Home key, moved the emulator clock to Wed Dec 2 (`adb shell date`), went back to the app from Recents | 🔥 0 |

Metro bundled nothing new after the return, so the app was resumed, not restarted. The later commits do not change what shots 01 to 03 show: their dates are readable, and the rule for them is the same.
