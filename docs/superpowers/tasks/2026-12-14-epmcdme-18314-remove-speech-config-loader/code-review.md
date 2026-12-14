# Code review: EPMCDME-18314, remove the unused Azure Speech config loader (!2443)

- Scope: `de0356500..37dc2c2bd` (merge base with main to head), 4 files: `src/store/appInfo.ts`,
  `src/types/entity/configuration.ts`, `src/assets/vendor/speechSdk.js` (deleted), `.prettierignore`.
- Reviewer: Claude (AI), on the author's request; the code part of the diff read in full, the vendored SDK deletion
  checked for remaining imports.
- Decision: **approve**

## What was checked

- `appInfoStore` drops `speechConfig`, `loadSpeechConfig()` and its `GET v1/speech/config` call; the
  `SpeechConfig` type goes with it. Nothing in `src/` still references `speechSdk`, `speechConfig`,
  `SpeechConfig` or `loadSpeechConfig` (searched .ts, .tsx, .vue and .js).
- Voice input keeps working through the speech-to-text model list (`sttModels`, `selectedSttModel`), which this
  MR does not touch.
- The backend endpoint is removed in epm-cdme/codemie!5085; with this MR merged first, the UI makes no call to it.
- `.prettierignore` loses only the entry for the deleted vendored file.
- KRCI `ci-pipeline` and SonarQube passed on 1e18251ef, the same change before the server-side rebase onto main.

## Findings

None blocking.
