# GKVS School Management System — 1,000-Student Scalability & Google Play Store Readiness Report

**Project:** GKVS School Management System (`gkvs-school-management`)  
**Scope Audited:**
- **Backend / Database:** Supabase project `qrvkwwxeevtcciuhipbg` (`Gkvs school`, `ap-south-1`, PostgreSQL 17.6.1.063)
- **Web Admin (`apps/admin-web`):** React 18 + Vite 6 + TypeScript
- **Mobile App (`apps/school-management-mobile`):** React Native 0.88 + Expo ~58 + Zustand (`com.nequonsorganization.gkvsschool`)
- **Audit Date:** December 8, 2026

---

## Executive Verdict

| Area | Status | Readiness Verdict |
|---|---|---|
| **Google Play Store Launch** | **NO-GO (Blocked)** | Critical security vulnerabilities (public `anon` read/write RLS, plain-text passwords in DB, open admin `/signup`, unauthenticated `promote_students` RPC) + Play Store policy gaps (over-broad `RECORD_AUDIO` / `READ_MEDIA_*` permissions, missing Privacy Policy & account deletion path, React Compiler lint errors). |
| **1,000+ Student Scalability** | **AT RISK (Needs Fixes)** | PostgreSQL 17 itself easily handles 1,000–10,000+ students, **but the app layer will silently truncate data at 1,000 rows** (PostgREST default limit with 0 `.range()` pagination calls) and **fire 1,001+ concurrent HTTP requests** on `/marks` (`MarksPage.tsx`) and 3,000 sequential calls on CSV attendance upload. |
| **Admin Web App (`admin-web`)** | **Builds Cleanly, Needs Query/Lint Fixes** | TypeScript (`tsc --noEmit`) and production Vite build (`tsc -b && vite build`) pass cleanly, but ESLint fails due to missing `eslint-plugin-react-refresh`, several pages contain N+1 loops, and `dailyBriefing.ts` queries a non-existent `receipts` table. |
| **Mobile App (`school-management-mobile`)** | **Compiles Cleanly, Needs Lint/Security/Play Store Fixes** | `tsc --noEmit` passes inside the mobile package, but `expo lint` reports **94 problems (64 errors, 30 warnings)** including React Compiler immutability errors (`experiments.reactCompiler: true` is enabled). |

> [!CAUTION]
> **Do not publish to Google Play Store until P0 Security & Policy blockers are resolved.** Because `SUPABASE_URL` and `SUPABASE_ANON_KEY` are embedded in the APK/AAB bundle and web JS bundle, anyone extracting the key today can read all student/parent PII (including Aadhar numbers, phone numbers, and plain-text passwords) and modify marks, fees, and attendance via the Supabase REST API.

---

## 1. Build, Type-Check & Lint Verification Results

| Check | Command | Result | Details |
|---|---|---|---|
| Web Type-Check | `npm run type-check --prefix apps/admin-web` | **PASS** | `tsc --noEmit` exited with code `0`. |
| Web Production Build | `npm run build --prefix apps/admin-web` | **PASS** | `tsc -b && vite build` succeeded in 16.70s (`2830` modules). |
| Web ESLint | `npm run lint --prefix apps/admin-web` | **FAIL** | Missing package `eslint-plugin-react-refresh` referenced by `apps/admin-web/eslint.config.js`. |
| Mobile Type-Check | `npx tsc --noEmit` (in `apps/school-management-mobile`) | **PASS** | Exited with code `0`. *(Note: running `tsc` from monorepo root fails due to TypeScript 6 `baseUrl` deprecation and React 18/19 type mismatch.)* |
| Mobile Expo ESLint | `npm run lint --prefix apps/school-management-mobile` | **FAIL** | **94 problems (64 errors, 30 warnings)** — `react-hooks/immutability` in `AppleTouchable.tsx` & `MarksCard.tsx`, `react-hooks/set-state-in-effect` across screens, `react/no-unescaped-entities`. |

---

## 2. Live Database & Data Volume Projection (1,000+ Students)

