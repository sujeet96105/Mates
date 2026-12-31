import type { IconName } from '../ui/Icon';
import type { TabId } from '../screens/nav';

export type GuideLang = 'en' | 'hi';

export interface GuideText { title: string; what: string; steps: string[]; note?: string }

export interface GuideTopic {
  id: string;
  icon: IconName;
  /** Where the "Open" button goes. */
  open?: TabId | 'group' | 'add' | 'profile';
  /** About sharing with friends: left out in "Just me" mode. */
  shared?: boolean;
  en: GuideText;
  hi: GuideText;
}

export const GUIDE: GuideTopic[] = [
  {
    id: 'solo', icon: 'user', open: 'home',
    en: {
      title: 'Track only your own expenses', what: 'Use the app alone. Nothing is split and only you can see it.',
      steps: ['On Home, tap the My expenses card behind the group card.', 'Tap Add expense and enter the amount. You can also write what it was for.', 'Open Expenses, then Insights, to see where your money goes.', 'Tap the group card behind it to go back to your group.'],
      note: 'Your own expenses and your group expenses are kept apart. Switching never deletes or mixes anything.',
    },
    hi: {
      title: 'सिर्फ़ अपना खर्च लिखें', what: 'ऐप अकेले इस्तेमाल करें। कुछ बँटता नहीं और इसे सिर्फ़ आप देख सकते हैं।',
      steps: ['Home पर ग्रुप वाले कार्ड के पीछे My expenses कार्ड दबाएँ।', 'Add expense दबाएँ और रकम लिखें। चाहें तो किस चीज़ का खर्च था, वह भी लिखें।', 'पैसा कहाँ जा रहा है, यह देखने के लिए Expenses में Insights खोलें।', 'ग्रुप में वापस जाने के लिए पीछे वाला ग्रुप कार्ड दबाएँ।'],
      note: 'आपका अपना खर्च और ग्रुप का खर्च अलग-अलग रहते हैं। बदलने से कुछ भी डिलीट या मिक्स नहीं होता।',
    },
  },
  {
    id: 'group', icon: 'users', open: 'group', shared: true,
    en: {
      title: 'Groups and friends', what: 'A group is the people who share bills, such as your flat or a trip.',
      steps: ['Tap the group name at the top.', 'Type a name and tap Add. Add yourself too.', 'To make another group, tap Create new group.', 'Tap Open to switch to another group.'],
      note: 'Each group has its own expenses, pool and records.',
    },
    hi: {
      title: 'ग्रुप और दोस्त', what: 'ग्रुप यानी वे लोग जो साथ में खर्च बाँटते हैं, जैसे आपका फ्लैट या कोई ट्रिप।',
      steps: ['सबसे ऊपर ग्रुप के नाम पर टैप करें।', 'नाम लिखकर Add दबाएँ। अपना नाम भी जोड़ें।', 'नया ग्रुप बनाने के लिए Create new group दबाएँ।', 'दूसरा ग्रुप खोलने के लिए Open दबाएँ।'],
      note: 'हर ग्रुप के खर्च, पूल और रिकॉर्ड अलग रहते हैं।',
    },
  },
  {
    id: 'invite', icon: 'users', open: 'group', shared: true,
    en: {
      title: 'Invite friends by email', what: 'Your friend opens the same group on their own phone.',
      steps: ['Tap the group name at the top.', 'Tap Invite next to your friend\'s name.', 'Enter their Gmail and tap Write invitation email. Then tap Send in your mail app.', 'Your friend installs Bill Buddy, signs in with that same email and taps Join on Home.'],
      note: 'Everyone in the group can add expenses, pool money and borrowed money. Only the owner can remove friends or delete the group. If you remove a friend, they can no longer open it.',
    },
    hi: {
      title: 'दोस्तों को ईमेल से बुलाएँ', what: 'आपका दोस्त यही ग्रुप अपने फ़ोन पर खोल सकता है।',
      steps: ['सबसे ऊपर ग्रुप के नाम पर टैप करें।', 'दोस्त के नाम के सामने Invite दबाएँ।', 'उसका Gmail लिखें और Write invitation email दबाएँ। फिर मेल ऐप में Send दबाएँ।', 'दोस्त Bill Buddy इंस्टॉल करे, उसी ईमेल से लॉगिन करे और Home पर Join दबाए।'],
      note: 'ग्रुप में सभी लोग खर्च, पूल का पैसा और उधार जोड़ सकते हैं। दोस्त को हटाना या ग्रुप डिलीट करना सिर्फ़ ग्रुप बनाने वाला कर सकता है। जिसे हटाया गया, वह ग्रुप नहीं खोल पाएगा।',
    },
  },
  {
    id: 'home', icon: 'home', open: 'home',
    en: { title: 'Home', what: 'A quick look at this month.', steps: ['The front card shows the money left in the pool, or this month\'s spending if you have no pool.', 'Recent expenses are listed below it.', 'Tap See all or any card below it to open that section.'] },
    hi: { title: 'Home', what: 'इस महीने का पूरा हाल एक नज़र में।', steps: ['आगे वाले कार्ड में पूल का बचा पैसा दिखता है। पूल न हो तो इस महीने का खर्च दिखता है।', 'उसके नीचे हाल के खर्च दिखते हैं।', 'See all या नीचे के किसी कार्ड पर टैप करके वह हिस्सा खोलें।'] },
  },
  {
    id: 'add', icon: 'plus', open: 'add', shared: true,
    en: {
      title: 'Add an expense', what: 'Write down what was spent. The app splits it equally.',
      steps: ['Tap Add expense.', 'Enter the amount and what it was for.', 'Choose who paid: a friend, or Common Pool.', 'Under Split between, remove anyone who was not part of it.', 'Tap Save expense.'],
      note: 'If a friend paid from their own pocket, they are always part of the split.',
    },
    hi: {
      title: 'खर्च जोड़ें', what: 'जो खर्च हुआ वह लिखें। ऐप उसे बराबर बाँट देता है।',
      steps: ['Add expense दबाएँ।', 'रकम और किस चीज़ का खर्च था, लिखें।', 'किसने पैसे दिए, चुनें: कोई दोस्त या Common Pool।', 'Split between में से उसे हटाएँ जो इस खर्च में शामिल नहीं था।', 'Save expense दबाएँ।'],
      note: 'अगर किसी दोस्त ने अपनी जेब से पैसे दिए, तो वह हमेशा बँटवारे में शामिल रहता है।',
    },
  },
  {
    id: 'expenses', icon: 'receipt', open: 'expenses',
    en: { title: 'Expenses and insights', what: 'See, search and export your spending.', steps: ['Use search or the filter button to find an expense.', 'Tap an expense to see each person\'s share, or to delete it.', 'Insights shows which category took the most money.', 'Export PDF saves a report.', 'In Manage storage, choose a cutoff and review the count. Personal entries are deleted. Group owners can combine matching bills into permanent monthly summaries. Balances and pool records stay intact. A PDF cannot restore individual bills.'] },
    hi: { title: 'खर्च और Insights', what: 'सारे खर्च देखें, खोजें और PDF बनाएँ।', steps: ['खर्च ढूँढने के लिए सर्च या फ़िल्टर बटन का इस्तेमाल करें।', 'हर व्यक्ति का हिस्सा देखने या खर्च हटाने के लिए उस पर टैप करें।', 'Insights बताता है कि सबसे ज़्यादा पैसा किस चीज़ पर गया।', 'Export PDF से रिपोर्ट सेव करें।', 'Manage storage में तारीख चुनकर रिकॉर्ड की गिनती देखें। निजी खर्च हट जाते हैं। ग्रुप का मालिक मिलते-जुलते खर्चों को मासिक सारांश में बदल सकता है। बकाया और पूल सुरक्षित रहते हैं। PDF से खर्च वापस नहीं ला सकते।'] },
  },
  {
    id: 'pool', icon: 'wallet', open: 'pool', shared: true,
    en: {
      title: 'Common pool', what: 'Everyone puts money together each month, and shared expenses are paid from it.',
      steps: ['Tap Start common pool.', 'Tap Add money to pool, enter the amount from each person and choose who gave it.', 'When you add an expense, keep Common Pool under Who paid. The money is cut from the pool.', 'The Pool screen shows how much each person gave and used.', 'Return the leftover money before closing. Only the group owner can close or reopen a month.'],
      note: 'Example: 4 people give ₹5,000 each. You spend ₹17,000. ₹3,000 is left, so each gets ₹750 back. If the pool runs short, the app shows how much each person has to add. The app keeps the record only; it does not move money.',
    },
    hi: {
      title: 'Common Pool', what: 'हर महीने सब मिलकर पैसे जमा करते हैं और साझा खर्च उसी में से होते हैं।',
      steps: ['Start common pool दबाएँ।', 'Add money to pool दबाएँ, हर व्यक्ति की रकम लिखें और चुनें कि किसने दिए।', 'खर्च जोड़ते समय Who paid में Common Pool रहने दें। पैसा पूल से कट जाएगा।', 'Pool स्क्रीन पर दिखता है कि किसने कितना दिया और कितना इस्तेमाल किया।', 'महीना बंद करने से पहले बचा पैसा लौटाएँ। सिर्फ़ ग्रुप का मालिक महीना बंद या दोबारा खोल सकता है।'],
      note: 'उदाहरण: 4 लोग ₹5,000-₹5,000 देते हैं। खर्च ₹17,000 हुआ। ₹3,000 बचे, तो हर एक को ₹750 वापस मिलेंगे। पूल कम पड़े तो ऐप बताता है कि हर एक को कितना और देना है। ऐप सिर्फ़ हिसाब रखता है, पैसे ट्रांसफ़र नहीं करता।',
    },
  },
  {
    id: 'balances', icon: 'scale', open: 'balances', shared: true,
    en: { title: 'Balances', what: 'Shows who has to pay whom.', steps: ['Who pays whom shows the amount due between each pair after subtracting what they owe each other.', 'Tap a pair to see the bills. The owner records a full or partial payment after receiving it. No funds are transferred.', 'Use Undo in Payment history to reverse a mistake. Each person shows both amounts due and amounts to receive.'], note: 'Only expenses paid from someone\'s own pocket count here. Pool expenses are already paid.' },
    hi: { title: 'Balances', what: 'किसे किसको कितने पैसे देने हैं, यह दिखाता है।', steps: ['Who pays whom में हर जोड़ी का आपसी हिसाब जोड़कर दिखता है कि किसे कितना देना है।', 'हर जोड़ी के खर्च देखने के लिए Details दबाएँ। पैसे मिलने के बाद मालिक Settle up से पूरी या आंशिक रकम दर्ज कर सकता है। ऐप पैसे नहीं भेजता।', 'गलती सुधारने के लिए Payment history में Undo दबाएँ।'], note: 'यहाँ सिर्फ़ वे खर्च गिने जाते हैं जो किसी ने अपनी जेब से दिए। पूल के खर्च पहले ही चुकाए जा चुके होते हैं।' },
  },
  {
    id: 'borrow', icon: 'handshake', open: 'borrow',
    en: { title: 'Borrowed money', what: 'Remember who borrowed money and how much is still to be returned.', steps: ['Tap Add borrowed money.', 'Enter the amount, who borrowed and who gave it.', 'When money comes back, tap Returned. You can enter a part of it.', 'Finished records move to the Returned list.'], note: 'This is separate from shared expenses and the pool.' },
    hi: { title: 'उधार', what: 'किसने किससे उधार लिया और कितना लौटाना बाकी है, यह याद रखें।', steps: ['Add borrowed money दबाएँ।', 'रकम लिखें, फिर चुनें कि किसने लिया और किसने दिया।', 'पैसे वापस मिलने पर Returned दबाएँ। थोड़ी रकम भी लिख सकते हैं।', 'पूरा लौटाया गया उधार Returned सूची में चला जाता है।'], note: 'यह साझा खर्च और पूल से अलग रहता है।' },
  },
  {
    id: 'bubble', icon: 'bubble', open: 'profile',
    en: { title: 'Floating bubble', what: 'Add an expense from any screen without opening the app.', steps: ['Open your profile and turn on the floating bubble.', 'Allow "Display over other apps" when asked.', 'Tap the bubble, enter the expense and save.', 'Offline entries stay on this device. Open the same wallet online and check Expenses. Use Retry sync instead of entering the bill again.', 'Drag it to the bottom of the screen to hide it.'] },
    hi: { title: 'Floating bubble', what: 'ऐप खोले बिना किसी भी स्क्रीन से खर्च जोड़ें।', steps: ['अपनी प्रोफ़ाइल खोलें और floating bubble चालू करें।', 'पूछने पर "Display over other apps" की अनुमति दें।', 'बबल पर टैप करें, खर्च लिखें और सेव करें।', 'ऑफ़लाइन खर्च इसी फ़ोन पर रहते हैं। इंटरनेट आने पर उसी वॉलेट में Expenses खोलें। खर्च दोबारा जोड़ने के बजाय Retry sync दबाएँ।', 'छिपाने के लिए उसे स्क्रीन के नीचे तक खींचें।'] },
  },
  {
    id: 'profile', icon: 'palette', open: 'profile',
    en: { title: 'Profile and colours', what: 'Change your name, app colours and light or dark mode.', steps: ['Tap the person icon at the top right.', 'Under Appearance, pick a colour theme and a mode.', 'Log out is at the end of the page.'] },
    hi: { title: 'प्रोफ़ाइल और रंग', what: 'अपना नाम, ऐप के रंग और लाइट या डार्क मोड बदलें।', steps: ['ऊपर दाईं ओर व्यक्ति वाले आइकन पर टैप करें।', 'Appearance में रंग और मोड चुनें।', 'Log out पेज के अंत में है।'] },
  },
];

