# Third-party notices

The application ships local runtime assets for offline use. Third-party components retain their original licenses; the root MIT license applies to original TPMS work only.

| Component | Version | License / notice |
| --- | --- | --- |
| cpp-httplib | 0.18.5 | MIT; `third_party/httplib.LICENSE` |
| nlohmann/json | 3.11.3 | MIT; `third_party/json.LICENSE` |
| SQLite | 3.50.4 | Public domain; https://www.sqlite.org/copyright.html |
| Bootstrap Icons | 1.11.3 | MIT; `third_party/bootstrap-icons.LICENSE` |
| Login-page library photo | photo-1507842217343-583bb7270b66 | Unsplash License; https://unsplash.com/license |

Upstream sources: https://github.com/yhirose/cpp-httplib/tree/v0.18.5, https://github.com/nlohmann/json/tree/v3.11.3, https://www.sqlite.org/2025/sqlite-amalgamation-3500400.zip, https://github.com/twbs/icons/tree/v1.11.3, https://images.unsplash.com/photo-1507842217343-583bb7270b66.

The supplied Windows executable was documented as built with GCC 13.2.0 from w64devkit 1.21.0. Included runtime notices are `third_party/MinGW-w64-runtime.LICENSE`, `third_party/COPYING3`, and `third_party/COPYING.RUNTIME`. Windows cryptographic operations use Windows CNG. The non-Windows build uses system OpenSSL.

Playwright and the installed browser are development/test tools and are not needed as separate packages to run the supplied application. The optional recording script uses a locally installed FFmpeg through imageio-ffmpeg. Those tools retain their own licenses and their binaries are not vendored by this update.

The current alias-renaming revision was rebuilt with MSVC 19.37 and a static Microsoft C/C++ runtime. Historical MinGW/GCC notices remain for the original delivery. See docs/verification/build-renamed.json for the current executable checksum.
