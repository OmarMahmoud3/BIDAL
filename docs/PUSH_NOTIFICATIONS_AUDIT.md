# BIDAL — Comprehensive Push Notifications Audit (Phase 1 — READ-ONLY)

**Date:** 2026-12-27  
**Mode:** READ-ONLY AUDIT (Zero code, config, package, Edge Function, or DB modifications performed)  
**Target:** `mobile-app/` (Expo SDK `~58.1.5`, React Native `0.88.2`, Expo Router `~58.1.2`) + Supabase (`crlskecxfavjcywlqspl`)  
**Goal:** Deliver reliable Android notification shade & lock-screen Push Notifications across Foreground, Background, and Terminated states.

---

## 1. Executive Summary & Live Database Evidence

Although the foundational tables (`push_tokens`, `notification_preferences`, `notifications`), RLS policies, and the `send-push-notification` Edge Function already exist, **end-to-end Android Push Notifications are currently non-functional in production**.

**Verified Live Supabase Evidence (`crlskecxfavjcywlqspl`):**
- `public.push_tokens` total rows: **`0`** (`active_push_tokens_count = 0`).
- `public.notifications` total rows: **`22`** — **100% stuck at `push_status = 'pending'`** (`8 new_message`, `6 listing_status_change`, `5 admin_notice`, `3 listing_update`), **`0` sent**.
- `pg_net` extension: **not installed**; `pg_cron` extension: **not installed**; Database Webhook / `AFTER INSERT` dispatch trigger on `public.notifications`: **none**.
- `mobile-app/google-services.json`: **missing**; `android.googleServicesFile` in `mobile-app/app.json`: **missing**.

---

## 2. Detailed 15-Point Audit Findings