export const TOUR: { icon: IconName; en: string; hi: string; enText: string; hiText: string }[] = [
  { icon: 'users', en: 'Split bills with friends', hi: 'दोस्तों के साथ खर्च बाँटें', enText: 'Add your friends once. Then enter an expense and the app splits it equally.', hiText: 'दोस्तों को एक बार जोड़ें। फिर खर्च लिखें, ऐप उसे बराबर बाँट देगा।' },
  { icon: 'user', en: 'Or track only your own', hi: 'या सिर्फ़ अपना खर्च लिखें', enText: 'Tap the My expenses card on Home. Nothing is split and only you can see it.', hiText: 'Home पर My expenses कार्ड दबाएँ। कुछ बँटता नहीं और इसे सिर्फ़ आप देखते हैं।' },
  { icon: 'wallet', en: 'Keep a common pool', hi: 'Common Pool रखें', enText: 'Put money together each month. Expenses are cut from it, and what is left is returned equally.', hiText: 'हर महीने साथ में पैसे जमा करें। खर्च उसी में से कटेगा और बचा पैसा बराबर लौटेगा।' },
  { icon: 'handshake', en: 'Remember borrowed money', hi: 'उधार याद रखें', enText: 'Note who borrowed from whom, and mark it when the money comes back.', hiText: 'किसने किससे उधार लिया, लिखें और पैसे वापस मिलने पर निशान लगाएँ।' },
  { icon: 'help', en: 'Help is always there', hi: 'मदद हमेशा पास है', enText: 'Tap the ? at the top of any screen to see what it does.', hiText: 'किसी भी स्क्रीन पर ऊपर ? दबाएँ और जानें कि वह क्या करती है।' },
];
