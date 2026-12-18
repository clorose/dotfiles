---
name: fresh-session-token-diet
description: Stop burning tokens on long chat history. Turns a finished project into a short GUIDE.md, then makes each new result (video, image, post) in a fresh session that reads only the guide. Optional split - a strong model directs and reviews, a cheaper model does the work. Works with Claude Code, Codex, Antigravity and other agents. 한 세션에 계속 시키지 말고 지침 + 새 세션으로 토큰 다이어트.
---

# Fresh-Session Token Diet

When you keep asking one long session for video after video, every new request makes the agent re-read the whole conversation first. Most of the tokens go to reading old history, not to making the new result. This skill replaces that habit with two steps:

1. **Write the guide once.** When a project is finished, put what worked into a short `GUIDE.md`.
2. **One result = one fresh session.** Each new result is made in a brand-new session that reads only `GUIDE.md`.

Talk to the user in the user's language. Keep every file you write short.

## Mode A. Write the guide (run this in the session that just finished a project)

Read back over this session and write `GUIDE.md` next to the project files. Include only what a new session needs to repeat the result:

- **Goal**: what one finished result looks like (length, size, format, where it is saved, file naming).
- **Inputs**: what the user gives each time (topic, script, images) and where it goes.
- **Steps**: the steps that actually worked, in order, with the exact commands, tools, models and settings used. Skip the attempts that failed.
- **Quality checks**: a checklist to run before calling a result done (e.g. "no text cut off", "audio matches cuts", "3 seconds or less per shot").
- **Pitfalls**: problems that came up and the fix for each, one line each.
- **Ask the user only when**: the few decisions the agent must not make alone (paid generation, publishing, deleting).

Rules for the guide:
- No chat history, no story of how you got there. Instructions only.
- No commit procedure or commit status (how or when to commit, commit dates, lists of uncommitted files). Those belong in the project's commit doc and in git.
- Aim for under 150 lines. If it grows past that, move long reference parts into `references/` files and link them.
- Show the user the guide and ask them to correct anything wrong before using it.

## Mode B. Make one result in a fresh session

When the user wants a new result from an existing guide, do not make it in this session. Instead:

1. Write a short task brief: the guide path, this result's inputs, the output folder, and "write a report to result.md when done".
2. Start a fresh session with that brief:
   - **Claude Code**: run `scripts/new_session.ps1` (Windows) or `scripts/new_session.sh` (macOS/Linux). They run `claude -p` in the background with the brief, the chosen model (default `sonnet`), and save `result.md` and token usage to a job folder. Or open a new terminal and start `claude` there with the brief.
   - **Codex, Antigravity, Grok or any other agent**: open a new chat or thread (not the old one) in the project folder and paste the brief. The guide is plain Markdown, so any agent can follow it.
3. When the job finishes, read only `result.md` and the output, not the job's whole log.

## Director and operator (optional, saves more)

Use the stronger model as the director and the cheaper model as the operator:
- **Director** (e.g. Opus): writes `GUIDE.md`, writes each brief, reviews each result against the quality checks, and writes specific fixes ("the hand in shot 3 bends wrong; regenerate shot 3 only with ...").
- **Operator** (e.g. Sonnet): makes the result in the fresh session by following the guide.

Good direction needs specific notes, so when reviewing, name the shot or second, what is wrong, and what to change. Vague notes like "make it better" waste a whole run.

## Keep the guide improving

After each result, if the review found a new problem, add one line to the guide's Pitfalls or Quality checks. The next fresh session then starts smarter without carrying any history.

## What to tell the user

- Long sessions are fine for building and fixing a pipeline. Once it works, switch to guide + fresh sessions for making results.
- Savings depend on the work. In the author's own use, the same budget made about 10 results instead of 6-7 (around 40% fewer tokens).

---
만든이: sphereai.work (https://sphereai.work)