| # | Audit Question | Status | Verified Evidence |
| --- | --- | --- | --- |
| **1** | `expo-notifications` installed & version? | **Present** | `expo-notifications: "~58.1.12"`, `expo-device: "~58.0.5"`, `expo-constants: "~58.0.16"` in `mobile-app/package.json`. Config plugin registered in `mobile-app/app.json` with monochrome icon and `#0A6565` accent color. |
| **2** | Proper notification permission request? | **Partial** | `registerDevicePushToken(true)` calls `getPermissionsAsync()` → `requestPermissionsAsync()` after `ensureAndroidChannel()` (good for Android 13+ `POST_NOTIFICATIONS`), **but** it triggers immediately on auth mount without a contextual prompt and silently swallows all errors in an empty `catch {}` (`notificationsService.ts:152`). |
| **3** | Actually obtains `ExpoPushToken`? | **BROKEN on Android** | Calls `getExpoPushTokenAsync({ projectId })` using EAS project ID `0eccf9f9-ec09-44e8-b90d-c002d52dbb59`, **but** `google-services.json` is missing from `mobile-app/` and `app.json` lacks `android.googleServicesFile`. Without Firebase/FCM V1 initialization, Android fails to issue an `ExpoPushToken` (`0` tokens in DB). |
| **4** | Securely stored in `push_tokens`? | **Strong RLS, Schema Gap** | RLS is owner-scoped (`auth.uid() = user_id`), token format checked by regex (`^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_=-]+\]$`). **However**, constraint is `UNIQUE (user_id, expo_push_token)` instead of claiming device token ownership exclusively, allowing stale cross-account tokens on shared devices. |
| **5** | Multi-device support per account? | **Supported** | `push_tokens` allows multiple active rows per `user_id`, and `send-push-notification` queries all `is_active = true` tokens for `recipient_id`. |
| **6** | Token refresh & invalidation handling? | **BROKEN** | (a) No `addPushTokenListener` for FCM token rotation; (b) `lastRegisteredToken` is RAM-only (lost on app restart, breaking opt-out deactivation); (c) `deactivateCurrentDevicePushToken()` runs **after** `status === 'unauthenticated'` in `NotificationsProvider.tsx:37`, when `supabase.auth.getUser()` already returns `null` — so sign-out **never** deactivates the token! |
| **7** | `send-push-notification` Edge Function audit | **Partial / Limited** | Deployed & `ACTIVE` (`version: 1`, `verify_jwt: true`). Verifies JWT & entity ownership (`message`, `transaction`, `listing_status`), respects `notification_preferences`, and sends privacy-safe payloads. **Missing:** `admin_notice` support, server-to-server webhook trigger mode, `priority: 'high'`, 100-message batching, ticket ID storage, and rate limiting. |
| **8** | Correct Expo Push API usage? | **Partial** | Posts to `https://exp.host/--/api/v2/push/send` with `to`, `title`, `body`, `sound: 'default'`, `channelId: 'bidal-default'`, `data`. **Missing:** `priority: 'high'` (critical for Android Doze/Background/Terminated delivery), chunking to ≤100 messages per request, and `Expo-Access-Token` header if Enhanced Push Security is enabled. |
| **9** | Automatic dispatch when a notification is created? | **BROKEN / Client-Dependent** | Only triggered manually from the mobile client (`chatService.ts`, `ratingsService.ts`, `listingManagementService.ts`). **No** Supabase Database Webhook or `pg_net` trigger exists on `public.notifications`. Therefore: (a) **Admin Dashboard `admin_notice` campaigns are never pushed**, (b) **Admin listing moderation notifications are never pushed**, and (c) client network drops leave notifications permanently `pending`. |
| **10** | Push Receipts & invalid token cleanup? | **Incomplete** | Only inspects immediate **Push Tickets** (`DeviceNotRegistered` on ticket). Does **not** persist `ticket.id` or poll `https://exp.host/--/api/v2/push/getReceipts` to catch asynchronous FCM delivery failures (`DeviceNotRegistered`, `InvalidCredentials`, `MessageRateExceeded`). |
| **11** | Android Notification Channels? | **Partial** | Creates single channel `'bidal-default'` (`AndroidImportance.HIGH`) in `ensureAndroidChannel()`. Missing `lockscreenVisibility: AndroidNotificationVisibility.PUBLIC`, `showBadge: true`, and separate channels for chat (`bidal-messages` with `MAX` importance for heads-up) vs listing updates/admin notices. Also `ensureAndroidChannel()` is only called inside `registerDevicePushToken` (never if push registration fails or before login). |
| **12** | Foreground / Background / Terminated behavior? | **Partial / Untested** | Foreground handler is configured (`shouldShowBanner: true`, `shouldShowList: true`, `shouldPlaySound: true`). Background/Terminated OS display depends on FCM V1 + `priority: 'high'` + valid Android channel — currently blocked by missing Firebase/FCM setup. |
| **13** | Notification tap opens target screen via Expo Router? | **Race Condition on Cold Start** | `NotificationsProvider.tsx` listens to `addNotificationResponseReceivedListener` and `getLastNotificationResponseAsync()` and resolves `chat/[id]`, `listings/[id]`, or `profile/notifications`. **Bug:** on cold start (Terminated state), `router.push(target)` races with `AuthNavigator`'s `router.replace(ROUTES.tabsRoot)` in `app/_layout.tsx:50`, which can overwrite the target screen. |
| **14** | EAS & FCM Credentials completeness? | **INCOMPLETE** | `eas.json` has `development`, `preview`, `production` profiles and `app.json` has `eas.projectId`, **but** `google-services.json` is absent from `mobile-app/`, `android.googleServicesFile` is not set in `app.json`, and FCM V1 Service Account Key in EAS Credentials is unverified/missing. |
| **15** | Security & wrong-recipient risks? | **2 Real Security Risks** | See Section 5 below (Cross-account token leakage on shared devices + Wildcard CORS / unthrottled Edge Function invocation). |

---

## 3. Existing Components (Already Built & Reusable)

1. **Database Schema & Privacy-Safe Triggers (`20261225012000_add_notifications_and_push_tokens.sql`):**
   - `public.push_tokens`, `public.notification_preferences`, `public.notifications` with strict RLS and `enforce_notification_update_rules` trigger.
   - Server-side generators (`private.notify_on_new_message`, `private.notify_on_transaction_event`, `private.notify_on_listing_status_change`) that **never leak private chat message bodies** into lock-screen text and respect `private.is_blocked_between`.
2. **Mobile App Foundation (`mobile-app/src/features/notifications/`):**
   - `expo-notifications` (`~58.1.12`), `expo-device`, `expo-constants` already installed and plugin-configured.
   - `NotificationsProvider` mounted in `app/_layout.tsx` with foreground handler, preference sync, and Expo Router navigation resolver.
   - In-app notifications & preferences screen (`app/profile/notifications.tsx`).
