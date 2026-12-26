# Plan: Upload 1000 Files in One Go, With a Real Progress Bar

> **Status: plan only.** Nothing here is implemented. Written on 2026-12-26 against `origin/main` at `216b68d`.
> Line numbers refer to that commit. Items marked **(verify)** could not be confirmed from the code and are checked in Phase 0.

## 1. What we are building

| # | Feature | Result for the user |
|---|---|---|
| A | **Reliable bulk upload** | Select or drop 1000 files (or a folder) once. All of them arrive, or the exact ones that did not are listed with a reason and a Retry button. The rest of TaskFlow keeps working meanwhile. |
| B | **Upload progress panel** | A live bar with percent, files uploaded / uploading / waiting / failed, data sent, speed, time left, and the status of every file. It stays visible while the user moves to other pages. |

**What "1000 at once" means here:** the user picks 1000 files in one action. The app sends only a few at any moment (3 to start, at most 6) and works through the queue. Opening 1000 connections together is what overloads the server, and it would not be faster because the internet connection is shared.

### Finished means

1. 1000 mixed files uploaded in one action: 1000 rows in Files, 0 missing, 0 duplicates.
2. Losing the network for 60 seconds mid-upload recovers without user action.
3. No `544` or `500` on other pages caused by one user's upload.
4. Counts always add up: `uploaded + uploading + waiting + failed + cancelled = total`.
5. The bar never reaches 100% before every file is registered in the database or reported as failed.

## 2. How it works today

```
Browser (FileExplorer.jsx)            Edge Function (api/index.ts)      Storage + Postgres
1. create folders, 8 at a time   -->  POST /drive/folders           -->  insert + activity log
2. per 40 files: ask tickets     -->  POST .../prepare-batch        -->  40 signed upload URLs
3. send bytes, 8 per chunk       ------------------------------------->  PUT /object/upload/sign
4. per 40 files: register        -->  POST .../complete-batch       -->  40 storage lookups + insert
```

This already allows up to 10,000 files (`MAX_FOLDER_UPLOAD_FILES`) and already batches the API calls. The limit is not the problem. How it behaves when the server is slow is the problem.

## 3. What goes wrong, and why

### 3.1 Reading the console log

| In the log | Meaning |
|---|---|
| `544` on `/object/upload/sign/` | Storage timed out waiting for the database. **Main failure.** |
| `blocked by CORS policy` + `ERR_FAILED` | Most likely the proxy's own error page, which has no CORS headers. Other uploads to the same URL returned readable statuses. **(verify in proxy logs)** |
| `400` on some uploads | Probably an expired ticket. The tokens in the log are valid for exactly 120 seconds. **(verify response body)** |
| `500` on `projects`, `timer-analytics` | Other pages failing in the same period, probably from the same overload. |
| `Lock ... not released within 5000ms` | Many requests waiting for the browser's login-session lock. See problem 6. |
| `404` on `billing/status` | Unrelated. That route is missing on the live backend. |

### 3.2 Problems found in the code

| # | Problem | Where | Effect |
|---|---|---|---|
| 1 | **16 uploads run at once.** Two chunks run together, each with 8 lanes. | `FileExplorer.jsx:101`, `:563`, `:587` | Too many storage database transactions at once. |
| 2 | **No retry.** One temporary error fails the file for good. | `FileExplorer.jsx:587-599` | A short slowdown loses many files. |
| 3 | **Tickets expire in the queue.** 40 are issued together, but only 8 start immediately. | `FileExplorer.jsx:103`, `:577` | Slow uploads fail through no fault of the file. |
| 4 | **Registering again can delete good files.** If `complete-batch` succeeds but its reply is lost, a second call hits the duplicate id, and the error branch removes the stored objects of the whole batch. The single `complete` route has the same pattern. | `index.ts:5534`, `:5579` | **Data loss if we simply add retries. Must be fixed first.** |
| 5 | **40 separate storage lookups per batch**, and their errors are ignored. | `index.ts:5518` | Extra load, and a database timeout is reported as "The upload did not reach storage". |
| 6 | **The 30-second lock setting has no effect.** `supabase-js` 2.104.1 does not pass `lockAcquireTimeout` to the auth client, so the 5-second default applies. Each storage call also reads the session under that lock. | `supabaseClient.js` | The lock warnings in the log. |
| 7 | **Background refresh piles up.** Both dashboards refetch tasks, projects and timers every 5 seconds, even if the last round has not finished. | `useRealtime.js:15`, `AdminDashboard.jsx:158`, `EmployeeDashboard.jsx:205` | A slow server gets even more requests. |
| 8 | **Folders are created one request each**, with several queries per request. | `FileExplorer.jsx:518` | Slow start for deep folder trees. |
| 9 | **Possible 1000-row cap.** Listing a folder, loading the folder tree and deleting a folder each use one unpaged query. `supabase/config.toml` sets `max_rows = 1000`. **(verify in production)** | `handleDrive` in `index.ts` | File number 1001 would not be listed. Deleting a large folder could leave stored files behind. |
| 10 | **Progress is one line of text** (`Uploading 12 of 1000`). It counts failed files as done and knows nothing about bytes. | `FileExplorer.jsx:534-541` | The user cannot tell what succeeded. |
| 11 | **Progress belongs to the Files page.** Leaving the page, or the page being refreshed, removes it. | `<FileExplorer key={refreshKey} />` | The upload continues invisibly, or its result is lost. |

