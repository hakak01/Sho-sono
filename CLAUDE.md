# Shoulder Sono Trainer — notes for Claude Code

The owner is a surgeon with no programming background. Explain things in simple English.

## Start of every session
Read only CLAUDE.md, docs/PROGRESS.md and docs/SPEC.md first. Open other files only when the task needs them.

## End of every session
Update docs/PROGRESS.md (what was done, what is next) and docs/SPEC.md (any decision that changed). Then the owner runs /clear.

## Token rules
- index.html is about 2.5 MB because the anatomy data is embedded as base64. Never print it or read it whole. Use grep and read small line ranges only.
- Do not print model data, base64 or long JSON into the chat.
- One feature per session.

## Hosting
- GitHub Pages from main, root folder: https://hakak01.github.io/sho-sono/
- Same origin as the owner's other simulators (hakak01.github.io), so localStorage from the knee app (Kn33-arthos) can be read.
- Phone mode and VR mode must keep working after every change.