3. **Edge Function (`supabase/functions/send-push-notification/index.ts`):**
   - Active on Supabase (`verify_jwt: true`) with caller authorization and preference checks.

---

## 4. Missing Components & Discovered Bugs

### Critical Blockers (Preventing Any Android Push Delivery)
1. **Missing Firebase Android App + `google-services.json` + EAS FCM V1 Service Account Key** — prevents `getExpoPushTokenAsync` from working on Android (`0` tokens registered).
2. **No Server-Side Automatic Dispatch on `public.notifications` INSERT** — `admin_notice`, admin moderation updates, and offline-sender events never invoke `send-push-notification`.
3. **Broken Sign-Out Token Deactivation** — `deactivateCurrentDevicePushToken()` runs after `status === 'unauthenticated'`, when `auth.getUser()` is already `null`.

### High-Priority Gaps
4. **Cross-Account Token Ownership Leak** — `push_tokens` lacks deactivation of the same `expo_push_token` belonging to a previous user on the same physical device.
5. **No Expo Push Receipts Processing** — `ticket.id` is discarded; asynchronous FCM rejections and stale tokens are never cleaned up.
6. **Cold-Start Navigation Race Condition** — `NotificationsProvider` `router.push()` races against `AuthNavigator` `router.replace(ROUTES.tabsRoot)`.
7. **RAM-Only `lastRegisteredToken` & Missing `addPushTokenListener`** — token rotation and post-restart opt-out fail silently.
8. **Missing `priority: 'high'` & Android Channel Setup on App Launch** — hurts Doze/Background/Terminated delivery reliability.

### Low / Hygiene
9. **Duplicate `@react-native-google-signin/google-signin` entry** in `mobile-app/app.json` `plugins`.
10. **Silent `catch {}`** in `registerDevicePushToken` hides registration errors during development/debugging.

---

## 5. Security Risks

| Risk | Severity | Details & Mitigation |
| --- | --- | --- |
| **Cross-Account Push Leakage on Shared Device** | **High** | Because sign-out fails to deactivate `push_tokens` and `UNIQUE (user_id, expo_push_token)` allows the same token under two users, User B signing in on User A's phone will receive User A's notifications (and vice versa). **Fix:** Deactivate token **before** `supabase.auth.signOut()` + add a `SECURITY DEFINER` RPC `register_my_push_token(...)` that claims the token for `auth.uid()` and deactivates any other user's row holding that exact `expo_push_token`. |
| **Wildcard CORS & Unthrottled Edge Function Calls** | **Medium** | `send-push-notification` sets `Access-Control-Allow-Origin: *` and has no per-caller rate limiting. **Fix:** Move dispatch to an internal Supabase Database Webhook authenticated with a shared secret header (`x-webhook-secret`, constant-time compare) instead of relying on mobile client calls. |
| **Lock-Screen Privacy (Verified Good)** | **Low / Positive** | Chat notifications already use generic Arabic text (`لديك رسالة جديدة في المحادثة. افتح التطبيق لقراءتها.`) — preserve this strictly! |

---

## 6. Phased Implementation Plan (Awaiting Approval)

### Phase 1 — Firebase, FCM V1 & EAS Credentials Setup (External / Config)
1. Create/open Firebase project for `com.bidal.app`, download `google-services.json`, place it at `mobile-app/google-services.json` (or configure via EAS File Secret `GOOGLE_SERVICES_JSON` so it stays out of public Git).
2. Add `"googleServicesFile": "./google-services.json"` under `expo.android` in `mobile-app/app.json` and remove the duplicate Google Sign-In plugin entry.
3. Generate a Firebase Service Account JSON key (Cloud Messaging API V1) and upload it to EAS (`eas credentials -p android` → Push Notifications FCM V1).

### Phase 2 — Database & Server-Side Automatic Dispatch (Supabase)
1. Additive migration:
   - Create `public.register_my_push_token(p_token, p_platform, p_device_name)` (`SECURITY DEFINER`) to upsert the token for `auth.uid()` and deactivate any stale rows for other users sharing that exact device token.
   - Create `public.deactivate_my_push_token(p_token)` (`SECURITY DEFINER`) + persist current token in `AsyncStorage` so deactivation works reliably across restarts and **before** `signOut()`.
   - Add `expo_ticket_id text` (or a small `push_delivery_tickets` table) to track Expo Push Tickets for receipt verification.
