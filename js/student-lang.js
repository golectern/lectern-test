/* Student page in English or Kurdish (Sorani). Only the app's own words change:
   questions, answers, your messages, lessons and feedback always stay exactly as written. */
(function () {
  'use strict';
  const KEY = 'lectern-stu-lang';
  let lang = 'en'; try { if (localStorage.getItem(KEY) === 'ku') lang = 'ku'; } catch (e) { /* storage blocked */ }
  const T = {
    'Sign in with the student ID and code your teacher gave you.': 'بە ناسنامەی قوتابی و ئەو کۆدەی مامۆستا پێی داویت بچۆ ژوورەوە.',
    'You are still in the quiz. Press Submit when you finish.': 'هێشتا لە کویزەکەدایت. کاتێک تەواو بوویت، دوگمەی «ناردنی کویز» دابگرە.',
    'Go back to full screen': 'بگەڕێوە بۆ شاشەی تەواو', 'Tap the button now to continue your quiz. After 10 seconds this is recorded as leaving the exam screen.': 'ئێستا دوگمەکە دابگرە بۆ بەردەوامبوون لە کویزەکەت. دوای ١٠ چرکە وەک دەرچوون لە شاشەی کویز تۆمار دەکرێت.', 'Light mode': 'دۆخی ڕووناک', 'Dark mode': 'دۆخی تاریک', 'Larger text': 'دەقی گەورەتر', 'Blocked': 'ڕێگەپێنەدراوە',
    'Student ID': 'ناسنامەی قوتابی', 'Code': 'کۆد', 'Sign in': 'چوونەژوورەوە', 'Refresh': 'نوێکردنەوە', 'Sign out': 'چوونەدەرەوە',
    'Student ID or code is incorrect.': 'ناسنامە یان کۆدەکە هەڵەیە.', 'Enter your student ID and code.': 'ناسنامەی قوتابی و کۆدەکەت بنووسە.',
    'Live class': 'وانەی ڕاستەوخۆ', 'Type the code on the screen, or scan the QR code with your camera.': 'کۆدی سەر شاشەکە بنووسە، یان بە کامێرا کۆدی QR سکان بکە.', 'Join': 'بەشداربە',
    'Quizzes': 'کویزەکان', 'No quizzes are open for you right now.': 'ئێستا هیچ کویزێک بۆ تۆ نەکراوەتەوە.', 'Start': 'دەستپێکردن', 'Continue': 'بەردەوامبە', 'View result': 'بینینی ئەنجام', 'Submitted · awaiting result': 'نێردراوە · چاوەڕێی ئەنجام',
    'Before you start': 'پێش ئەوەی دەستپێبکەیت', 'Back': 'گەڕانەوە', 'I understand — start': 'تێگەیشتم، دەستپێدەکەم', 'I have studied the lesson — start': 'وانەکەم خوێندەوە، دەستپێدەکەم', 'Study first': 'سەرەتا بیخوێنەوە',
    'Start code (your teacher shows it in class)': 'کۆدی دەستپێکردن (مامۆستا لە پۆلدا پیشانی دەدات)', 'Type the start code your teacher shows in class.': 'ئەو کۆدە بنووسە کە مامۆستا لە پۆلدا پیشانی دەدات.',
    'Stay on this screen until you submit. Do not switch apps, open other tabs, or pull down notifications.': 'لەم شاشەیە بمێنەرەوە هەتا کویزەکە دەنێریت. ئەپی تر یان پەڕەی تر مەکەرەوە و شریتی ئاگادارکردنەوەکان ڕامەکێشە خوارەوە.',
    'Leaving the exam screen is recorded and your teacher can see it.': 'دەرچوون لە شاشەی کویز تۆمار دەکرێت و مامۆستا دەیبینێت.',
    'If you leave the screen even once, your quiz will be submitted automatically.': 'ئەگەر تەنانەت یەک جار لە شاشەکە دەربچیت، کویزەکەت خۆکارانە دەنێردرێت.',
    'Type the start code your teacher shows in class below.': 'کۆدی دەستپێکردن کە مامۆستا پیشانی دەدات لە خوارەوە بنووسە.',
    'The timer starts when you press Start. When it reaches zero, your answers are submitted.': 'کاتەکە لەگەڵ دەستپێکردن دەست پێدەکات. کاتێک دەگاتە سفر، وەڵامەکانت دەنێردرێن.',
    'Your answers save automatically as you go.': 'وەڵامەکانت خۆکارانە پاشەکەوت دەکرێن.',
    'Turn on Do Not Disturb now so notifications do not count as leaving.': 'ئێستا دۆخی «بێزارم مەکە» (Do Not Disturb) چالاک بکە، تا ئاگادارکردنەوەکان وەک دەرچوون هەژمار نەکرێن.',
    'Study the lesson above first. It closes when you press Start and comes back with your result.': 'سەرەتا وانەکەی سەرەوە بخوێنەوە. کاتێک دەستپێدەکەیت دادەخرێت و لەگەڵ ئەنجامەکەت دەگەڕێتەوە.',
    'Questions': 'پرسیارەکان', 'Submit quiz': 'ناردنی کویز', '‹ Previous': '‹ پێشوو', 'Next ›': 'دواتر ›', 'Review & submit': 'پێداچوونەوە و ناردن', 'No limit': 'بێ سنووری کات',
    'Saving…': 'پاشەکەوت دەکرێت…', 'All answers saved': 'هەموو وەڵامەکان پاشەکەوت کران', 'Saved on this phone · will send when the connection is back': 'لەم مۆبایلەدا پاشەکەوتە · کە ئینتەرنێت گەڕایەوە دەنێردرێت',
    'Submitted': 'نێردرا', 'Back to my quizzes': 'گەڕانەوە بۆ کویزەکانم', 'Time is up': 'کات تەواو بوو', 'Quiz closed': 'کویزەکە داخرا',
    'Your answers were submitted. Your teacher will release the results after checking them.': 'وەڵامەکانت نێردران. مامۆستا دوای پشکنین ئەنجامەکان بڵاودەکاتەوە.', 'Your answers were submitted automatically when the timer ended.': 'کاتێک کات تەواو بوو، وەڵامەکانت خۆکارانە نێردران.',
    'Your answers': 'وەڵامەکانت', 'Your answer:': 'وەڵامەکەت:', 'Correct answer:': 'وەڵامی ڕاست:', 'Teacher feedback': 'تێبینی مامۆستا', 'no answer': 'بێ وەڵام', '‹ Back': '‹ گەڕانەوە',
    'Add Lectern to your home screen': 'Lectern بخەرە سەر شاشەی سەرەکی', 'Open it like any other app. There is nothing to download from a store.': 'وەک هەر ئەپێکی تر بیکەرەوە. پێویست بە داگرتن لە ستۆر ناکات.', 'Add to Home Screen': 'زیادکردن بۆ شاشەی سەرەکی', 'I have added it': 'زیادم کرد',
    'Submit your quiz?': 'کویزەکەت دەنێریت؟', 'You cannot change your answers after submitting.': 'دوای ناردن ناتوانیت وەڵامەکانت بگۆڕیت.', 'Keep working': 'بەردەوامبوون', 'Submit': 'ناردن',
    'Submitting your answers…': 'وەڵامەکانت دەنێردرێن…', 'Waiting for the connection to send your answers… Keep this page open.': 'چاوەڕێی ئینتەرنێت دەکات بۆ ناردنی وەڵامەکانت… ئەم پەڕەیە دامەخە.',
    'You left the exam screen': 'لە شاشەی کویز دەرچوویت', 'This has been recorded and your teacher can see it.': 'ئەمە تۆمار کرا و مامۆستا دەیبینێت.', 'Return to exam': 'گەڕانەوە بۆ کویز',
    'This was your last warning. If you leave again, your quiz will be submitted automatically.': 'ئەمە دوایین هۆشداریت بوو. ئەگەر جارێکی تر دەربچیت، کویزەکەت خۆکارانە دەنێردرێت.',
    'The connection is busy or lost. Please try again.': 'پەیوەندییەکە قەرەباڵغە یان پچڕاوە. تکایە دووبارە هەوڵبدەرەوە.',
  };
  Object.assign(T, {
    'Keep me signed in on this phone': 'لەم مۆبایلەدا لە هەژمارەکەمدا بمهێڵەرەوە',
    'Courses': 'کۆرسەکان', 'To do now': 'کارەکانی ئێستا', 'Announcements': 'ڕاگەیاندنەکان', 'Marks': 'نمرەکان', 'Everything else': 'ئەوانی تر', 'More': 'زیاتر', 'You have nothing to do now.': 'ئێستا هیچ کارێکت نییە.', 'Nothing here yet.': 'هێشتا هیچ شتێک لێرە نییە.',
    'New': 'نوێ', 'Loading…': 'بار دەبێت…', 'Open': 'کراوەیە', 'Soon': 'بەم زووانە', 'Result': 'ئەنجام', 'Up to date': 'هەمووی بینراوە', 'Your teacher answered': 'مامۆستاکەت وەڵامی دایەوە',
    'Replies': 'وەڵامەکان', 'Class comments': 'لێدوانەکانی پۆل', 'Only you and your teacher': 'تەنها تۆ و مامۆستاکەت', 'You': 'تۆ', 'Teacher': 'مامۆستا', 'Send': 'ناردن',
    'Teacher only': 'تەنها مامۆستا', 'Whole class': 'هەموو پۆلەکە', 'Your class can see your comment.': 'پۆلەکەت لێدوانەکەت دەبینێت.', 'Only your teacher can see your reply.': 'تەنها مامۆستاکەت وەڵامەکەت دەبینێت.',
    'Write to your teacher': 'بۆ مامۆستاکەت بنووسە', 'Your messages to your teacher': 'پەیامەکانت بۆ مامۆستاکەت', 'Only your teacher can see your messages.': 'تەنها مامۆستاکەت پەیامەکانت دەبینێت.', 'Ask a question or tell your teacher something. Your teacher answers here.': 'پرسیارێک بکە یان شتێک بە مامۆستاکەت بڵێ. مامۆستاکەت لێرە وەڵام دەداتەوە.', 'Your teacher has closed messages from students.': 'مامۆستاکەت پەیامی خوێندکارانی داخستووە.', 'This course is no longer on your list.': 'ئەم کۆرسە چیتر لە لیستەکەتدا نییە.',
    'Your teacher has closed the replies.': 'مامۆستاکەت وەڵامدانەوەی داخستووە.', 'Please wait a few minutes before you write again.': 'تکایە چەند خولەکێک چاوەڕێ بکە پێش ئەوەی دووبارە بنووسیت.',
    'Notifications': 'ئاگادارکردنەوەکان', 'On': 'کارایە', 'Off': 'کوژاوە', 'Turn on': 'کارای بکە', 'Turn off': 'بیکوژێنەرەوە', 'Not now': 'ئێستا نا', 'Turn on notifications?': 'ئاگادارکردنەوەکان کارا بکرێن؟', 'Notifications are on': 'ئاگادارکردنەوەکان کاران', 'You get a notification about new messages, assignments, quizzes and results. Private messages are not shown in it.': 'ئاگادار دەکرێیتەوە لە پەیام و ئەرک و کویز و ئەنجامی نوێ. ناوەڕۆکی پەیامی تایبەت پیشان نادرێت.', 'Notifications are blocked on this phone. Allow them for Lectern in the settings of your phone, then open Lectern again.': 'ئاگادارکردنەوەکان لەم مۆبایلەدا ڕێگریان لێ کراوە. لە ڕێکخستنەکانی مۆبایلەکەت ڕێگە بە Lectern بدە، پاشان دووبارە بیکەرەوە.', 'Notifications could not be turned on. Please try again.': 'ئاگادارکردنەوەکان کارا نەکران. تکایە دووبارە هەوڵبدەرەوە.', 'Live class is open': 'وانەی ڕاستەوخۆ کراوەیە', 'Join now': 'ئێستا بەشداری بکە', 'This can take a minute. Keep Lectern open.': 'لەوانەیە خولەکێک بخایەنێت. Lectern دامەخە.',
    'Dictionary': 'فەرهەنگ', 'Full meaning, examples and pronunciation': 'واتای تەواو، نموونەکان و شێوازی خوێندنەوە', 'Other dictionaries': 'فەرهەنگەکانی تر', 'Look up': 'بگەڕێ', 'Not in the word bank. Look it up in the dictionary.': 'لە بانکە وشەکاندا نییە. لە فەرهەنگدا بیگەڕێ.', 'That word is close, but we want another one. Look at the first letters.': 'ئەو وشەیە نزیکە، بەڵام ئێمە وشەیەکی دیکەمان دەوێت. سەیری پیتەکانی یەکەمی بکە.', 'About the voices': 'دەربارەی دەنگەکان',
    'Daily words': 'وشەی ڕۆژانە', 'Word of the day': 'وشەی ڕۆژ', 'Often used with': 'زۆرجار لەگەڵ ئەمانە بەکاردێت', 'Word family': 'خێزانی وشە', 'Today': 'ئەمڕۆ', 'Practise more': 'ڕاهێنانی زیاتر', 'You have finished your words for today.': 'وشەکانی ئەمڕۆت تەواو کرد.', 'From your teacher': 'لە مامۆستاکەتەوە',
    'Today’s words': 'وشەکانی ئەمڕۆ', 'What to learn': 'چی فێر ببیت', 'When to use it': 'کەی بەکاری بهێنیت', 'They come one at a time, each with its meaning.': 'یەک یەک دێن، هەریەکەیان لەگەڵ واتاکەی.', 'Everyday': 'گشتی', 'Academic': 'ئەکادیمی', 'Idioms': 'ئیدیۆمەکان', 'Beginner': 'سەرەتایی', 'Elementary': 'بنەڕەتی', 'Intermediate': 'ناوەند', 'Upper-intermediate': 'سەرووی ناوەند', 'No word found.': 'هیچ وشەیەک نەدۆزرایەوە.', 'Learn this topic first': 'سەرەتا ئەم بابەتە فێر ببە',
    'Record your voice': 'دەنگت تۆمار بکە', 'Recording': 'تۆمار دەکرێت', 'Stop': 'وەستان', 'Listen to your recording, then add it to your work.': 'گوێ لە تۆمارەکەت بگرە، پاشان زیادی بکە بۆ کارەکەت.', 'Add this recording': 'ئەم تۆمارە زیاد بکە', 'Record again': 'دووبارە تۆماری بکە', 'Delete': 'سڕینەوە', 'Add or delete your voice recording first.': 'سەرەتا تۆماری دەنگەکەت زیاد بکە یان بیسڕەوە.', 'Nothing was recorded. Please try again.': 'هیچ تۆمار نەکرا. تکایە دووبارە هەوڵ بدەرەوە.',
    'This browser cannot record. Record with your phone, then add the file here.': 'ئەم وێبگەڕە ناتوانێت دەنگ تۆمار بکات. بە مۆبایلەکەت تۆماری بکە، پاشان فایلەکە لێرە زیاد بکە.', 'The microphone is blocked. Allow it for Lectern in the settings of your phone, then try again.': 'مایکرۆفۆنەکە ڕێگەی پێنەدراوە. لە ڕێکخستنەکانی مۆبایلەکەت ڕێگە بە Lectern بدە، پاشان دووبارە هەوڵ بدەرەوە.', 'The microphone could not be opened. Close other apps that use it, then try again.': 'مایکرۆفۆنەکە نەکرایەوە. ئەو ئەپانەی تر دابخە کە بەکاری دەهێنن، پاشان دووبارە هەوڵ بدەرەوە.',
    'My plan and reminders': 'پلان و بیرخستنەوەکانم', 'New words a day': 'وشەی نوێ لە ڕۆژێکدا', 'Topic': 'بابەت', 'Reminders for words': 'بیرخستنەوەی وشەکان', 'These are separate from the other Lectern notifications.': 'ئەمانە جیان لە ئاگادارکردنەوەکانی تری Lectern.', 'One word each day, with its meaning.': 'هەر ڕۆژێک یەک وشە، لەگەڵ واتاکەی.', 'Practice reminder': 'بیرخستنەوەی ڕاهێنان', 'Only when you have not practised that day.': 'تەنها کاتێک ئەو ڕۆژە ڕاهێنانت نەکردبێت.', 'It can arrive up to an hour later.': 'لەوانەیە تا یەک کاتژمێر درەنگتر بگات.', 'Word bank': 'بانکی وشە', 'Saved': 'پاشەکەوت کرا',
    'Reminders are blocked on this phone. Allow notifications for Lectern in the settings of your phone, then open Lectern again.': 'بیرخستنەوەکان لەم مۆبایلەدا ڕێگرییان لێکراوە. لە ڕێکخستنەکانی مۆبایلەکەت ڕێگە بە ئاگادارکردنەوەی Lectern بدە، پاشان دووبارە Lectern بکەرەوە.', 'This browser cannot show reminders. On an iPhone, add Lectern to your home screen first.': 'ئەم وێبگەڕە ناتوانێت بیرخستنەوە پیشان بدات. لە ئایفۆن، سەرەتا Lectern بخەرە سەر شاشەی سەرەکی.',
    'Type the missing word': 'وشە ونبووەکە بنووسە', 'Listen and type the word': 'گوێ بگرە و وشەکە بنووسە', 'Put the words in order': 'وشەکان ڕیز بکە', 'What does it mean?': 'واتاکەی چییە؟', 'Which idiom fits?': 'کام ئیدیۆم دەگونجێت؟', 'Finish the idiom': 'ئیدیۆمەکە تەواو بکە', 'Type the idiom': 'ئیدیۆمەکە بنووسە', 'Which word goes with these?': 'کام وشە لەگەڵ ئەمانەدا دەگونجێت؟', 'Almost right. Check the spelling and try once more.': 'نزیکەی ڕاستە. ڕێنووسەکەی بپشکنە و جارێکی تر هەوڵ بدە.', 'Not in the right order yet. Try once more.': 'هێشتا ڕیزبەندییەکە دروست نییە. جارێکی تر هەوڵ بدە.', 'Show the first letters': 'پیتەکانی یەکەم پیشان بدە', 'I cannot listen now': 'ئێستا ناتوانم گوێ بگرم', 'Play slowly': 'بە هێواشی لێی بدە', 'This is the sentence:': 'ڕستەکە ئەمەیە:',
    'Words': 'وشەکان', 'New word': 'وشەی نوێ', 'Listen': 'گوێ بگرە', 'Next': 'دواتر', 'Check': 'پشکنین', 'Type the word': 'وشەکە بنووسە', 'Which word is it?': 'کام وشەیە؟', 'Correct': 'ڕاستە', 'Not yet. This is the word:': 'هێشتا نا. وشەکە ئەمەیە:', 'Well done': 'دەستخۆش', 'These come back soon:': 'ئەمانە بەم زووانە دەگەڕێنەوە:', 'Back to the word lists': 'گەڕانەوە بۆ لیستی وشەکان', 'Done for now. Come back tomorrow.': 'بۆ ئێستا تەواو. سبەی بگەڕێوە.', 'How it is marked': 'چۆن نمرەی لەسەر دادەنرێت', 'This word list is for another class.': 'ئەم لیستە بۆ پۆلێکی ترە.',
    'Exit ticket': 'پرسیاری کۆتایی وانە', 'Thank you. Your answers were sent.': 'سوپاس. وەڵامەکانت نێردران.', 'Saved on this phone. Sending…': 'لەسەر ئەم مۆبایلە پاشەکەوت کرا. دەنێردرێت…', 'Saved on this phone. It will be sent when the connection is back.': 'لەسەر ئەم مۆبایلە پاشەکەوت کرا. کاتێک پەیوەندی گەڕایەوە دەنێردرێت.', 'Try now': 'ئێستا هەوڵبدە', 'The time is over, but you can still send your answers.': 'کاتەکە تەواو بووە، بەڵام هێشتا دەتوانیت وەڵامەکانت بنێریت.', 'This exit ticket is closed.': 'پرسیاری کۆتایی وانە داخراوە.', 'This exit ticket is for another class.': 'ئەم پرسیارانە بۆ پۆلێکی ترن.',
    'Attendance is open': 'تۆمارکردنی ئامادەبوون کراوەیە',
    'Type the code on the class screen': 'کۆدی سەر شاشەی پۆل بنووسە',
    'I am here': 'من لێرەم',
    'You are checked in': 'ئامادەبوونت تۆمار کرا',
    'Messages': 'پەیامەکان',
    'Announcement': 'ڕاگەیاندن',
    'Private message': 'پەیامی تایبەت',
    'New private message': 'پەیامی تایبەتی نوێ',
    'New message': 'پەیامێکی نوێ',
    'Only for you': 'تەنها بۆ تۆ',
    'Tap to read': 'بۆ خوێندنەوە کرتە بکە',
    'Assignments': 'ئەرکەکان',
    'To do': 'ماوە بینێریت',
    'Sent': 'نێردرا',
    'Late': 'دواکەوتوو',
    'Closed': 'داخراوە',
    'Returned': 'گەڕێنراوەتەوە',
    'Attendance': 'ئامادەبوون',
    'Present': 'ئامادە',
    'Absent': 'ئامادە نەبوو',
    'Excused': 'بە مۆڵەت',
    'This message disappears when you close it.': 'ئەم پەیامە نامێنێت کاتێک دایدەخەیت.',
    'This message disappears after one day.': 'ئەم پەیامە دوای یەک ڕۆژ نامێنێت.',
    'Close': 'داخستن',
    'Your result': 'ئەنجامەکەت',
    'Your work': 'کارەکەت',
    'Write your answer here': 'وەڵامەکەت لێرە بنووسە',
    'Or add a link': 'یان بەستەرێک زیاد بکە',
    'Add a file or photo': 'فایلێک یان وێنەیەک زیاد بکە',
    'Send to the teacher': 'بینێرە بۆ مامۆستا',
    'Send again': 'دووبارە بینێرەوە',
    'Your new version replaces the old one.': 'وەشانی نوێت جێگەی وەشانی کۆن دەگرێتەوە.',
    'The time is over. Your work will be marked as late.': 'کاتەکە تەواو بوو. کارەکەت وەک دواکەوتوو تۆمار دەکرێت.',
    'The time for this assignment is over.': 'کاتی ئەم ئەرکە تەواو بوو.',
    'You did not send this assignment.': 'تۆ ئەم ئەرکەت نەنارد.',
    'Uploading…': 'باردەکرێت…',
    'Your work was sent': 'کارەکەت نێردرا',
    'This code is not correct or has changed. Type the code on the screen now.': 'ئەم کۆدە ڕاست نییە یان گۆڕاوە. ئەو کۆدە بنووسە کە ئێستا لەسەر شاشەکەیە.',
    'Check-in is closed.': 'تۆمارکردنی ئامادەبوون داخراوە.',
    'Write something, add a link or add a file first.': 'سەرەتا شتێک بنووسە، یان بەستەرێک یان فایلێک زیاد بکە.',
    'This file is larger than 10 MB.': 'ئەم فایلە لە ١٠ مێگابایت گەورەترە.',
    'You can add up to 5 files.': 'دەتوانیت تا ٥ فایل زیاد بکەیت.',
    'This message is no longer available.': 'ئەم پەیامە چیتر بەردەست نییە.',
  });
  const R = [
    [/^(\d+) questions? · (\d+) min(utes)?$/, (m) => m[1] + ' پرسیار · ' + m[2] + ' خولەک'], [/^(\d+) questions?( · no time limit)?$/, (m) => m[1] + ' پرسیار' + (m[2] ? ' · بێ سنووری کات' : '')],
    [/^Question (\d+) of (\d+)$/, (m) => 'پرسیاری ' + m[1] + ' لە ' + m[2]], [/^([\d.]+) points?$/, (m) => m[1] + ' نمرە'], [/^Warnings: (\d+)\/(\d+)$/, (m) => 'هۆشداری: ' + m[1] + '/' + m[2]], [/^(\d+) words?$/, (m) => m[1] + ' وشە'],
    [/^You will get (\d+) warnings?\. After that, your quiz is submitted automatically\.$/, (m) => m[1] + ' هۆشداریت دەدرێتێ. دوای ئەوە کویزەکەت خۆکارانە دەنێردرێت.'],
  ];
  R.push([/^You answered (\d+) of (\d+) questions?\.(?: (\d+) unanswered\.)?$/, (m) => 'وەڵامی ' + m[1] + ' لە ' + m[2] + ' پرسیارت داوەتەوە.' + (m[3] ? ' ' + m[3] + ' پرسیار بێ وەڵامە.' : '')]);
  R.push([/^(\d+) warnings? left\. After that, your quiz will be submitted automatically\.$/, (m) => m[1] + ' هۆشداریت ماوە. دوای ئەوە کویزەکەت خۆکارانە دەنێردرێت.']);
  R.push([/^(\d+) of (\d+) new words$/, (m) => m[1] + ' لە ' + m[2] + ' وشەی نوێ'], [/^(\d+) to review$/, (m) => m[1] + ' بۆ پێداچوونەوە'], [/^(\d+) days? in a row$/, (m) => m[1] + ' ڕۆژ لەسەر یەک']);
  R.push([/^(\d+) of (\d+) known well$/, (m) => m[1] + ' وشە لە ' + m[2] + ' وشە بە باشی دەزانیت'], [/^Practise (\d+) words?$/, (m) => 'ڕاهێنان لەسەر ' + m[1] + ' وشە'], [/^(\d+) of (\d+) correct the first time$/, (m) => m[1] + ' لە ' + m[2] + ' یەکەم جار ڕاست بوو']);
  R.push([/^Send before (.+)$/, (m) => 'پێش ' + m[1] + ' بینێرە'], [/^Sent (.+)$/, (m) => 'نێردرا: ' + m[1]], [/^Absent ([\d.]+%) of (\d+) classes$/, (m) => 'لە ' + m[2] + ' وانە، ' + m[1] + ' ئامادە نەبوو']);
  const OWN = '.own,#exTitle,#exQ,#exA,#wm,#introTitle,#introNote,#introLesson,#resTitle,#resScore,#myMarks,.quiz-card .title,.quiz-card .course,#who,.item .q,.item .line b,.expl,.tcomment,#stuBar';
  const say = (s) => { const k = s.replace(/\s+/g, ' ').trim(); if (T[k]) return T[k]; for (const [r, f] of R) { const m = r.exec(k); if (m) return f(m); } return null; };
  function put(el) {   // whole short pieces: a button, a label, a rule
    if (lang !== 'ku' || el.closest(OWN) || el.dataset.en !== undefined && el.dataset.ku === el.textContent) return;
    const v = say(el.textContent); if (!v) return;
    el.dataset.en = el.innerHTML; el.textContent = v; el.dataset.ku = v;
  }
  const PICK = 'button,label,summary,small,h1,h2,h3,p,li,b,span,div';
  const leaf = (el) => el.matches(PICK) && (el.tagName === 'LI' || (el.tagName === 'P' && el.closest('#modal') && !el.querySelector('input,button')) || !el.querySelector('input,button,div,p,h1,h2,h3,span,svg,img'));
  function all(root) { if (root.nodeType === 3) root = root.parentElement; if (!root || root.nodeType !== 1) return; if (leaf(root)) put(root); root.querySelectorAll(PICK).forEach((e) => { if (leaf(e)) put(e); }); }
  function apply() {
    document.documentElement.lang = lang === 'ku' ? 'ckb' : 'en'; document.documentElement.dir = lang === 'ku' ? 'rtl' : 'ltr';
    if (lang === 'ku') all(document.body);
    else document.querySelectorAll('[data-en]').forEach((e) => { if (e.textContent === e.dataset.ku) e.innerHTML = e.dataset.en; delete e.dataset.en; delete e.dataset.ku; });
    const b = document.querySelector('[data-stu-lang-btn]'); if (b) b.textContent = lang === 'ku' ? 'English' : 'کوردی';
  }
  let allowed = false; try { allowed = localStorage.getItem('lectern-ku-ok') === '1'; } catch (e) { /* storage blocked */ }
  if (!allowed) lang = 'en';
  function allow(on) {
    allowed = on; try { localStorage.setItem('lectern-ku-ok', on ? '1' : '0'); } catch (e) { /* storage blocked */ }
    const b = document.querySelector('[data-stu-lang-btn]'); if (b) b.hidden = !on;
    if (!on && lang === 'ku') { lang = 'en'; apply(); }
  }
  document.addEventListener('DOMContentLoaded', () => {
    const bar = document.createElement('div'); bar.id = 'stuBar';
    bar.innerHTML = '<button type="button" class="btn ghost sm" data-stu-lang-btn></button>';
    document.body.appendChild(bar);
    bar.firstChild.onclick = () => { lang = lang === 'en' ? 'ku' : 'en'; try { localStorage.setItem(KEY, lang); } catch (e) { /* storage blocked */ } apply(); };
    new MutationObserver((ms) => { if (lang === 'ku') ms.forEach((m) => (m.type === 'childList' ? (all(m.target)) : all(m.target))); }).observe(document.body, { childList: true, characterData: true, subtree: true });
    apply(); allow(allowed);
    // the teacher decides in Settings whether Kurdish is offered
    if (window.LecternApi && (window.LecternApi.online || (window.LecternEngine && window.LecternEngine.ready()))) window.LecternApi.call('studentSettings').then((s) => allow(!!s.kurdish), () => {});
  });
})();
