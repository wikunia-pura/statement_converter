# FileFunky — instructions for development

Electron + React + TypeScript app for housing-community accounting (UI in Polish, code and
commits in English). Architecture: [ARCHITECTURE.md](ARCHITECTURE.md). The repository is
**public**: no secrets, no office data, no real names or addresses — also in tests and evals.

## Pan Funky (the in-app assistant) is part of every feature

People ask Pan Funky simple things — "how do I convert a statement?", "what does the grey circle
mean?" — and he only knows what `src/shared/asystent/pomoc/` says. So a feature, a changed
behaviour or a renamed button is not finished until its help is, **in the same change**:

1. **Questions first.** Before writing the text, write 2–4 things a colleague who has never seen
   the screen would type, in office words ("urlop", not "typ spotkania"). They become the section's
   `pytania` — what the search finds it by.
2. **Then the section.** The first sentence answers the first question: where to click, starting
   from the menu. Usual way first, exceptions last. Describe what people see (colours, badges,
   greyed-out buttons) by its look, and say what the app does *not* do together with the way
   around it. Full rules: the header of
   [src/shared/asystent/pomoc/index.ts](src/shared/asystent/pomoc/index.ts).
3. **Everyday task?** Add its line to `moduly/poradnik.ts`, which goes with every question.
4. **Eval question.** Add the plain wording to `scripts/assistant-eval.ts` with made-up data, and
   use `takzeZ` to ask it from other views too: people rarely ask from the right screen.
5. **Error messages** go through `AppError` / `src/shared/app-errors.ts`; the assistant's error
   catalogue is built from it. The text says what happened and what to click next.

Check it:

- `npx vitest run src/shared/asystent src/main/asystent` — `nazwy.test.ts` fails when the base
  quotes a „name” the app no longer has. Rename it in the text; its `PRZYKLADY` list is only for
  quoted things that are not UI names.
- `npm run assistant:eval -- --recall` — free, no API key: does each question bring the right
  sections? Must be 100%.
- `npm run assistant:eval -- --live` — real answers, needs an API key and costs money; before a release.

The commit-msg hook (`scripts/check-assistant-kb.mjs`, installed by `scripts/install-hooks.sh`)
stops a commit that adds UI text or a screen without help, or help without an eval question.
When there is really nothing to say: `Assistant-KB: n/a — <reason>` or
`Assistant-Eval: n/a — <reason>` in the message.

## Learning from bad answers

`npm run assistant:feedback` lists the 👎 and "nie wiem" answers still to fix. For each, find out why
before editing: text missing, wrong, or there but not found (wording — fix `pytania`)? Fix the
cause for the whole class of questions, add an eval question with made-up data, and once released
mark the answer „Poprawione” in Ustawienia → Administracja. The output is real office
correspondence: never paste it into the repo, a commit or a ticket.

## Data

- Without `SUPABASE_URL` every build talks to the **production** database. Reads only; test on the
  local one (`npm run test-db:*`, `npm run app:test-db`).
- Schema changes are idempotent files in `supabase/`, run by hand before the release.
- A new table, column or setting enters the backup's export, restore and counter in the same change.