## 4. Target design

```
        +------------------------- Browser ------------------------------+
        |  Files page --add files--> UploadManager (outside the pages)   |
        |                             - queue and per-file status        |
        |  UploadPanel <--snapshot--- - 3 to 6 uploads at a time         |
        |                             - retry, pause, cancel             |
        +-------+---------------------------+--------------------+------+
                | tickets, about 10         | bytes              | register, 25
                v                           v                    v
          prepare-batch                  Storage          complete-batch (safe to repeat)
                                                                 |
                                                                 v
                                                   one SQL function, one transaction
```

Main decisions:

- **The upload engine is plain JavaScript, not a React component.** It survives page changes and can be tested without a browser page. It also follows the ARCH-003 rule (components must not import the Supabase client).
- **Bytes are sent with `XMLHttpRequest`.** The Supabase library uses `fetch`, which gives no upload progress. This also avoids the session lock, because the ticket itself authorises the upload.
- **Every file gets its id in the browser before it starts.** The same id is used on every retry, so a repeat cannot create a duplicate.
- **The server keeps the last word on permissions.** Storage paths are still built from the caller's own organisation and user id.

## 5. Feature A: reliable bulk upload

### 5.1 File states

```
waiting -> preparing -> uploading -> saving -> uploaded
              |             |          |
              +------> retry-wait <----+     (back to the step that failed)
                            |
                            +--> failed      (user can press Retry)
any unfinished state --> cancelled
```

"Uploaded" means the database row exists, not just that the bytes were sent.

### 5.2 Queue settings

| Setting | Today | Planned start value |
|---|---|---|
| Simultaneous uploads | 16 | Start at 3, min 1, max 6 |
| Tickets requested ahead | 40 per chunk | About 10, requested just before use |
| Ticket age limit | none | Request a new one after 60 seconds |
| Files per register call | 40 | 25, or whatever is ready after 2 seconds |
| Attempts per file | 1 | 6 |
| Stalled upload | waits forever | Abort and retry after 60 seconds with no bytes sent |

These are starting values. Phase 0 and the load test decide the final ones.

**Automatic speed control:** after 20 successes in a row, allow one more simultaneous upload. On an overload error, halve the number and pause new uploads for a few seconds. This lets the app find a speed the server can handle.

### 5.3 Which errors are retried

| Result | Action |
|---|---|
| Network error, "CORS" error, 408, 429, 5xx, 520-524, 544 | Wait and retry: about 1, 2, 4, 8, 16 seconds, with a random offset so files do not all retry together. Follow `Retry-After` if sent. |
| 400 because the ticket expired | Get a new ticket for the same file id and retry. |
| "Already exists" from storage | An earlier attempt arrived. Go straight to registering. |
| 401 | Refresh the login once, then retry. |
| 402 | Pause the whole queue and show the existing subscription popup. |
| 403, 413, other 400 | Do not retry. Show the reason. |
| Browser offline | Pause the queue without using up attempts. Resume when online. |

### 5.4 Backend changes

**1. New SQL function `drive_complete_uploads`** (new migration). It replaces 40 lookups with one query and runs in one transaction:

- Finds the uploaded objects in `storage.objects` by bucket and exact path.
- Inserts `drive_files` rows with `ON CONFLICT (id) DO NOTHING`.
- Writes activity log rows only for files that were newly inserted.
- Returns one result per file: `created`, `already_saved`, `not_in_storage`, `folder_missing` or `not_allowed`.
- `already_saved` is returned only when the existing row belongs to the same owner and path.
- Executable by `service_role` only, with a fixed `search_path`, like `drive_folder_sizes`.

