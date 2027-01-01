# Combine finished branches into one version

1. **Veyra first.** When a branch needs a newer Veyra, take that commit first, then write its id in `README.md`
   (`git -C Veyra checkout <id>`) in the same commit as the change that needs it.
2. **Take a branch commit by commit**: `git cherry-pick <base>..<branch>`. The ids change, so name the new ones when you
   report, and have the next branches start from them.
3. **These files clash most**, and both sides are nearly always wanted: `CHANGELOG.md`, `web/e2e/layout/pages.ts`,
   `web/src/pages/LessonPage.tsx`, `web/src/lib/lessons.ts`.
4. **Read what you take as a learner would**, and look at the screens it changes at 1464 wide and on a phone. Most faults
   found here were seen, not caught by a test: two parts that say the same thing, or a shared piece that a new use does not fit.
5. Put your own corrections in a commit of their own. Fix a fault in the shared piece, so that every page gains.
6. **Test** what each branch touches as you take it ([testing.md](testing.md)). The full run comes once, at the end.
7. Hand over with a bundle from the last release, which holds only what is new:
   `git bundle create app.bundle <branch> ^<release tag>`. Pushing needs the owner's yes.
