# Changes to try

Small, real changes in the lessons and ticket code, easiest first. Each gives the goal and where to look, and no more.
Work on a branch, and add or extend a test where there is one.

1. **Who said what.** In "What you know" on a ticket, show who told you each fact.
   Look at `web/src/components/TicketPeople.tsx`.
2. **Gaps first.** After a ticket note is checked, list what was not found above what was.
   Look at `web/src/components/NoteFeedback.tsx`.
3. **Catch a broken follow-up early.** `vl check` should name the file when a question's `after` points at an id that no
   question has. Look at where `tools/vl.mjs` names other mistakes without building.
4. **Whole words only.** A typed question is matched by looking for words anywhere, so `for` is found inside
   `informed`. Match words, and keep phrases such as `off and on` working. Look at `ByWords` in
   `src/VeyraLabs.Api/Services/People.cs`, and `tests/VeyraLabs.Tests/InterviewTests.cs`.
5. **"Not confirmed" is not "confirmed".** The ticket note check counts a word even when the note says the opposite.
   Decide what it should do, say what it still cannot do, and change it.
   Look at `src/VeyraLabs.Api/Services/TicketFeedback.cs`.