**2. `complete-batch` and `complete`:**

- Use the function above.
- **Never delete stored objects because of an insert error.** Leftovers are handled by the cleanup in 5.6.
- Report a database error as temporary (503), not as "did not reach storage".
- Keep the current reply shape (`{ results: [{ id } | { error }] }`) and only add fields, so older web tabs and the mobile app keep working.

**3. `prepare-batch`:** accept an optional `file_id` from the client (must be a valid UUID). Lower the internal parallelism from 8 to about 4.

**4. New `POST /drive/folders/batch`:** receives the folder paths of the whole upload, creates the missing ones level by level, reuses existing ones, and returns their ids.

**5. Row cap:** read listings, the folder tree and folder deletion in pages until nothing is left. Folder deletion must check **all** files before removing anything.

### 5.5 Reducing load from the rest of the app

- `useLiveRefresh`: skip a round while the last one is running, and wait longer after failures (5, 10, 20, up to 60 seconds). The dashboard callbacks must return their promises for this to work.
- While an upload is active, refresh the dashboards every 30 seconds instead of 5.
- After an upload, refresh the Files list once per finished group, not once per file.
- Folder sizes are recalculated on every folder listing (every 8 seconds per open Files page). Measure this, then cache or load it separately if it is expensive.
- Session lock: pass a custom `lock` function that waits 30 seconds, because the current option is ignored. Test sign-in, sign-out and multiple tabs carefully.

### 5.6 Leftover files

An upload can reach storage without being registered (for example, the tab is closed). Add a script that lists objects in `taskflow-files` older than 24 hours with no `drive_files` row. It is **report-only by default**. Deleting needs explicit approval and goes through the Storage API, never through direct SQL.

### 5.7 Large files

Normal uploads restart from zero after a failure, which is fine for small files but not for a 300 MB video.

- Files over about 50 MB should use Supabase's resumable upload (TUS), which sends 6 MB pieces and continues where it stopped.
- Traffic passes through a Cloudflare Tunnel. Cloudflare limits the size of a single request depending on the plan (100 MB on Free and Pro), so larger files may fail there whatever our code does. **(verify the plan)** Resumable pieces avoid this limit.
- Storage's own limit is 500 MB per file. Check sizes before starting and list files that are too big immediately.
- This needs one new dependency (`tus-js-client`), which CI rule REPO-006 flags for review. Test first how resumable uploads work with 120-second tickets.

### 5.8 Server settings (needs separate approval)

Code changes come first. If the load test still shows `544`, review these on the TaskFlow stack only:

| Setting | Question |
|---|---|
| Postgres `max_connections` and current use | Is there free capacity? |
| Storage service connection pool size and timeout | Is it too small for the planned uploads? |
| Connection pooler | Does storage use it, or connect directly? |
| Signed upload URL lifetime (now 120 s) | Would 10 minutes be safer for slow connections? |
| CPU, memory and disk during upload | Is the database slow because the machine is busy? |

Do not simply raise the connection count: on a busy server that can make it slower. These changes touch service configuration in Coolify, so each needs a clear yes first.

## 6. Feature B: progress panel

### 6.1 Layout

Bottom-right on desktop, full width above the navigation on mobile. It can be collapsed to one line.

```
+--------------------------------------------------------------+
|  Uploading 1000 files to "Campaign videos"          [_] [x]  |
|  [##########################------------------]  62%         |
|  3.1 GB of 5.0 GB  -  6.2 MB/s  -  about 5 min left          |
|                                                              |
|  Uploaded 618   Uploading 4   Waiting 371   Failed 7         |
|                                                              |
|  [All] [Uploading] [Failed 7] [Uploaded]     [Search]        |
|  ----------------------------------------------------------  |
|  intro-hindi.mp4      48 MB   [#######---] 71%               |
|  cover-02.jpg        210 KB   Uploaded                       |
|  promo-final.mp4      96 MB   Retrying in 4 s (try 2 of 6)   |
|  notes.srt             3 KB   Failed: server busy   [Retry]  |
|  ----------------------------------------------------------  |
|  [Pause]  [Cancel remaining]            [Retry 7 failed]     |
+--------------------------------------------------------------+
```

When finished:

- All good: `1000 of 1000 files uploaded`.
- Some failed: `993 uploaded, 7 failed`, with **Retry failed** and **Download list** (CSV with file, folder and reason). This panel never closes by itself.

