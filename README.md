# TPMS — Teaching Process Management System

[中文说明](README.zh-CN.md) · [Demo videos](docs/demo) · [Contributing](CONTRIBUTING.md)

TPMS is a local teaching-administration application for students, teachers, and academic administrators. It brings course enrollment, leave requests, classroom reservations, timetable changes, and notifications into a traceable workflow.

Built with **C++17, SQLite, and vanilla HTML/CSS/JavaScript**. The interface is currently in Chinese. The repository includes the supplied Windows x64 executable, source code, automated tests, and demonstration materials.

## Why this project exists

Teaching requests often get scattered across chat messages and spreadsheets. TPMS gives each request a visible status and connects the person who submits it with the people who need to review it. Resource checks run again at approval time, so an old request cannot silently overwrite a changed timetable or reserve an unavailable room.

## Features

| Area | Available behavior |
| --- | --- |
| Accounts | Student, teacher and administrator workspaces, mandatory first-login password changes, role and record-level access checks |
| Enrollment | Select and withdraw from courses, capacity and timetable checks |
| Leave | Course-linked requests, teacher acknowledgment, administrator decisions, result notifications |
| Rooms | Availability queries, reservation requests, pending-request edits and cancellations, approval rechecks |
| Timetable | Teacher requests, conflict detection, stale-version rejection, approved weekly-schedule updates |
| Notifications | Course-specific recipients, individual read receipts, withdrawal |
| Administration | People, courses, rooms and schedules, audit CSV export, database backup and restore |

Teacher acknowledgment is separate from administrator approval. A timetable change updates a recurring weekly schedule, not just one class occurrence.

## Run on Windows

1. Clone or download the **whole repository**. Keep `bin`, `web`, `resources`, and `scripts` together.
2. Double-click `启动TPMS.bat`, or run `powershell -ExecutionPolicy Bypass -File scripts/control.ps1 start`.
3. Open <http://127.0.0.1:5000/> if the browser does not open automatically.
4. Select a role and sign in with a demo account. The initial password is `123456`; change it when prompted.

| Role | Account |
| --- | --- |
| Student | `2023080909001` |
| Teacher | `T2018007` |
| Academic administrator | `A2012003` |

Stop the default instance with `停止TPMS.bat` or `scripts/control.ps1 stop`. Closing a browser window does not stop the server. Data persists between starts.

### Three-role presentation mode

Run `scripts/demo-start.bat`. It uses port **5050**, a separate `data-video` directory, and three isolated Edge/Chrome application windows. Sign in with a different role in each window. Run `scripts/demo-stop.bat` when finished. This is a browser-based local application, not a native desktop GUI.

Demo data and browser profiles are ignored by Git. Seeded dates are generated when the database is first created; adjust the enrollment period in system settings if an old demonstration database has expired dates.

## Watch the application

The recordings in [docs/demo](docs/demo) show actual application interactions with disposable synthetic data. They are silent videos intended for live narration.

- [A: enrollment and cross-role leave approval](docs/demo/demo-A-workflow.mp4)
- [B: classroom reservation and timetable change](docs/demo/demo-B-resources.mp4)
- [C: notification receipts and administration](docs/demo/demo-C-notice-admin.mp4)

## Presentation

[Five-minute Chinese defense deck with embedded videos](docs/presentation/TPMS_五分钟答辩_黑白含视频.pptx) and [speaker notes](docs/presentation/逐页口语讲稿.md).

## Build from source

Install CMake, Ninja, and a C++17 MinGW-w64 toolchain on Windows, then run:

```powershell
cmake -S . -B build -G Ninja -DCMAKE_BUILD_TYPE=Release -DCMAKE_TOOLCHAIN_FILE=scripts/mingw-w64.cmake
cmake --build build --parallel 4
cmake --install build --prefix release
```

The current Windows executable was rebuilt from this source with MSVC 19.37, CMake and Ninja (Release, static C/C++ runtime). The original delivery used GCC 13.2.0. The bundled example identities use role-prefixed aliases such as 学生甲, 教师甲 and 管理员甲. Existing seeded demo accounts are normalized on startup; non-demo accounts are preserved. CMake also contains a non-Windows build path using OpenSSL, but the verification evidence in this update covers Windows only.

## Tests and evidence

```powershell
python tests/test_cases.py
python tests/test_api.py
python tests/ui_smoke.py
```

The API suites use Python's standard library. The browser suite also requires Node.js, Playwright, and Edge or Chrome. Each suite runs against a temporary database and a private port.

Recorded Windows results on **2026-12-07**:

| Suite | Result |
| --- | --- |
| Numbered functional and boundary checks | 79 passed, 0 failed |
| Workflow regression (`unittest`) | 12 test methods passed |
| Browser regression | 16 groups passed, including 23 role pages |

See [verification logs](docs/verification). These suites overlap and must not be added together as a count of unique business cases. The project does not currently provide a standalone C++ unit-test suite, coverage percentage, or a production-load benchmark.

## Repository layout

```text
cpp/          C++ business logic, API and authentication
web/          Browser interface and local assets
resources/    SQLite schema
bin/          Supplied Windows executable
scripts/      Startup, shutdown and recording tools
tests/        API, workflow and browser regression tests
docs/         Demonstrations, verification and presentation material
third_party/  Vendored dependencies and license notices
```

## Scope and maintenance

This is an educational project intended for local use with synthetic data. Production identity integration, SMS, multi-stage approvals, automated schema migrations and high-load deployment are outside the current verified scope.

Use focused feature branches, review changes, and run regressions before merging. Back up data before upgrades, periodically test restoration, and record the source commit and executable checksum for each release. See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).

## License

Original TPMS code and documentation are available under the [MIT License](LICENSE). Vendored dependencies, runtime components and third-party media retain their own licenses. See [THIRD_PARTY.md](THIRD_PARTY.md) and the notices in `third_party/`. The MIT license does not replace those notices.
