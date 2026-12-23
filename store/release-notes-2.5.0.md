# Bill Buddy 2.5.0 (versionCode 15): Play Store release notes

Paste each block into Play Console → Release → "Release notes", inside its language tag.
Play allows at most 500 characters per language; each block below is within that limit.

## English (en-US)

```
<en-US>
NEW: Bill Buddy has a fresh, simpler look!

• Share a group: invite friends by email
• Common pool: put money together each month and see what is left
• Borrowed money: note who borrowed from whom
• New PDF report that is easy to read
• In-app guide in English and Hindi
• Works better on tablets, in landscape and with large text

Fixes
• If deleting your account fails, your data now stays safe
• Amounts no longer get cut off after changing text size
</en-US>
```

## Hindi (hi-IN)

```
<hi-IN>
नया: Bill Buddy अब नए और आसान रूप में!

• दोस्तों को ईमेल से बुलाएँ और एक ही ग्रुप साथ में चलाएँ
• Common Pool: हर महीने साथ में पैसे जमा करें, बचा पैसा देखें
• उधार: किसने किससे लिया, लिखकर रखें
• नई PDF रिपोर्ट, समझने में आसान
• ऐप में हिंदी और अंग्रेज़ी गाइड
• टैबलेट, आड़ी स्क्रीन और बड़े अक्षरों पर बेहतर

सुधार
• अकाउंट डिलीट न हो पाए तो आपका डेटा सुरक्षित रहता है
• अक्षरों का साइज़ बदलने पर रकम अब नहीं कटती
</hi-IN>
```

## Before you submit

- Build from the `chore/cleanup-and-secrets` branch; `main` does not have this release yet.
- Friends can now be invited by email, so the app stores those email addresses. Check that the privacy policy and the Data safety form in Play Console mention this.
- No new permissions in this release.
- Test Export PDF, log in and adding an expense once in the release build.
- Build the bundle with `cd android; .\gradlew bundleRelease`. The output is `android/app/build/outputs/bundle/release/app-release.aab`.
