# Contributing to TPMS

TPMS is a course project with a local Windows demonstration baseline. Contributions should describe a concrete user workflow and preserve role and data permissions.

1. Open an issue describing the problem, steps to reproduce, and expected behavior. Do not include real student records, passwords, tokens, or database backups.
2. Create a branch such as `feature/notice-filter` or `fix/reservation-conflict`.
3. Keep changes focused. If the schema changes, document the migration and rollback steps.
4. Run the relevant regression tests. Run the complete API and browser suites before a release.
5. Open a pull request describing the user-visible change, tests performed, and remaining limitations. Have another contributor review cross-module changes before merging.

## Validation

```powershell
python tests/test_cases.py
python tests/test_api.py
python tests/ui_smoke.py
```

The first two suites use Python's standard library. The UI suite requires Node.js, Playwright and an installed Edge or Chrome browser. Tests create their own temporary databases and ports. Do not point destructive test fixtures at a real deployment.

For an optional demo recording, install `imageio-ffmpeg` for Python and `playwright` for Node, then run `python scripts/record-demo.py`. It records real application frames and asserts the visible results. Its database is disposable.

## Release checklist

- Record the source commit, compiler version and executable checksum.
- Rebuild and test the executable from the release commit.
- Run the three-role workflow and backup/restore regression.
- Keep dependency licenses and runtime notices in the distribution.
- Exclude databases, browser sessions and local credentials from Git.

The current repository includes the supplied Windows executable as a demonstration baseline. The documentation does not claim that this documentation/recording update rebuilt it.
