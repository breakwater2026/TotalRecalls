# Home workspace notes

## ACTIVE HANDOFF

State as of 2026-11-29: `main` carries everything (`5b52c28`). The paywall work is
merged and deployed — Worker `paddle-webhook` version `112bb921` (100% traffic) and
the Pages production site both live. The eight website videos are the **narrated**
masters (`TR_website_*.mp4` in R2 bucket `tr-website-drive`), frozen behind the
`website-videos-immutable` bucket-lock rule; `docs/VIDEO-ASSETS-LOCKED.md` has the
manifest and the swap procedure (`tools/swap_web_videos.py`).

Entitlement hardening is written up in `docs/PAYWALL-AUDIT-2026-11-29.md` (findings,
proofs, fixes, tests). Six keys exist in D1, all `fulfilled`.

Outstanding, in order:

1. **Rotate the three credential workbooks** (untracked but still in history) — then
   run the purge runbook at the end of the audit doc. Rotation first; the purge alone
   removes nothing that matters.
2. **Resubmit the MSIX** (`dist/TotalRecalls-1.0.1.0-x64.msix`, signed) to Partner
   Center — the Store still serves the pre-fix package.
3. Repo weight: 873 MB of videos plus a committed onefile EXE. Moving binaries to
   GitHub Releases is the cheaper fix than a history rewrite.

Demo-video work lives outside this repo: `C:\Users\break\demo-shoot\` (see `RIG.md`).

## Skills
Before replying, scan the skills below. If a skill matches or is even partially relevant to your task, you MUST load it with skill_view(name) and follow its instructions. Err on the side of loading — it is always better to have context you don't need than to miss critical steps, pitfalls, or established workflows. Skills contain specialized knowledge — API endpoints, tool-specific commands, and proven workflows that outperform general-purpose approaches. Skills also encode the user's preferred approach, conventions, and quality standards for tasks like code review, planning, and testing — load them even if you think you could handle the task with basic tools like web_search or terminal.
If a skill has issues, fix it with skill_manage(action='patch').
After difficult/iterative tasks, offer to save as a skill. If a skill you loaded was missing steps, had wrong commands, or needed pitfalls you discovered, update it before finishing.