### Current Live Database Snapshot (`qrvkwwxeevtcciuhipbg`)
From `pg_stat_user_tables` and `list_tables`:
- `students`: **106 rows** (208 kB)
- `marks`: **34 rows** (1,544 kB)
- `exams`: **27 rows** (96 kB)
- `notifications`: **26 rows** (64 kB)
- `users`: **20 rows** (48 kB) / `auth.users`: **21 rows**
- `student_enrollment_history`: **20 rows** (32 kB)
- `exam_schedules`: **15 rows** (88 kB)
- `student_item_fees`: **15 rows** (56 kB)
- `subjects`: **14 rows** (80 kB)
- `fee_receipts`: **13 rows** (96 kB)
- `classes`: **12 rows** (80 kB)
- `class_item_fees`: **10 rows** (40 kB)
- `student_fees`: **2 rows** (128 kB), `student_attendance`: **2 rows** (128 kB)
- Unused / 0-row tables still in schema: `teachers` (0), `parents` (0), `attendance` (0), `teacher_attendance` (0), `teacher_ratings` (0), `certificates` (0), `fee_payments` (0), `fee_structure` (0), `school_settings` (0).

### Projected Row Growth at 1,000 Active Students
| Table | Per-Year Growth (1,000 Students) | 3-Year Total | Risk Level |
|---|---|---|---|
| `students` | 1,000 active (+ alumni) | ~1,500–2,000 | **HIGH** — hits PostgREST 1,000-row cap immediately |
| `student_attendance` | ~220,000 rows (1,000 × 220 days) | ~660,000 | **CRITICAL** — hits 1,000-row cap in 1 day of school-wide query |
| `marks` | ~36,000–48,000 rows (6 exams × 6–8 subjects) | ~144,000 | **HIGH** — hits 1,000-row cap for any multi-class/year query |
| `student_item_fees` | up to 5,000 rows (5 items × 1,000) | ~15,000 | **HIGH** — hits 1,000-row cap in `FeeReportsPage` & `BillingPage` |
| `fee_receipts` | ~2,000–5,000 rows | ~15,000 | **HIGH** — hits 1,000-row cap + missing `student_id` index |
| `student_fees` | 1,000 rows | ~3,000 | **HIGH** — hits 1,000-row cap at 1,001 students |

---

## 3. 1,000-Student Scalability Bottlenecks

### 3.1 Silent Data Truncation at 1,000 Rows (Zero `.range()` Pagination)
Supabase PostgREST enforces a default **`max_rows = 1000`** cap on responses. A full scan of `apps/admin-web/src` and `apps/school-management-mobile/src` found **0 uses of `.range()`**. Once student count reaches 1,001 (or receipts/item-fees/attendance exceed 1,000 rows), the following screens will **silently drop students and miscalculate financial totals**:

1. **Students Directory & Promotions:**
   - `apps/admin-web/src/hooks/useStudents.ts:31-47` fetches all students and filters client-side (`StudentsPage.tsx`, `PromotionsPage.tsx`). Student #1,001+ will vanish from the list.
2. **Fee Reports & Financial Totals (SEVERE):**
   - `apps/admin-web/src/pages/FeeReportsPage.tsx:258-290` loads **all** `students`, `student_fees`, `student_item_fees` (up to 5,000 rows for 1k students!), and `fee_receipts` in one `Promise.all` and aggregates in JS. At 1k students, `student_item_fees` and `fee_receipts` will truncate at 1,000 rows, producing **wrong pending/paid totals**.
   - `apps/admin-web/src/pages/Dashboard.tsx:119-154` and `apps/admin-web/src/pages/BillingPage.tsx:49-73` fetch **every** `fee_receipts`, `student_fees`, and `student_item_fees` row to sum `amount_paid` and `amount_pending` in JavaScript instead of using a PostgreSQL `SUM()` RPC.
   - `apps/admin-web/src/pages/SetFeesPage.tsx:451-460` (`fetchPublishedOverview`) loads all `students` and `student_fees` without pagination.
3. **Attendance Analytics & Trends:**
   - `apps/admin-web/src/hooks/useAttendance.ts:41-76` (`fetchAttendance`) and `337-347` (`getTrendData` for last 30 days) query raw rows. At 1,000 students × 30 days = **30,000 rows**, PostgREST truncates after 1,000 rows (1 day of data!), breaking monthly attendance charts.
4. **Data Export & Daily Briefing:**
   - `apps/admin-web/src/pages/SettingsPage.tsx:149-150` (`executeExportData`) only exports the first 1,000 students.
   - `apps/admin-web/src/utils/dailyBriefing.ts:28-30` fetches all `students` IDs unpaginated (use `{ count: 'exact', head: true }`).

