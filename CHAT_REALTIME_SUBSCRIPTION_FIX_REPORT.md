# BIDAL — تقرير إصلاح خطأ اشتراك Supabase Realtime في المحادثات

**الخطأ المُبلَّغ عنه:**
```text
cannot add `postgres_changes` callbacks for realtime:chat:<conversation_id> after `subscribe()`.
```
**الموقع الأصلي:** `src/features/chat/hooks/useConversationChat.ts:91`  
**تاريخ الإصلاح:** 2026-12-25

---

## 1. السبب الجذري الدقيق (بدليل مباشر من الكود ومكتبة `@supabase/realtime-js`)

بفحص [useConversationChat.ts](file:///c:/Users/om776/Desktop/BIDAL/src/features/chat/hooks/useConversationChat.ts) وجميع استخدامات `supabase.channel()` في المشروع (تبيّن أنه الموضع الوحيد في كامل التطبيق)، ومراجعة التنفيذ الفعلي داخل `node_modules/@supabase/realtime-js`:

1. **`RealtimeClient.channel(topic)` يعيد استخدام القناة القائمة بنفس الاسم** (`node_modules/@supabase/realtime-js/dist/main/RealtimeClient.js:336-349`):
   ```js
   const realtimeTopic = `realtime:${topic}`;
   const exists = this.getChannels().find((c) => c.topic === realtimeTopic);
   if (!exists) { ... } else { return exists; }
   ```
2. **`RealtimeClient.removeChannel(channel)` عملية غير متزامنة (Async)** (`RealtimeClient.js:257-263`):
   ```js
   async removeChannel(channel) {
     const status = await channel.unsubscribe(); // لا تُزال القناة من this.channels إلا بعد اكتمال unsubscribe()
     if (status === 'ok') { channel.teardown(); }
     return status;
   }
   ```
3. **`RealtimeChannel.on()` يرمي استثناءً فوريًا إذا كانت القناة في حالة `joining` أو `joined`** (`RealtimeChannel.js:417-423`):
   ```js
   const stateCheck = this.channelAdapter.isJoined() || this.channelAdapter.isJoining();
   if (stateCheck && typeCheck) {
     throw new Error(`cannot add \`${type}\` callbacks for ${this.topic} after \`subscribe()\`.`);
   }
   ```

**تسلسل حدوث الخطأ الفعلي:**
- عند تشغيل `useEffect` في بيئة التطوير (**React Strict Mode** الذي ينفذ `mount → cleanup → remount` فورًا) أو عند **مغادرة المحادثة والعودة إليها بسرعة** أو إعادة تركيب الشاشة:
  1. الدورة الأولى أنشأت قناة بالاسم الثابت ``chat:${conversationId}`` واستدعت `.subscribe()` فأصبحت حالتها `joining` داخل `supabase.getChannels()`.
  2. نفّذت React دالة Cleanup: `void supabase.removeChannel(channel)` — وبما أنها غير متزامنة (`async`)، **ظلّت القناة القديمة داخل `this.channels`** في حالة `joining`/`joined`.
  3. بدأت الدورة الثانية فورًا واستدعت `supabase.channel(\`chat:${conversationId}\`)` **بنفس الاسم الثابت**، فأرجع لها `RealtimeClient` **نفس كائن القناة القديمة المشتركة بالفعل**!
  4. عند السطر `91` (`.on('postgres_changes', ...)`), اكتشفت المكتبة أن القناة في حالة `joining`/`joined` ورمت الخطأ:
     `cannot add 'postgres_changes' callbacks for realtime:chat:<conversation_id> after 'subscribe()'.`
- **أثر ثانوي مصاحب تم اكتشافه أثناء الفحص:** لم يكن هناك حارس `isDisposed` داخل مستمعات `.on()` و`.subscribe((status) => ...)`, مما يعني أن استدعاء `CLOSED` عند تنظيف قناة قديمة قد يطمس حالة الاتصال `'connected'` للاشتراك الأحدث ويحولها خطأً إلى `'reconnecting'`.

---

## 2. الكود القديم الذي تسبب في الخطأ

```ts
// src/features/chat/hooks/useConversationChat.ts (قبل الإصلاح)
useEffect(() => {
  if (!conversationId || !userId || notFound) return;

  const channel = supabase
    .channel(`chat:${conversationId}`) // <-- اسم ثابت يعيد استخدام القناة القديمة قبل انتهاء removeChannel()
    .on('postgres_changes', { event: 'INSERT', ... }, ...) // <-- السطر 91: يرمي الخطأ عند إعادة الاستخدام
    .on('postgres_changes', { event: 'UPDATE', ... }, ...)
    .subscribe((status) => {
      // <-- بدون حارس isDisposed لحماية الاشتراك الأحدث من CLOSED الخاص بالقناة القديمة
      if (status === 'SUBSCRIBED') setConnectionState('connected');
      else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        setConnectionState('reconnecting');
      }
    });

  return () => {
    void supabase.removeChannel(channel);
  };
}, [conversationId, userId, notFound]);
```

---

## 3. التغيير المنفّذ وسبب صحته

1. **إنشاء وحدة إدارة دورة حياة اشتراك Realtime مستقلة وقابلة للاختبار:**
   [src/features/chat/utils/chatRealtimeSubscription.ts](file:///c:/Users/om776/Desktop/BIDAL/src/features/chat/utils/chatRealtimeSubscription.ts)
   - **`buildUniqueChatChannelTopic(conversationId)`:** يولّد اسمًا فريدًا لكل دورة اشتراك (`chat:${conversationId}:${subscriptionSequence}`). وبما أن تصفية `postgres_changes` في Supabase تعتمد على `filter: 'conversation_id=eq.<id>'` وليس على اسم الـ topic، فإن كل دورة تحصل على كائن قناة جديد تمامًا بحالة `closed` قبل إضافة أي مستمع.
   - **تسجيل جميع مستمعي `postgres_changes` (`INSERT` و`UPDATE`) قبل `.subscribe()`:** لا يمكن أبدًا استدعاء `.on()` على قناة `joining` أو `joined`.
   - **حارس `isDisposed` متزامن وإلغاء آمن (`cleanup()`):** بمجرد استدعاء `cleanup()` عند مغادرة المحادثة أو تغيير `conversationId` أو Strict Mode، يصبح `isDisposed = true` فورًا (متزامنًا)، فتُتجاهَل أي أحداث متأخرة (`INSERT`, `UPDATE`, `CLOSED`) من القناة القديمة، وتُنفَّذ `client.removeChannel(channel)` بشكل Idempotent مع `.catch(() => undefined)` دون المساس بالقناة الأحدث.
   - **معالجة حالات الاتصال دون حلقات إعادة اتصال:** `SUBSCRIBED → 'connected'`، و`CHANNEL_ERROR | TIMED_OUT | CLOSED` (فقط إذا `!isDisposed`) `→ 'reconnecting'`، مع ترك إعادة الاتصال التدريجي (Backoff) لعميل Supabase Realtime دون استدعاء `.subscribe()` يدويًا داخل Callback.
2. **تحديث [src/features/chat/hooks/useConversationChat.ts](file:///c:/Users/om776/Desktop/BIDAL/src/features/chat/hooks/useConversationChat.ts):**
   - استخدام `createChatRealtimeSubscription(...)` مع التحقق من صحة `conversationId` عبر `isValidUuid()`.
   - إعادة ضبط `header`, `messages`, `notFound` بأمان عند تبديل `conversationId` ومنع استجابات غير متزامنة قديمة عبر `cancelled`.

---

## 4. الملفات المُعدَّلة والمُنشأة
- **مُنشأ:** [src/features/chat/utils/chatRealtimeSubscription.ts](file:///c:/Users/om776/Desktop/BIDAL/src/features/chat/utils/chatRealtimeSubscription.ts)
- **مُعدّل:** [src/features/chat/hooks/useConversationChat.ts](file:///c:/Users/om776/Desktop/BIDAL/src/features/chat/hooks/useConversationChat.ts)
- **مُنشأ (اختبارات انحدار آلية):** [scripts/test-chat-realtime.mjs](file:///c:/Users/om776/Desktop/BIDAL/scripts/test-chat-realtime.mjs)

---

## 5. نتائج اختبارات الانحدار للسيناريوهات العشرة

نُفّذت الاختبارات الآلية في [scripts/test-chat-realtime.mjs](file:///c:/Users/om776/Desktop/BIDAL/scripts/test-chat-realtime.mjs) على الكود الإنتاجي المصرّف (`chatRealtimeSubscription.ts` + `chatHelpers.ts`) أمام محاكي دقيق لسلوك `@supabase/realtime-js` (بما فيه إعادة استخدام القنوات بنفس الاسم، ورمي الخطأ عند `.on()` بعد `.subscribe()`، وتأخير `removeChannel()` غير المتزامن):

| # | السيناريو | النتيجة | التحقق الفعلي |
| --- | --- | --- | --- |
| 1 | فتح محادثة لأول مرة | ✅ PASSED | تسجيل مستمعَي `INSERT` و`UPDATE` قبل `.subscribe()` والانتقال إلى `'connected'` عند `SUBSCRIBED`. |
| 2 | استقبال رسالة جديدة دون إعادة فتح المحادثة | ✅ PASSED | استقبال حدث `INSERT` وتعيين `isMine: false` فورًا. |
| 3 | إرسال رسالة من المستخدم الحالي | ✅ PASSED | استقبال الصدى بـ `isMine: true` ومنع التكرار عبر `sortAndDedupeMessages()`. |
| 4 | الانتقال من محادثة A إلى محادثة B أثناء تنظيف A | ✅ PASSED | عزل كامل للأحداث المتأخرة من A (`0` تسرب إلى B) وحماية حالة `'connected'` لـ B من `CLOSED` الخاص بـ A. |
| 5 | مغادرة المحادثة ثم العودة فورًا لنفس المحادثة | ✅ PASSED | توليد `topic` فريد جديد، صفر استثناءات `after subscribe()`، وبقاء القناة الثانية `joined` بعد اكتمال `cleanup` الأولى. |
| 6 | إعادة تركيب شاشة المحادثة (5 دورات متتالية سريعة) | ✅ PASSED | صفر أخطاء، بقاء قناة واحدة نشطة فقط، وصفر قنوات بعد التفكيك. |
| 7 | محاكاة React Strict Mode (دورة مزدوجة فورية) | ✅ PASSED | صفر أخطاء وعدم إتلاف القناة الثانية عند اكتمال تنظيف الدورة الأولى. |
| 8 | عدم تكرار الرسائل أو مستمعي الأحداث | ✅ PASSED | استلام حدث واحد يولّد استدعاءً واحدًا فقط (`hitCount = 1`). |
| 9 | عدم بقاء اشتراكات قديمة بعد مغادرة الشاشة | ✅ PASSED | `activeChannelCount === 0` بعد اكتمال `cleanup()`. |
| 10 | الرسائل التاريخية + حالة القراءة `UPDATE` + حالات الانقطاع | ✅ PASSED | تحديث `readAt` بدقة، معالجة `CHANNEL_ERROR`/`TIMED_OUT`/`CLOSED` دون استدعاء `.subscribe()` مكرر (`subscribeCalls === 1`)، وتجاهل `CLOSED` عند التنظيف المقصود. |

---

## 6. نتائج الفحوصات التقنية الثابتة
| الفحص | النتيجة |
| --- | --- |
| `node scripts/test-chat-realtime.mjs` | ✅ PASSED (`8/8` اختبارات تغطي السيناريوهات الـ 10 — Exit code `0`) |
| `node scripts/test-security-hardening.mjs` | ✅ PASSED (`10/10` — Exit code `0`) |
| `npm run typecheck` (`tsc --noEmit`) | ✅ PASSED (`0` أخطاء — Exit code `0`) |
| `npm run lint` (`expo lint`) | ✅ PASSED (`0` أخطاء و`0` تحذيرات — Exit code `0`) |
| `npx expo-doctor` | ✅ PASSED (`20/20 checks passed` — Exit code `0`) |

---

## 7. السيناريوهات التي لم يمكن اختبارها على جهاز فعلي في هذه الجلسة
- فتح شاشة المحادثة فعليًا وتبادل رسائل حية بين حسابين على **هاتف Android فعلي** (لعدم وجود محاكي أو جهاز Android متصل عبر ADB على هذه الآلة).
- **ملاحظة مهمة للاختبار الفوري:** لأن التغيير في كود TypeScript/JS فقط (دون أي تغيير Native)، يكفي إعادة تحميل التطبيق عبر Metro (`npx expo start --dev-client`) على نفس الـ Android Development Build (`eea46025-fbd0-4d31-83d2-d340d53a90d6`) لاختبار المحادثات مباشرة دون بناء APK جديد!

---

## 8. تأكيد حدود التغيير
- **لم تُجرَ أي تغييرات على Supabase أو قاعدة البيانات** (صفر Migrations، صفر تعديل على RLS أو الصلاحيات أو `chatService.ts` أو منطق تخزين الرسائل).
- **لم تُحذف أي ميزة Realtime** ولم يُخفَ الخطأ بشكل شكلي.
- **لم يُنفَّذ `git commit` أو `git push`**.
