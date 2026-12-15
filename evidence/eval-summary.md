# AniRecall Evaluation Summary

- **Mode:** `LLM_PROVIDER=mock` with deterministic fake `fetch` (no real network or model calls)
- **Top-3 Hit Rate:** 10 / 10 (100%)
- **Average Revisions:** 0.6
- **Loop Terminated Within 3 Revisions:** 15 of 15
- **Failures Handled Gracefully:** 5 of 5

| ID | Type | Rounds | Revisions | Tool Calls | Sources | Fallback | Status | Top-3 Hit | Duration |
| :--- | :--- | ---: | ---: | ---: | :--- | :--- | :--- | :--- | ---: |
| scene-1 | scene | 1 | 0 | 4 | anilist | yes | ok | yes | 37ms |
| scene-2 | scene | 1 | 0 | 4 | anilist | yes | ok | yes | 6ms |
| scene-3 | scene | 4 | 3 | 4 | cache, jikan | yes | low confidence | yes | 5ms |
| scene-4 | scene | 1 | 0 | 4 | anilist | yes | ok | yes | 4ms |
| scene-5 | scene | 4 | 3 | 3 | anilist | yes | low confidence | yes | 4ms |
| title-1 | title | 1 | 0 | 1 | cache | yes | ok | yes | 0ms |
| title-2 | title | 1 | 0 | 1 | cache | yes | ok | yes | 0ms |
| title-3 | title | 1 | 0 | 1 | cache | yes | ok | yes | 0ms |
| char-1 | character | 1 | 0 | 4 | anilist, cache | yes | ok | yes | 3ms |
| char-2 | character | 1 | 0 | 3 | cache, anilist | yes | ok | yes | 1ms |
| fail-empty | failure | 0 | 0 | 0 | none | no | ok:false | n/a | 1ms |
| fail-whitespace | failure | 0 | 0 | 0 | none | no | ok:false | n/a | 0ms |
| fail-3000chars | failure | 0 | 0 | 0 | none | no | ok:false | n/a | 0ms |
| fail-gibberish | failure | 4 | 3 | 1 | none | yes | ok:false | n/a | 0ms |
| fail-wrongtype | failure | 0 | 0 | 0 | none | no | ok:false | n/a | 0ms |