### 3.2 Severe N+1 HTTP Request Storms
1. **`apps/admin-web/src/pages/MarksPage.tsx:119-139` (`fetchAllStudents`):**
   - Runs `Promise.all((data || []).map(async (student) => supabase.from('marks')...))` on mount.
   - At 1,000 students, opening `/marks` launches **1,001 simultaneous HTTP requests**, hitting browser socket limits (6/origin) and risking Supabase connection pool / rate-limit errors.
2. **`apps/admin-web/src/pages/MarksPage.tsx:201-224` (`handleApplyFilter`):**
   - Repeats the exact same `1 + N` per-student `marks` query loop when filters are applied.
3. **`apps/admin-web/src/pages/Dashboard.tsx:231-250`:**
   - Fires **15 separate queries** to `student_attendance` (one per day for the past 15 days), downloading up to 15,000 raw rows just to calculate 15 percentage numbers.
4. **`apps/admin-web/src/components/attendance/UploadAttendanceSheet.tsx:80-123`:**
   - Loops sequentially with `for (const record of records)` and performs **3 network requests per row** (`select student`, `auth.getUser()`, `upsert`). Uploading attendance for 1,000 students = **3,000 sequential HTTP calls**, likely timing out or freezing the browser.
5. **`apps/admin-web/src/pages/StudentAttendancePage.tsx:40-50`:**
   - Fires `1 + C` count queries (one per class). Replace with a single RPC/view.

### 3.3 Database Indexing, RLS Overhead & Schema Hygiene
From `get_advisors` (performance) and `pg_indexes` / `information_schema.triggers`:
- **14 Unindexed Foreign Keys** (Supabase Lint `0001`), notably:
  - `public.fee_receipts (student_id)` — **Critical:** `recalculate_student_fee_balance()` and mobile `ReceiptsScreen` filter `fee_receipts` by `(student_id, academic_year_id)` on every receipt insert/update/delete. Add composite index `(student_id, academic_year_id)`.
  - `public.student_enrollment_history (student_id, class_id, academic_year_id)` — all 3 FKs lack indexes.
  - `public.student_fees (class_id)`, `public.student_item_fees (class_id, academic_year_id)`, `public.certificates (student_id)`, `public.teacher_ratings (teacher_id)`, `public.student_attendance (marked_by)`, `public.teacher_attendance (marked_by)`, `public.class_fees (academic_year_id)`, `public.class_item_fees (academic_year_id)`, `public.fee_receipts (created_by)`.
- **Missing Composite Indexes for 1k Scale:**
  - `public.students (academic_year_id, is_active, class_id)` for fast filtered student counts & rosters.
  - `public.student_attendance (class_id, date)` for class-day sheets and `get_today_attendance_summary()`.
- **RLS `auth_rls_initplan` (28+ policies, Lint `0003`):** Policies on `attendance`, `exam_schedules`, `fee_structure`, `student_fees`, `fee_payments`, `events`, `notifications`, `certificates`, `exam_timetables`, `school_settings` call `auth.uid()` or `get_user_role(auth.uid())` directly per row instead of `(select auth.uid())`.
- **Multiple Permissive Policies (Lint `0006`):** 13 tables have overlapping permissive `SELECT`/`INSERT`/`UPDATE`/`DELETE` policies for `anon` and `authenticated`, multiplying per-row policy evaluation cost.
- **Duplicate Triggers on `classes`:** Both `classes_updated_at_trigger` (`update_classes_updated_at()`) and `update_classes_updated_at` (`update_updated_at_column()`) fire `BEFORE UPDATE` on `classes`.
- **Row-by-row PL/pgSQL Loop in `promote_students()`:** Loops `FOREACH v_student_id IN ARRAY p_student_ids` doing individual `SELECT` + `INSERT` + `UPDATE`. Works for a single class (~40–80 students), but should be refactored to set-based SQL for bulk school-wide promotions.