### 6.2 How the numbers are calculated

| Number | Rule |
|---|---|
| Percent | By data, not file count, so one 400 MB video does not count the same as a 2 KB caption. Each file also gets a small fixed weight (64 KB) so many tiny files still move the bar. |
| Retry | That file's sent bytes go back to 0. The overall bar holds its position instead of jumping backwards. |
| 99% rule | Stay at 99% ("Finishing...") until the last file is registered. |
| Failed files | Shown in the Failed count and in red on the bar. Never counted as uploaded. |
| Speed | Average over the last 10 seconds. |
| Time left | Remaining data / speed. Hidden for the first 5 seconds and while paused. |
| Skipped files | `node_modules`, `.git` and system files are listed separately and are not part of the total. |

### 6.3 Behaviour

- **Changing page:** the upload and the panel continue. The manager sits inside `AuthProvider`, above the routes.
- **Adding more files** during an upload joins the same queue. Each file keeps its own folder and Public/Private choice.
- **Closing the tab:** the browser asks for confirmation while files are unfinished.
- **App update:** the PWA update reload waits until the upload ends.
- **Signing out:** ask first, then cancel. Another account must never continue the queue.
- **Performance:** the panel updates at most 4 times per second and shows files in pages using the existing `Pagination` component. No new library.
- **Accessibility:** a real `progressbar` role, status shown in words and not only colour, keyboard support, and screen-reader updates about every 10%, not for every file.
- **Theme:** use the existing `--tf-*` colours so light and dark both work.

### 6.4 After closing or reloading the tab

A browser does not keep access to selected files after a reload, so uploads cannot silently continue. In Phase 5, store the upload list (names, sizes, ids, results, **not** file contents) in the browser. On return, show "412 of 1000 were uploaded. Select the same folder to continue", and skip files whose path, size and modified date match.

## 7. The rest of the system

| Upload path | Today | Plan |
|---|---|---|
| Files (web) | Described above | Phases 1-3 |
| Task and meeting attachments | One at a time, whole file held in Edge Function memory | Phase 4: direct to storage using the same engine and prepare/complete pattern |
| Chat attachments | One at a time, 50 MB limit, no progress | Phase 4: progress and retry, keep the sending order |
| Whiteboard images | Uploads everything new at once, already retries | Phase 4: limit to 3 at a time |
| Mobile app (Files) | One at a time, no retry, shows only "x of y" | Phase 4: retry, stable ids, batch routes and a progress bar. Uploading while the app is in the background is a separate project |
| Express backend (`backend/`) | Does not implement `/drive` | No change. Bulk upload needs the hosted Edge API |

## 8. Implementation phases

Each phase is its own branch and pull request, and can be released alone.

### Phase 0: measure (no behaviour change)

- [ ] Save the response bodies of one `544`, one `400` and one "CORS" failure.
- [ ] Read-only checks: database connections, `max_rows`, storage version and pool settings, Cloudflare plan.
- [ ] Test that a direct `XMLHttpRequest` upload works with a ticket and reports progress.
- [ ] Prepare a **test environment** and record how 100 and 1000 files behave today.

**Done when:** every **(verify)** in this document has an answer.

### Phase 1: make the backend safe (Size: M)

- [ ] Migration with `drive_complete_uploads`.
- [ ] Repeat-safe `complete` and `complete-batch`; remove the delete-on-error branch.
- [ ] `file_id` support in `prepare-batch`; new `folders/batch`.
- [ ] Paged reads for listing, folder tree and folder deletion.

**Done when:** sending the same `complete-batch` twice gives one row per file and deletes nothing.

### Phase 2: upload engine (Size: L)

- [ ] Queue, states, retry rules, speed control, tickets on demand.
- [ ] Connect the Files page to it, behind a `VITE_BULK_UPLOADER` switch.
- [ ] `useLiveRefresh` guard and slower refresh during uploads; session lock fix.

**Done when:** 1000 files complete in the test environment with injected failures.

### Phase 3: progress panel (Size: M)

- [ ] Provider, panel, filters, pause / cancel / retry, CSV list.
- [ ] Page-change, tab-close, sign-out and app-update behaviour.
- [ ] Mobile layout, dark mode, accessibility.

**Done when:** the counts match the database at the end of every test run.

Release Phases 2 and 3 together. The engine without the panel gives users no visible benefit.

### Phase 4: other upload paths (Size: L)

- [ ] Attachments, chat, whiteboard, mobile (section 7).

