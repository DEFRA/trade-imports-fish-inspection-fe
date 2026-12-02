# Keeping technical documentation in sync

## The idea

This repository has a Copilot skill that helps create and update technical
documentation. It checks the current implementation and nearby tests so the
documentation describes how the software works now, rather than relying on
assumptions or outdated notes.

Keeping documentation close to the code makes it easier for developers and
other team members to understand the system, get started, and find dependable
answers without repeating the same explanations.

## What happens before a commit

When the repository's Git hook is enabled, it checks for staged changes outside
`docs/` and the documentation tooling. For those changes, it asks the Copilot
CLI to update relevant Markdown under `docs/` using the documentation skill.
If documentation changes, the hook formats and stages them with the code
changes.

The hook skips documentation-only changes. It also stops with an error if the
Copilot CLI is unavailable or if there are unstaged changes that could
interfere with the update.

To enable the hook in a clone, run `npm run setup:git-hooks`. The CLI must also
be available and authenticated; see [Local development](local-development.md)
for setup details.

## Benefits

- **Fewer stale docs:** Relevant documentation is considered when code changes
  are committed.
- **Easier onboarding:** New team members have a better starting point for
  learning how the service behaves.
- **Shared understanding:** Technical and non-technical colleagues can refer
  to the same explanation of the system.
- **More reliable details:** Checking code and tests helps keep commands,
  configuration names, examples, and links grounded in the repository.
- **Less duplicated effort:** Updating documentation alongside code reduces
  the need to rediscover or repeatedly explain the same behavior.

## What this does not guarantee

This is a safeguard, not a promise that documentation can never become stale.
The hook must be enabled, the Copilot CLI must be available and authenticated,
and local Git hooks can be bypassed. The documentation skill calls for a
strict MkDocs build as part of verification, but the current pre-commit
wrapper does not run that build as a separate check. Documentation changes
should therefore still be reviewed and validated.