### 3.4 UI Rendering & Functional Bugs Found
- **Broken Table Name in `apps/admin-web/src/utils/dailyBriefing.ts:78`:** Queries `.from('receipts')` instead of `fee_receipts`, so today's fee collection in Daily Briefing always reports `₹0`.
- **Simulated / Hardcoded Fallback Data in Production UI:**
  - `apps/admin-web/src/pages/Dashboard.tsx:241-244` substitutes random fake attendance (`88 + Math.floor(Math.random() * 10)%`) whenever a day has `0` attendance records.
  - `apps/admin-web/src/pages/SettingsPage.tsx:121-123` displays hardcoded RAM (`120 / 500 MB`) and Egress (`4.5 / 5 GB`).
- **Receipt Number Race Condition (`apps/admin-web/src/pages/CreateReceiptPage.tsx:184-199`):** Computes next receipt number via `count(*) + 1` in the client instead of relying solely on a DB sequence (`fee_receipts_receipt_number_seq` / item sequence), risking duplicates under concurrent billing.
- **Unvirtualized Lists:**
  - Web: `StudentsPage.tsx`, `FeeReportsPage.tsx`, `PromotionsPage.tsx`, `MarksPage.tsx` render all items via `.map()` into DOM. At 1,000+ students (or 5,000 `student_item_fees` rows), pagination (25–50/page) is essential.
  - Mobile: Only `AttendanceScreen.tsx` uses `FlatList`; `TeacherStudentListScreen.tsx`, `LeaderboardScreen.tsx` (parent & teacher), `MarksScreen.tsx`, `ReceiptsScreen.tsx`, `EventsScreen.tsx`, `HomeworkScreen.tsx` use `ScrollView`. (Acceptable for ~40–60 students per class, but switching `TeacherStudentListScreen` and `LeaderboardScreen` to `FlatList` prevents memory spikes if classes grow or avatars are large.)
- **No React Error Boundaries:** Neither `admin-web` nor `school-management-mobile` wraps navigation/routes in an `ErrorBoundary`, so an unexpected render error crashes the entire app.

---

## 4. Backend & Mobile Security Audit (CRITICAL P0 Blockers)

> [!WARNING]
> **All items in Section 4 are live in production (`qrvkwwxeevtcciuhipbg`) right now and must be remediated before publishing to Google Play.**

### 4.1 Plain-Text Passwords & Open `{public}` RLS Policies
- **What exists:**
  - `public.students` and `public.teachers` store plain-text `password` and `login_id` columns.
  - Mobile login (`apps/school-management-mobile/src/screens/auth/LoginScreen.tsx:44-48` and `AccountSwitcherModal.tsx:98-103`) queries `students` / `teachers` directly from the client using the `anon` key without creating a Supabase Auth session.
  - Because mobile uses `anon`, RLS policies were opened to `{public}` with `qual = true` and `with_check = true`:
    - `students`: `"Enable read access for all students"` (`{public}`, `SELECT`, `true`) & `"Enable update access for all users"` (`{public}`, `UPDATE`, `true`). **Anyone can read every student's Aadhar number, DOB, address, parent phone/email, `login_id`, and plain-text `password`, and overwrite student records.**
    - `teachers`: `"Enable read access for all teachers"` (`{public}`, `SELECT`, `true`) exposes `teachers.login_id` and plain-text `teachers.password`.
    - **Unauthenticated `ALL` / write access (`{public}`, `true`)** on `fee_receipts`, `class_fees`, `class_item_fees`, `student_item_fees`, `exams`, `marks`, `homework`, `student_attendance`, `teacher_attendance`, `teacher_ratings`.
    - `student_enrollment_history`: allows any `authenticated` user to `INSERT/UPDATE/DELETE`.
  - Additionally, `apps/admin-web/src/pages/SettingsPage.tsx:149-173` (`executeExportData`) runs `select('*')` on `students` and `teachers`, exporting plain-text passwords and Aadhar numbers into CSV files.

### 4.2 Unauthenticated `SECURITY DEFINER` RPCs
Supabase Security Advisor (`0028` / `0029`) flagged **10 `SECURITY DEFINER` functions** executable by `anon` via `/rest/v1/rpc/...`:
- **`promote_students(uuid[], uuid, uuid)`** — **Critical:** An unauthenticated caller can promote or move any student IDs to any class/year!
- Also exposed to `anon`: `get_user_role`, `get_class_student_count`, `get_student_attendance_percentage`, `get_student_exam_average`, `get_teacher_average_rating`, `handle_new_user`, `update_classes_updated_at`, `update_student_fees_on_payment`, `update_updated_at_column`.

