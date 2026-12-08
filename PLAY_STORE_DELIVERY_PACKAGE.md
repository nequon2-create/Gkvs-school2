# GKVS School — Google Play Store & Production Delivery Package (Nequon)

> **Publisher / Organization:** Nequon (`nequon2@gmail.com` • `https://nequon.com`)  
> **App Name:** `GKVS School`  
> **Android Package ID:** `com.nequonsorganization.gkvsschool`  
> **EAS Project ID:** `5f8f2e08-5350-44e5-b1e1-6c95f345ddc7` (`owner: nequons-organization`)  
> **Supabase Project Ref:** `qrvkwwxeevtcciuhipbg` (`https://qrvkwwxeevtcciuhipbg.supabase.co`)  
> **Current Scale & Capacity:** Configured for GKVS School (~200 students) and hardened for 1,000+ concurrent school users.

---

## 1. Quick Launch Checklist (Final 3 Steps)

All database hardening migrations (`024`, `025`, `026`), security/auth upgrades, N+1 fixes, Play Store permission/branding fixes, static legal HTML pages, and lint/build remediations are complete in the repo & live DB. Execute these 3 operator actions in order before uploading to Google Play Console:

1. **Deploy the `mobile-login` Edge Function** *(requires your Supabase CLI login once)*:
   ```powershell
   npx supabase login
   npx supabase functions deploy mobile-login --project-ref qrvkwwxeevtcciuhipbg --no-verify-jwt
   ```
   > Why: Mobile apps authenticate via `mobile-login` (which verifies hashed passwords server-side and returns a real Supabase Auth JWT session). Keep `verify_jwt: false` because users hit this endpoint before holding a JWT.

2. **Deploy Admin Web (`apps/admin-web`) to Vercel / HTTPS Host**:
   ```powershell
   npm run build --prefix "e:\Gkvs school\apps\admin-web"
   ```
   Once deployed (e.g. `https://<your-admin-domain>`), verify these two Play-Store-required public pages load over HTTPS:
   - `https://<your-admin-domain>/privacy-policy.html`
   - `https://<your-admin-domain>/account-deletion.html`
   *(Optional)* Add `EXPO_PUBLIC_PRIVACY_POLICY_URL` and `EXPO_PUBLIC_ACCOUNT_DELETION_URL` in `apps/school-management-mobile/.env` pointing to those exact URLs before building your `.aab`. Notice the mobile app also bundles full in-app Privacy Policy & Account Deletion screens offline.

3. **Build & Submit Production Android `.aab` via EAS**:
   ```powershell
   cd "e:\Gkvs school\apps\school-management-mobile"
   npx eas-cli build --platform android --profile production
   ```
   When the `.aab` finishes, upload it in Google Play Console (**Closed Testing / Internal Testing** first with test accounts, then **Production**), or submit with:
   ```powershell
   npx eas-cli submit --platform android --profile production
   ```

---

## 2. Google Play Console — Store Listing Copy (Ready to Paste)

- **App Name (30 chars max):** `GKVS School`
- **Short Description (80 chars max):**  
  `Official GKVS School portal by Nequon for parents, students, and teachers.` *(74 chars)*
- **Full Description:**
  ```text
  GKVS School, developed by Nequon, connects parents, students, and teachers of Grameena Krida Vasati Shaale (Sharan Sirasagi) in one fast, secure school companion app.

  FOR PARENTS & STUDENTS:
  • Daily & Weekly Attendance: Track real-time attendance history and class percentages.
  • Homework & Assignments: View daily subject-wise homework and download teacher-shared sheets directly to your gallery.
  • Exam Timetables & Marks Cards: Access FA1, FA2, SA1, FA3, FA4, SA2, and Annual Karnataka-pattern marks cards cleanly.
  • Fee Overview: View tuition and ancillary fee status, paid history, and pending balances.
  • Multi-Child Switcher: Switch easily between siblings using school-issued login IDs.

  FOR TEACHERS:
  • Class Attendance: Mark daily attendance quickly in a dedicated mobile workflow.
  • Homework Posting: Capture or attach assignment images and send targeted or full-class homework.
  • Exam Marks Entry: Enter and review subject marks sorted in official exam order.
  • Class Arena & Student Directory: Review student profiles and class performance safely.

  Built with role-scoped security, encrypted credentials, and hardware-backed session storage by Nequon.
  ```
- **App Category:** `Education`
- **Support Email:** `nequon2@gmail.com`
- **Website:** `https://nequon.com`
- **Privacy Policy URL:** `https://<your-admin-domain>/privacy-policy.html`
- **Account Deletion URL (App Access / Data Safety):** `https://<your-admin-domain>/account-deletion.html`

---

## 3. Google Play App Access, Content Rating & Data Safety Answers

