---
name: tool-adoption-assessment
description: Starter skill that judges one or more GitHub repos. Replace it with your own.
---

# Tool adoption assessment

This is a small example. `prompt.md` relies on its triage mode, its two grades and the eight numbered parts of its reply, so keep those when you replace it.

## Triage mode

Read each repo in the request and answer these questions from its files, its GitHub data and the web:

- Does the code do what the README says? List each number or promise that nothing backs up.
- Who needs this, and what do they use today instead?
- Is it finished enough to depend on? Look at the tests, the releases and the open bugs.
- Will it still be maintained next year? Look at who commits, how issues are answered and the license.
- What does it do to a computer: which files, network calls, permissions and packages does it touch?
- Does it break a rule in `references/org-constraints.md`?

Then grade each repo from A to F, once for a new project (greenfield) and once for an existing one (brownfield).

| Grade  | When to give it                                                    | Verdict |
| ------ | ------------------------------------------------------------------ | ------- |
| A      | The evidence is strong and the setup is easy to undo               | Adopt   |
| B      | It looks good, and a short experiment can settle the open question | Trial   |
| C      | Something must change or be proven first                           | Watch   |
| D or F | It is not worth the effort, it breaks a rule, or it is unsafe      | Skip    |

If a missing fact can change the grade, give C or lower and name the fact.
For a personal project, ignore the rules in `references/org-constraints.md`.

Reply with these parts:

1. The repo to look at first, and why.
2. A short summary of each repo, with its evidence, its largest risk and how sure you are.
3. Repos in the list that replace each other, and which one wins.
4. Lessons: ideas worth copying and mistakes to avoid, from any of them, each with the file or result that shows it.
5. What you did not look at.
6. A table of the grades, best first.
7. One verdict row per repo in the same order, from its better grade.
   Its reason is one line that a reader understands without the rest, with no `|` and no grade in it.
8. A prompt for a local Claude Code session that tests the Trial and Watch repos.
   Give the commit, the open questions and how to tell a pass from a fail for each one.