### 4.3 Open Admin Self-Registration (`/signup`)
- `apps/admin-web/src/context/AuthContext.tsx:97-109` calls `supabase.auth.signUp` with `options: { data: { role: 'admin', full_name } }`.
- `public.handle_new_user()` reads `NEW.raw_user_meta_data->>'role'` directly.
- **Impact:** Anyone who opens `/signup` on your deployed Vercel URL (`apps/admin-web/src/App.tsx:97`) can create an `admin` account and gain full admin write privileges!

### 4.4 Storage Bucket & File Upload Risks
- All 6 buckets (`teacher-photos`, `student-gallery`, `teacher-gallery`, `student-photos`, `profiles`, `avatars`) have `public = true`, `file_size_limit = null`, and `allowed_mime_types = null`.
- `storage.objects` policies allow `{public}` `INSERT`, `UPDATE`, and `DELETE` on `student-gallery`, `teacher-gallery`, `profiles`, and `student-photos`/`avatars` — meaning anonymous users can delete or overwrite school photos/files, or upload arbitrary large/non-image files.
- `apps/admin-web/src/components/settings/UploadLogoModal.tsx:42-48` uploads to bucket `'school-assets'`, which does **not exist** in `storage.buckets`.

### 4.5 Other Security & Data Leaks
- **Unencrypted Mobile Session (`apps/school-management-mobile/src/store/authStore.ts`):** `expo-secure-store` is installed in `package.json`, but `authStore.ts` persists `school_app_user` and `school_app_accounts` in plain `AsyncStorage`.
- **Unscoped Notifications (`apps/school-management-mobile/src/screens/teacher/HomeScreen.tsx:35-39`):** Queries `.from('notifications').select('*').limit(5)` with no `user_id` filter.
- **Raw DB Errors in UI (`apps/school-management-mobile/src/screens/parent/ProfileScreen.tsx:155,173`):** Shows `JSON.stringify(attErr)` in `Alert.alert`.
- **Auth Config (`auth_leaked_password_protection`):** Leaked password protection (HaveIBeenPwned check) is disabled in Supabase Auth.
- **Legacy Web-Mobile Routes Exposed (`apps/admin-web/src/App.tsx:101-103`):** `/mobile`, `/mobile/login/:role`, `/mobile/parent/home` are still mounted on the web app.

---

## 5. Google Play Store Launch Readiness (`apps/school-management-mobile`)

### 5.1 `app.json` & `eas.json` Configuration Check
- **Package ID:** `com.nequonsorganization.gkvsschool` (configured)
- **EAS Project ID:** `5f8f2e08-5350-44e5-b1e1-6c95f345ddc7` (configured, `eas.json` has `production.autoIncrement: true`)
- **Issues Found:**
  1. **Over-Broad Android Permissions (`apps/school-management-mobile/app.json:19-27`):**
     - Declares `android.permission.RECORD_AUDIO` (unused — no audio recording exists in the app).
     - Declares `READ_MEDIA_IMAGES`, `READ_MEDIA_VIDEO`, `READ_MEDIA_AUDIO`, `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE`. Under **Google Play's Photo and Video Permissions policy**, apps that only need occasional image selection/saving should use Android Photo Picker (`expo-image-picker` without `READ_MEDIA_VIDEO` / `READ_MEDIA_AUDIO`) and scoped storage, or Google Play reviewers will reject the build unless a core-gallery-app justification is approved.
  2. **App Display Name (`app.json:3`):** `"name": "Gkvs school"` (lowercase `s`). Recommend `"GKVS School"`.
  3. **Explicit `android.versionCode`:** Missing in `app.json` (relies on EAS remote `autoIncrement: true`; confirm remote state with `eas build:version:get` before building AAB).
  4. **Duplicate `app.json` at Monorepo Root:** `e:\Gkvs school\app.json` duplicates `extra.eas.projectId` and can confuse Expo CLI if run from root.
  5. **React Compiler Enabled with Lint Errors (`app.json:63`):** `"experiments": { "reactCompiler": true }` is enabled while `expo lint` reports **64 errors** (`react-hooks/immutability` in `AppleTouchable.tsx` and `MarksCard.tsx`, `react-hooks/set-state-in-effect`). Either fix the 64 lint errors or disable `reactCompiler` before building the production AAB so animated touchables/modals don't misbehave in release builds.

