# Your data

## Where it is

On your computer: `%LOCALAPPDATA%\VeyraLabs` on Windows (the variable `VEYRALABS_DATA` picks another folder).
`veyralabs.db` holds history and settings. The folder also holds investigations, the bench and the lab SSH key.
The 3D places and the jobs checked in the page keep their progress in the browser.

A version ending in `-dev` uses `VeyraLabs-test` and port 5190. The first time, it copies the released app's database
and lab key. It never changes the original.

## Saved practice servers

An open problem on a simulated server is saved as it is after each command, so it opens as you left it. Only what differs
from a shared starting copy takes room, about 10 to 20 KB a problem. The first one also makes that copy, about 65 KB.
A finished problem's server is kept until the app next starts. Its score, hints, history and review stay.

Servers saved by 0.6.7 or earlier are made smaller the first time a newer version starts. Each is checked to read back
the same before the larger copy is removed. 0.6.7 and earlier cannot read the smaller form: they close problems that
were still open in it.

Closing the app during this, or a full disk, loses nothing: the larger copies stay, and the next start goes on with them.
A saved server that is damaged does not keep the app from starting. Its problem says so, and **Start over** sets it up again.

## Moving progress

Settings, Advanced: **Export progress** on one copy, **Import progress** on the other.

| In the file | Not in the file |
| --- | --- |
| Finished and given-up attempts, with scores, time away and change records | Open attempts |
| Question answers, lesson checks and lessons marked as done | Tutor chats and the bench |
| Progress in places and page jobs | Keys, AI settings, VMs |
| Settings for the 3D places | All other settings, including RHCSA dates and hours |
| | Problems you made |

Import only adds. What is already there stays, except that a finished job in a place replaces a started one. A damaged file imports nothing.
A file made by 0.6.8 or later that holds time away, work done with the timer off or lessons marked as done does not open in 0.6.7 or earlier.
Real machine passes are kept in the data folder and are not in the file either.

## Deleting

Settings, Advanced, **Delete data** removes chosen parts after you type the phrase shown. It never touches VMs,
snapshots or AI models.