2. Configure a **Supabase Database Webhook** on `public.notifications` (`AFTER INSERT`) calling `send-push-notification` with an `x-webhook-secret` header stored in Supabase Edge Function Secrets — so **every** notification (`new_message`, `listing_update`, `listing_status_change`, `admin_notice`) is dispatched automatically on the server with zero client dependency.

### Phase 3 — Hardened Edge Function & Receipts Worker
1. Upgrade `supabase/functions/send-push-notification/index.ts`:
   - Support internal Database Webhook payload (`record` from `public.notifications`) authenticated via `x-webhook-secret`, while keeping backward compatibility if needed.
   - Add `priority: 'high'`, proper `channelId` per notification type (`bidal-messages`, `bidal-default`), and 100-message Expo Push API chunking.
   - Store returned Expo ticket IDs for receipt verification and immediately deactivate `DeviceNotRegistered` tokens.
2. Add a lightweight receipt-checking Edge Function (or scheduled job) calling `https://exp.host/--/api/v2/push/getReceipts` to mark final delivery status and deactivate expired tokens.

### Phase 4 — Mobile App Hardening (`mobile-app/`)
1. Initialize Android Notification Channels (`bidal-messages` with `AndroidImportance.MAX`, `bidal-default` with `AndroidImportance.HIGH`, `lockscreenVisibility: PUBLIC`) on app boot in `NotificationsProvider`.
2. Persist registered token in `AsyncStorage`, subscribe to `addPushTokenListener`, log safe non-secret diagnostics on failure, and call `deactivateCurrentDevicePushToken()` **before** `supabase.auth.signOut()` in `authService.ts`.
3. Fix cold-start tap navigation race in `NotificationsProvider` + `AuthNavigator` (wait until navigation is settled after auth redirect before `router.push(target)`).
4. Build a fresh **Android Development / Preview Build** via EAS (required whenever `google-services.json` / native FCM config changes).

---

## 7. Required Changes in EAS, Firebase, and Supabase

| Platform | Required Action |
| --- | --- |
| **Firebase Console** | Add Android app with package name `com.bidal.app` → download `google-services.json` → enable Firebase Cloud Messaging API (V1) → generate Service Account JSON key. |
| **EAS (`omar044` / `bidal`)** | Upload FCM V1 Service Account JSON via `eas credentials -p android`; optionally store `google-services.json` as EAS file env var; trigger a new Android build (`development` or `preview`). |
| **Supabase (`crlskecxfavjcywlqspl`)** | Set Edge Function secret `PUSH_WEBHOOK_SECRET` (and optional `EXPO_ACCESS_TOKEN`); create Database Webhook on `public.notifications` `INSERT` → `send-push-notification`; deploy updated Edge Function and additive SQL migration. |

---

## 8. Required Android Verification Matrix (After Implementation)

1. **Token Registration:** Fresh install on physical Android 13+ device → permission dialog appears → `ExpoPushToken[...]` saved in `public.push_tokens` with `is_active = true`.
2. **Foreground Delivery:** App open → send message from Account B → banner + sound appear without crashing.
3. **Background Delivery:** App minimized (Home button) → send message / admin notice → appears in Android notification shade & lock screen with privacy-safe text.
4. **Terminated (Killed) Delivery:** Force-close / swipe away app → send message / admin notice → appears in Android notification shade & lock screen → tap opens exact screen (`chat/[id]` or `profile/notifications`) without being overwritten by Home tabs.
5. **Multi-Device:** Same user logged into 2 Android devices → both receive the push.
6. **Shared-Device Security:** Account A signs out → token deactivated in DB → Account B signs in on same device → Account A's new messages do **NOT** appear on Account B's device.
7. **Opt-Out Respect:** User disables `push_enabled` or `new_message_enabled` → `push_status = 'skipped'`, zero OS push delivered.
8. **Admin Broadcast:** Send `admin_notice` from Admin Dashboard to a single test user → arrives on Android lock screen automatically via Database Webhook.
9. **Receipts & Stale Token Cleanup:** Uninstall app → send test push → Expo receipt returns `DeviceNotRegistered` → token automatically marked `is_active = false`.