### 5.2 Play Store Policy, Branding & Content Issues
1. **Privacy Policy (Mandatory):** Play Console requires a publicly hosted Privacy Policy URL (and best practice is an in-app link on Login & Profile screens), especially because the app processes **children's / minors' personal data** (name, DOB, Aadhar number, address, photos, academic records, parent phone/email).
2. **Data Safety & Encryption Disclosure:** Once plain-text passwords and open `{public}` RLS are fixed, declare encrypted transit (HTTPS/TLS via Supabase) and specify which PII types are collected and for what purpose (app functionality, school administration).
3. **Account Deletion Requirement:** Google Play requires apps with account login to provide a clear way for users/parents to request account & data deletion (e.g., an in-app "Request Account Deletion / Contact School Admin" section + web URL for Play Console).
4. **Branding & Copy Polish:**
   - `apps/school-management-mobile/src/screens/auth/RoleSelectionScreen.tsx:91` displays `"Designed with Apple Human Interface Standards"` — remove/replace `"Apple"` branding before submitting to Google Play Store.
   - `apps/school-management-mobile/src/screens/auth/LoginScreen.tsx:193` displays `© 2025 Sharana Sirasigi School` (update year / school spelling consistency).
5. **Unused Template Assets (`apps/school-management-mobile/assets/images/`):**
   - Remove unused Expo starter images (`react-logo.png`, `react-logo@2x.png`, `react-logo@3x.png`, `partial-react-logo.png`) and duplicate/large `hacker_card.jpg` (891 kB) if `hacker_card.png` (77 kB) is used, to shrink the AAB download size.

---

## 6. Prioritized Action Plan (Before Play Store & 1k Rollout)

### Phase P0 — Mandatory Before Play Store Launch (Security & Policy Blockers)
1. **Replace Plain-Text Mobile Auth with Proper Auth / Signed Edge Function + Scoped RLS:**
   - Recommended path: Provision Supabase Auth users for students/parents and teachers (using synthetic emails like `<login_id>@gkvs.internal` or phone/email), OR issue signed Supabase JWTs via a dedicated Supabase Edge Function (`mobile-login`) that verifies `bcrypt`/`scrypt` password hashes server-side (never returning `password` to clients).
   - Drop `password` columns from client-readable projections (and eventually drop plain-text `password` columns after migrating to hashed passwords / Supabase Auth).
   - Replace all `{public}` `qual = true` RLS policies on `students`, `teachers`, `fee_receipts`, `student_fees`, `student_item_fees`, `class_fees`, `class_item_fees`, `marks`, `exams`, `homework`, `student_attendance`, `teacher_attendance`, `teacher_ratings` with role-scoped `authenticated` policies (Admin = full access; Teacher = assigned classes/own records; Student/Parent = own `student_id` only).
2. **Lock Down `admin-web` Signup & `SECURITY DEFINER` RPCs:**
   - Disable public `/signup` admin creation (or remove `SignUpPage` route in `App.tsx` and create admins only via Supabase dashboard / service-role script). Update `handle_new_user()` so it never trusts client-supplied `role = 'admin'`.
   - `REVOKE EXECUTE ON FUNCTION public.promote_students(...) FROM anon, public;` and enforce `get_user_role(auth.uid()) = 'admin'` inside `promote_students()`. Do the same for helper/trigger functions and set `SET search_path = public, pg_catalog` on all functions.
   - Enable **Leaked Password Protection** in Supabase Auth settings.
3. **Lock Down Storage Buckets:**
   - Set `file_size_limit` (e.g., `5242880` = 5 MB) and `allowed_mime_types` (`image/jpeg,image/png,image/webp`) on photo/gallery buckets.
   - Remove `{public}` `INSERT`/`UPDATE`/`DELETE` policies on `storage.objects`; restrict writes to `authenticated` admins/teachers. Create the missing `school-assets` bucket or point `UploadLogoModal.tsx` to an existing bucket.