### A. App Access (Reviewer Test Credentials!)
Google Play reviewers test behind login walls — check **"All or some functionality is restricted"** in **App Access** and supply a dedicated **non-privileged demo student & demo teacher credential** (do NOT give admin web credentials):
1. Create 1 test student (e.g., `Login ID: DEMO001`, password known to you) and 1 test teacher in Admin Web (`Create Profile`), or designate a non-PII demo record before submission.
2. Provide Login Role (`Parent/Student`), Login ID, and Password in Play Console → **Policy → App content → App access**.

### B. Data Safety Questionnaire
- **Does your app collect or share any of the required user data types?** `Yes`
- **Is all user data collected by your app encrypted in transit?** `Yes` (HTTPS/TLS via Supabase)
- **Do you provide a way for users to request that their data is deleted?** `Yes` → point to `https://<your-admin-domain>/account-deletion.html` (and note deletion is also accessible inside Login & Profile → Legal & Data Protection → Account Deletion).
- **Declared Data Types (Collected, Not Shared with third-party marketers/advertisers, Ephemeral/Optional where applicable):**
  - **Personal info → Name & User IDs:** Required for school portal authentication & roster display.
  - **Personal info → Phone numbers / Email address:** Collected by school administration for guardian/teacher contact.
  - **Photos and videos → Photos:** Optional user content when teachers capture/upload homework photos or profile photos.
  - **App activity / Other info:** Academic marks, attendance records, and fee receipts (Educational app functionality).
- **Advertising ID (`AD_ID`):** Not used for personalized ads (App contains NO third-party ads).

### C. Target Audience & Content
- Target group includes families/parents & teachers using school-provisioned credentials (`No public child registration`, `No ads`, `No in-app purchases`).
- Answer the **Families Policy** check carefully if selecting under-13 students: emphasize **school-managed private portal, zero third-party ad SDKs, zero behavioral tracking**.

### D. Android Permissions Declared (`app.json`)
- `android.permission.CAMERA` — Teacher homework photo capture / profile photo upload.
- `android.permission.READ_MEDIA_IMAGES` — Uploading homework photos or saving marks cards/homework sheets (`expo-media-library` restricted strictly to `["images"]`).
- **Explicitly Blocked Permissions:** `RECORD_AUDIO`, `READ_MEDIA_VIDEO`, `READ_MEDIA_AUDIO` (prevents Android Photo/Video policy rejections).

---

## 4. Key Files & Live Architecture Reference

- **Supabase Live Database (`qrvkwwxeevtcciuhipbg`):**
  - [024_security_hardening_and_auth.sql](file:///e:/Gkvs%20school/supabase/migrations/024_security_hardening_and_auth.sql) — Salted password hashing (`extensions.crypt`), plaintext scrub triggers, strict role RLS across all 17 tables, Storage bucket ACLs, safe mobile RPCs (`verify_mobile_credentials`, `get_teacher_directory`, `get_class_arena_leaderboard`).
  - [025_scalability_indexes_and_rpcs.sql](file:///e:/Gkvs%20school/supabase/migrations/025_scalability_indexes_and_rpcs.sql) — 15 FK/composite indexes, aggregation RPCs (`get_billing_metrics`, `get_students_marks_averages`, `get_class_attendance_counts`, `get_attendance_trends`, `get_next_receipt_numbers`).
  - [026_lock_legacy_functions.sql](file:///e:/Gkvs%20school/supabase/migrations/026_lock_legacy_functions.sql) — Immutable `search_path` + `REVOKE ALL FROM anon, PUBLIC` on trigger/helper functions.
  - [mobile-login/index.ts](file:///e:/Gkvs%20school/supabase/functions/mobile-login/index.ts) — Edge Function authenticating mobile students/parents/teachers into real Supabase Auth JWT sessions.
- **Mobile App (`apps/school-management-mobile`):**
  - [app.json](file:///e:/Gkvs%20school/apps/school-management-mobile/app.json) & [eas.json](file:///e:/Gkvs%20school/apps/school-management-mobile/eas.json)
  - [secureStorage.ts](file:///e:/Gkvs%20school/apps/school-management-mobile/src/utils/secureStorage.ts) & [authStore.ts](file:///e:/Gkvs%20school/apps/school-management-mobile/src/store/authStore.ts)
  - [LegalPrivacyModal.tsx](file:///e:/Gkvs%20school/apps/school-management-mobile/src/components/LegalPrivacyModal.tsx) & [ErrorBoundary.tsx](file:///e:/Gkvs%20school/apps/school-management-mobile/src/components/ErrorBoundary.tsx)
- **Admin Web (`apps/admin-web`):**
  - [privacy-policy.html](file:///e:/Gkvs%20school/apps/admin-web/public/privacy-policy.html) & [account-deletion.html](file:///e:/Gkvs%20school/apps/admin-web/public/account-deletion.html)
  - [supabasePagination.ts](file:///e:/Gkvs%20school/apps/admin-web/src/utils/supabasePagination.ts) & [ErrorBoundary.tsx](file:///e:/Gkvs%20school/apps/admin-web/src/components/common/ErrorBoundary.tsx)