### Phase 5: large files and continuing later (Size: M)

- [ ] Resumable uploads, "continue after reload", leftover-file report.

## 9. Files expected to change

| File | Change |
|---|---|
| `supabase/migrations/<new>_drive_bulk_complete.sql` | New SQL function |
| `supabase/functions/api/index.ts` | Drive routes. Consider moving new code to `drive.ts`, as was done for `billing.ts` |
| `frontend/src/lib/upload/` (new) | Queue, transport, retry rules, progress calculation |
| `frontend/src/UploadContext.jsx` (new) | Makes the manager available to pages |
| `frontend/src/components/UploadPanel.jsx` (new) | Progress panel |
| `frontend/src/components/FileExplorer.jsx` | Hand files to the manager; remove the old upload loop. The file is 1019 lines, so this also reduces it |
| `frontend/src/App.jsx`, `index.css` | Mount the provider and panel; styles |
| `frontend/src/useRealtime.js`, both dashboards | Refresh without pile-up |
| `frontend/src/supabaseClient.js` | Working lock timeout |
| `frontend/src/components/PwaPrompt.jsx` | Delay the reload during uploads |

New code must also pass the CI limits: functions under 100 lines, complexity under 15, files under 700 lines.

## 10. Testing

**Automated**

- Queue: never more than the allowed uploads at once; every file ends in exactly one final state.
- Retry: 544, network error, expired ticket, "already exists", 401, 402, 413.
- Lost reply: `complete-batch` succeeds, the client sees an error and retries. Expect one row and the stored file still present.
- Security: another user's file id, another organisation's folder and a private folder are all refused.
- Progress: percent never goes backwards, zero-byte files work, totals add up.
- More than 1000 files in one folder: listing, size and deletion are all complete.
- `FileExplorerPlusMenu.test.jsx` mocks the current upload call. Update those tests; CI does not allow removing them.

**Load test (test environment, never production)**

| Run | Files | Purpose |
|---|---|---|
| 1 | 1000 x 10 KB | Database load |
| 2 | 1000 mixed (video, image, text) | Realistic case, like the one in the log |
| 3 | 1000 mixed, 60 s without network | Recovery |
| 4 | 3 users x 1000 at the same time | Shared server |
| 5 | Run 2 while others use Kanban and Timer | No effect on other pages |

After each run compare three numbers: files selected, `drive_files` rows, and objects in storage.

**Expected time (calculation, not a measurement).** Upload speed sets the minimum: 5 GB takes about 13 minutes at 50 Mbps and 7 minutes at 100 Mbps, plus overhead for each file. The aim is that nothing gets lost and the user always sees the state. No code can beat the connection speed.

## 11. Release and rollback

1. Take a database backup and keep a copy of the current Edge Function, as in earlier releases.
2. Apply the migration (it only adds a function).
3. Deploy the Edge Function. Old web tabs and the mobile app must still work.
4. Deploy the frontend with the switch off, then turn it on for testing and finally for everyone. `VITE_` values are fixed at build time, so each change needs a new build.
5. Watch `544` and `500` counts, unregistered files and database connections for several days.

**Rollback:** rebuild with the switch off, then restore the previous Edge Function if needed. The SQL function can stay because nothing else uses it.

## 12. Risks

| Risk | Protection |
|---|---|
| Retries delete good files (problem 4) | Phase 1 must be live before any client retries |
| Several users upload together | Per-browser limit, automatic slowdown, load test 4 |
| Two tabs double the load | Slowdown applies per tab; a shared limit can be added later if needed |
| Wrong session lock change signs users out | Separate commit with its own tests |
| Server is simply too small | Phase 0 shows it; then discuss section 5.8 |

## 13. Decisions needed

| # | Question | Suggestion |
|---|---|---|
| 1 | Largest supported upload? | Guarantee 1000, keep allowing up to 10,000 without a guarantee |
| 2 | Same file name already in the folder? Today a second copy is created. | Keep both for now; add "Skip existing" in Phase 5 |
| 3 | Is there a test server for the load test? | Needed before Phase 2 is released |
| 4 | May storage and database settings be changed if required? | Decide after Phase 0 results |
| 5 | Order of the remaining work? | Files on web first, then attachments, chat and mobile |

**First step after approval:** Phase 0, then Phase 1. Phase 1 has no visible change but removes the data-loss risk that everything else depends on.

> When this document is committed, add it to `index.md` as well. CI rule REPO-008 requires every document in `docs/` to be listed there.
