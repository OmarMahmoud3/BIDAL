# BIDAL — FCM V1 Setup Verification Report (READ-ONLY)

**Date:** 2026-12-27  
**Mode:** READ-ONLY VERIFICATION (Zero app/DB/Edge Function modifications, zero builds, zero commits, zero secret printing)  
**Target:** `mobile-app/` (`com.bidal.app`, EAS Project `@omar044/bidal`, ID `0eccf9f9-ec09-44e8-b90d-c002d52dbb59`)

---

## 1. Eight-Point Verification Matrix

| # | Requirement | Status | Observed Evidence |
| --- | --- | --- | --- |
| **1** | Actual path of `google-services.json` | **PASS** | Found at `c:\Users\om776\Desktop\BIDAL\mobile-app\google-services.json` (valid JSON, contains `project_info.project_number`, `project_info.project_id`, `client[0].client_info.mobilesdk_app_id`, non-empty `api_key[]`; zero sensitive values printed). |
| **2** | Located inside `mobile-app/` only (no stray copies) | **PASS** | Recursive repository scan (excluding `node_modules`) returned exactly **1** file: `C:\Users\om776\Desktop\BIDAL\mobile-app\google-services.json`. Repo root and `admin-dashboard/` contain `0` copies. |
| **3** | `android.googleServicesFile` in `app.json` | **PASS** | `mobile-app/app.json` line 16 sets `"googleServicesFile": "./google-services.json"`, verified via `npx expo config --type public --json`. |
| **4** | Package name match (`com.bidal.app`) | **PASS** | `mobile-app/app.json` (`expo.android.package`) = `"com.bidal.app"`, resolved Expo config = `"com.bidal.app"`, and `mobile-app/google-services.json` (`client[0].client_info.android_client_info.package_name`) = `"com.bidal.app"` (100% match). |
| **5** | EAS Project ID & owner configuration | **PASS** | `mobile-app/app.json` sets `owner: "omar044"` and `extra.eas.projectId: "0eccf9f9-ec09-44e8-b90d-c002d52dbb59"`. `eas whoami` = `omar044` (Owner); `eas project:info` confirms `fullName: @omar044/bidal`, `ID: 0eccf9f9-ec09-44e8-b90d-c002d52dbb59`. |
| **6** | FCM V1 Credentials in Expo Dashboard (without reading/printing private keys) | **BLOCKED** | `eas credentials --help` confirms `eas credentials [-p android\|ios]` is interactive-only and provides no non-interactive read-only status flag. Local Android/EAS configuration is 100% compatible (`PASS`); remote presence of the uploaded FCM V1 Service Account Key must be visually confirmed in Expo Dashboard → `@omar044/bidal` → Credentials → Android (`com.bidal.app`). |
| **7** | Git tracking & Service Account / secret hygiene | **PASS** | Workspace scan found **`0`** Service Account / Admin SDK JSON files (`*adminsdk*`, `*service-account*`, `*fcm*.json`). `git ls-files` confirmed **`0`** tracked secrets (`google-services.json`, `.env`, `.pem`, `.p12`, `.jks`, `.keystore`). |
| **8** | Comparison with `docs/PUSH_NOTIFICATIONS_AUDIT.md` | **PASS** | Completed in Section 2 below. |

---

## 2. Comparison Against `docs/PUSH_NOTIFICATIONS_AUDIT.md`

| Audit Item from `PUSH_NOTIFICATIONS_AUDIT.md` | Previous Status | Updated Status Now | Remaining Work |
| --- | --- | --- | --- |
| **Firebase Android App (`com.bidal.app`) & `google-services.json` in `mobile-app/`** | **MISSING (Critical Blocker #1)** | **COMPLETED (`PASS`)** | Ready to be bundled into the next Android EAS build. |
| **`android.googleServicesFile` in `mobile-app/app.json`** | **MISSING (Critical Blocker #1)** | **COMPLETED (`PASS`)** | Resolved cleanly by `expo config`. |
| **Firebase Cloud Messaging API V1 + Service Account uploaded to Expo Dashboard** | **MISSING (Critical Blocker #1)** | **USER-COMPLETED (`BLOCKED` for CLI read-only check)** | Will be proven end-to-end when `getExpoPushTokenAsync` runs on a fresh Android EAS build. |
| **Android `ExpoPushToken` registration in `public.push_tokens`** | **BROKEN (`0` tokens)** | **READY FOR BUILD & RUNTIME TEST** | Requires a new Android EAS build (`development` or `preview`) so native `google-services.json` is compiled into the APK. |
| **Server-side automatic dispatch (Database Webhook on `public.notifications` INSERT)** | **MISSING (Critical Blocker #3)** | **STILL OPEN (Phase 2–3)** | Needed so `admin_notice`, moderation notices, and offline-sender messages dispatch automatically. |
| **Sign-out token deactivation & cross-account device token isolation** | **BROKEN (Critical Blocker #2 / High Security)** | **STILL OPEN (Phase 2 & 4)** | Deactivate token *before* `signOut()`, persist token in `AsyncStorage`, and claim token exclusively via `SECURITY DEFINER` RPC. |
| **Expo Push Receipts verification & `priority: 'high'` + Android channels** | **INCOMPLETE (High)** | **STILL OPEN (Phase 3–4)** | Add `priority: 'high'`, `bidal-messages` (`MAX`) channel, and receipt polling. |
| **Cold-start tap navigation race condition (`NotificationsProvider` vs `AuthNavigator`)** | **OPEN (High)** | **STILL OPEN (Phase 4)** | Synchronize cold-start deep-link push after auth route resolution. |

---

## 3. Conclusion

Phase 1 (Firebase & Expo FCM V1 local configuration) is **verified and complete**. The project is ready for your approval to begin **Phase 2–4** (database token-claim RPCs + Database Webhook, hardened `send-push-notification` Edge Function, mobile app sign-out/cold-start/channel fixes, and a new Android EAS build to verify live lock-screen delivery).
