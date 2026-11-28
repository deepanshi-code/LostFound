# Demo script (about 7 minutes)

Live app: https://lostfound-mobile.vercel.app

## Before the demo (do this 30–60 minutes earlier)

- [ ] **Wake the server:** open the live link 10 minutes before you present. The free server sleeps and the first load can take about a minute.
- [ ] **Two logins ready, side by side:**
  - **A = you** (your college account, which is also the moderator). Use your laptop's normal browser window.
  - **B = demo student** `rohan@campus.test` / `demo1234`. Use a private/incognito window or your phone. Demo accounts never receive email, so all emails go to A.
- [ ] **A posts a lost item in advance:** *Lost*: "Black HP laptop charger", category **Charger & Cables**, place "Library", description "65W charger, black cable". This sets up the live match.
- [ ] **A's email inbox** open on your phone (college mail), to show the notification arriving. Check spam the first time.
- [ ] **A photo of a charger** saved on the device B will use (any charger photo).
- [ ] **Backup:** a screen recording of the full flow (Windows: Win + Alt + R, or the Xbox Game Bar). If the internet fails, play the recording.
- [ ] **GitHub open** at the Actions tab (green tests) for the "how do you know it works?" question.
- [ ] **APK installed** on your phone, if the build is ready.

## The demo

**1. The problem (30 s)**
"When something is lost on campus, people post in WhatsApp groups. Messages get buried, nobody can search them, and phone numbers end up shared with hundreds of strangers. There's no way to check the person claiming an item is really its owner."

**2. Only verified students (30 s)**
On the sign-up screen, type a Gmail address: it's rejected ("Only college emails can sign up"). Explain that sign-up needs a 6-digit code emailed to the college address. Don't finish a new sign-up.

**3. Browse (45 s)**
As A, show **Home**: search ("charger"), the Lost/Found toggle, and the category chip. Then **Explore**, where categories with open items are listed first.

**4. Report a found item, and the automatic match (1.5 min)**
- As **B**, tap **+** and choose **I found something**. Title "HP charger, black", category **Charger & Cables**, place **Library**, add the photo, then **Post**.
- On **A's phone**, the email "A found item may be your Black HP laptop charger" arrives.
- Say: "Matching compares category, shared keywords, place and date, and only emails when the score is high enough."

**5. Proving ownership, privacy first (1.5 min)**
- As **A**, open B's post. Point out the line saying contact details are shared only after approval.
- Tap **This is mine** and write a detail that isn't in the post: "There's a scratch near the plug and my initials on a sticker." Send it.
- As **B**, the **Activity** tab shows a red badge. Open the post, read the response, and tap **Approve**.
- Now both sides see each other's email and phone, and A gets an "Approved" email.
- Say: "Until the finder approves, nobody's phone number is visible."

**6. Safety and moderation (1 min)**
- As **B**, open any post, tap **Report post** and choose a reason. Explain that 3 reports from different people hide a post automatically.
- As **A** (moderator), open **Profile → Moderation**. Show the **campus numbers** (students, posts, return rate, time to return, top places) and the review queue with **Hide / Delete / Suspend**.
- Mention: daily posting limits, photos shrunk with location data removed, and a suspension logging the person out immediately.

**7. Close (30 s)**
- Show the APK on your phone, or the website on a phone-sized screen.
- "39 automated tests run on every change (show GitHub Actions). Next steps: a security-desk role, push notifications and smarter matching."

**After the demo:** mark the test charger posts as returned, or delete them.

## Likely questions, with honest answers

| Question | Answer |
|---|---|
| How is this better than a WhatsApp group? | Searchable, organised by category and place, automatic matching, ownership check, and no phone numbers exposed until approval. |
| How does matching work? Is it AI? | No machine learning. It's a transparent score: shared keywords (Jaccard similarity, 70% weight) plus bonuses for the same place (+0.15) and close dates (up to +0.15). It's explainable and needs no training data. Smarter matching (synonyms, text embeddings) is future work, to be measured against this baseline. |
| What stops fake claims? | The claimant must describe a detail that isn't in the post, and the poster decides. Contact details appear only after approval. |
| What stops spam or abuse? | College-only sign-up with email verification, daily limits, reporting with auto-hide after 3 reports, and moderators who can delete posts and suspend accounts. |
| Is user data safe? | Passwords are hashed (bcrypt), codes are hashed and expire in 10 minutes, contact details stay private until approval, photo location data is removed, and only the app's own website can call the API. |
| Did real users try it? | [TO FILL: number of testers and what they said, from your pilot form.] Be honest that it's a small pilot. |
| Why is the first load slow? | It's hosted on free plans that sleep when idle. A paid plan or a college server removes that. |
| What would you do next? | A security-desk role, push notifications, better matching, posts that expire automatically, and support for more colleges. |
| How do you know it works? | 39 automated tests (accounts, privacy, matching, moderation, photos, security fixes) run on every push via GitHub Actions, plus manual testing on phone and desktop sizes. |
