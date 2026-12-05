# Bill Buddy 2.3.0 (versionCode 13): Play Store release notes

Paste each block into Play Console → Release → "Release notes", inside its language tag.
Play allows at most 500 characters per language; each block below is within that limit.

## English (en-US)

```
<en-US>
NEW: Quick-add bubble! Add an expense from any screen without opening Bill Buddy. Turn it on in Profile.
• Works even when the app is in the background or closed
• No internet? Expenses are saved and sync automatically later

Improvements & fixes
• Bill splits and settlements are now accurate to the paisa
• Fixed expense dates sometimes showing one day off
• Cleaner Delete and Remove buttons
• Better support for larger text sizes
• Deleting your account now removes all your data
</en-US>
```

## Hindi (hi-IN)

```
<hi-IN>
नया: क्विक-ऐड बबल! अब किसी भी स्क्रीन से, Bill Buddy खोले बिना खर्च जोड़ें। इसे प्रोफ़ाइल में चालू करें।
• ऐप बैकग्राउंड में हो या बंद हो, तब भी काम करता है
• इंटरनेट नहीं है? खर्च सेव हो जाएगा और बाद में अपने-आप सिंक होगा

सुधार
• बिल का बंटवारा और हिसाब अब पैसे-पैसे तक सही
• खर्च की तारीख कभी-कभी एक दिन आगे-पीछे दिखने की समस्या ठीक की
• Delete और Remove बटन का नया, साफ़ डिज़ाइन
• बड़े टेक्स्ट साइज़ का बेहतर सपोर्ट
• अकाउंट डिलीट करने पर अब आपका पूरा डेटा हट जाता है
</hi-IN>
```

## Before you submit: Play Console declarations

This release adds new Android permissions, and Play checks them during review:

1. **Foreground service: special use** (`FOREGROUND_SERVICE_SPECIAL_USE`)
   - App content → Foreground service permissions → choose "Special use".
   - Explain it: "Shows a floating quick-add bubble the user turned on, so they can log a shared expense from any screen. The user can hide it or turn it off from the notification."
   - Play may ask for a short video showing the feature: turn the bubble on, add an expense from it, then use "Turn off" in the notification.
2. **Display over other apps** (`SYSTEM_ALERT_WINDOW`)
   - The user grants this from the system settings screen, after an in-app explanation. No form is usually needed, but reviewers look for that explanation, and the app already shows it.
3. **Data safety**: no change. The bubble saves the same expense data, to the same Firestore project.

## Build the upload bundle

Release signing needs `android/gradle.properties` with your upload-key settings (see `android/gradle.properties.example`).

```powershell
cd android; .\gradlew bundleRelease
```

Output: `android/app/build/outputs/bundle/release/app-release.aab`
