# Bill Buddy 2.6.0 (versionCode 16): Play Store release notes

Release name: `2.6.0`

Paste each block into Play Console → Release → "Release notes", inside its language tag.
Play allows at most 500 characters per language; each block below is within that limit.

## English (en-GB, the default language of the store listing)

```
<en-GB>
NEW: Track your own expenses too!

• My expenses: a private space for your own spending, nothing is split
• New cards on Home: tap to switch between your expenses and your group
• Insights show where your own money goes each month
• Borrowed money: see what you will get back and what you have to return
• PDF report and quick-add bubble work with My expenses too

Improved
• Better security for your account and shared groups
</en-GB>
```

## Hindi (hi-IN)

Only if Hindi is added as a language of the store listing.

```
<hi-IN>
नया: अब अपना खर्च भी अलग से लिखें!

• My expenses: सिर्फ़ आपके खर्च के लिए निजी जगह, कुछ बँटता नहीं
• Home पर नए कार्ड: दबाकर अपने खर्च और ग्रुप के बीच बदलें
• Insights में देखें कि हर महीने आपका पैसा कहाँ जाता है
• उधार: कितना वापस मिलेगा और कितना लौटाना है, एक नज़र में
• PDF रिपोर्ट और क्विक-ऐड बबल भी My expenses के साथ चलते हैं

सुधार
• आपके अकाउंट और साझा ग्रुप की बेहतर सुरक्षा
</hi-IN>
```

## Before you submit

- The new store screenshots show My expenses and the new Home cards, which need this version.
- Data safety form: corrected and sent for review on 23 Dec 2026. The matching privacy policy is live on Netlify (drag `store/privacy-site` onto the Deploys page to update it).
- Store description: the corrected text is in `store-description.txt`, sent for review on 23 Dec 2026.
- No new permissions in this release.
- Test log in, adding an expense in My expenses and in a group, and Export PDF once in the release build.
- Build the bundle with `cd android; .\gradlew bundleRelease`. The output is `android/app/build/outputs/bundle/release/app-release.aab`.