4. **Fix Play Store App Config & Policy Requirements (`apps/school-management-mobile`):**
   - Remove `RECORD_AUDIO`, `READ_MEDIA_VIDEO`, `READ_MEDIA_AUDIO`, `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE` (and check if `expo-media-library` `granularPermissions` can be narrowed to `["images"]` or replaced with `expo-sharing` / Android Photo Picker).
   - Add a **Privacy Policy** URL & in-app link + **Account Deletion request instructions** on Profile/Login screens.
   - Remove `"Designed with Apple Human Interface Standards"` from `RoleSelectionScreen.tsx` and update copyright year in `LoginScreen.tsx`.
   - Fix the 64 `expo lint` errors (especially `AppleTouchable.tsx` and `MarksCard.tsx` React Compiler immutability errors) or disable `experiments.reactCompiler` in `app.json` and re-run `expo lint` to green.
   - Migrate `authStore.ts` sensitive session storage to `expo-secure-store` (or Supabase Auth session).

### Phase P1 — Required for Reliable 1,000+ Student Performance
1. **Eliminate 1,000-Row PostgREST Truncation:**
   - Add server-side pagination (`.range(from, to)`, e.g. 50/page) and server-side search (`.ilike(...)`) to `useStudents.ts` / `StudentsPage.tsx`, `FeeReportsPage.tsx`, `SetFeesPage.tsx`, and `SettingsPage.tsx` CSV export (also exclude `password` from CSV export!).
   - Move `Dashboard.tsx`, `BillingPage.tsx`, and `useAttendance.ts` trend/summary calculations into **PostgreSQL RPC functions** (`get_dashboard_metrics`, `get_billing_metrics`, `get_attendance_trends`) that return aggregated totals/percentages instead of downloading thousands of raw rows.
2. **Eliminate N+1 Query Storms:**
   - Refactor `MarksPage.tsx` (`fetchAllStudents` & `handleApplyFilter`) to use a single SQL view/RPC returning student averages instead of 1,001 parallel `marks` queries.
   - Refactor `UploadAttendanceSheet.tsx` to look up all students in one `.in('registration_number', ...)` query and perform a single batch `.upsert(...)`.
   - Refactor `StudentAttendancePage.tsx` class counts into one grouped query/RPC.
3. **Add Missing Database Indexes & Clean Up RLS/Triggers:**
   - Add indexes on `fee_receipts (student_id, academic_year_id)`, `student_enrollment_history (student_id)`, `student_enrollment_history (academic_year_id)`, `student_enrollment_history (class_id)`, `students (academic_year_id, is_active, class_id)`, `student_attendance (class_id, date)`, `student_fees (class_id)`, `student_item_fees (class_id, academic_year_id)`, `teacher_ratings (teacher_id)`.
   - Wrap `auth.uid()` in `(select auth.uid())` across RLS policies, consolidate duplicate permissive policies, and drop the duplicate `classes_updated_at_trigger` on `classes`.
4. **Fix Functional Bugs Discovered During Audit:**
   - `apps/admin-web/src/utils/dailyBriefing.ts:78`: change `.from('receipts')` to `.from('fee_receipts')` and exclude cancelled receipts.
   - `apps/admin-web/src/pages/Dashboard.tsx:241-244`: remove fake `88 + Math.random() * 10` attendance fallback; show `0%` / "Not Marked" when no records exist.
   - `apps/admin-web/src/pages/SettingsPage.tsx:121-123`: replace hardcoded RAM/egress placeholders with real metrics or remove misleading gauges.
   - `apps/admin-web/src/pages/CreateReceiptPage.tsx`: use DB-generated sequence numbers safely on insert instead of `count(*) + 1` client-side race.
   - `apps/school-management-mobile/src/screens/teacher/HomeScreen.tsx:35-39`: scope `notifications` query to the logged-in user.

### Phase P2 — Hardening & Polish
- Add React `ErrorBoundary` wrappers in both `admin-web` and `school-management-mobile`.
- Replace `ScrollView` + `.map()` with `FlatList` in `TeacherStudentListScreen.tsx` and `LeaderboardScreen.tsx`.
- Install missing `eslint-plugin-react-refresh` in `apps/admin-web` so `npm run lint` passes in CI.
- Remove legacy `/mobile` routes from `apps/admin-web/src/App.tsx` if unused, remove raw `JSON.stringify` error alerts in `ParentProfileScreen.tsx`, and clean up unused template images in `assets/images/`.
- Verify bulk student CSV/Excel onboarding exists or add a bulk student import tool before onboarding 1,000 students manually.
