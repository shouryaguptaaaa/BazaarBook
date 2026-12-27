# BazaarBook — Digital Dukaan

Responsive shop-management web app for Indian small businesses.

## Included
- Responsive landing page and sign-in UI.
- Firebase Email + Password authentication.
- Google sign-in (Firebase popup).
- Mobile number + password sign-up/login through a Firebase Cloud Function (password hashes stored with bcrypt; never stored in the browser).
- Per-user Firestore records for shop settings, customers, products, bills, payments and expenses.
- Manual bill items, customer lookup, discounts, paid amount and outstanding balance.
- Customer khata and payment recording.
- Inventory, income/expense records, summary reports and CSV export.
- A4 invoice layout with BazaarBook branding, shop details and optional signature/stamp.
- Works on phone, tablet and laptop layouts.

## Important: configure Firebase before using authentication/data
A static GitHub Pages site cannot securely provide authentication or a shared database by itself. This project uses Firebase.

1. Create a Firebase project: https://console.firebase.google.com/
2. Add a Web App and paste its config into `firebase-config.js`.
3. In Firebase Authentication → Sign-in method, enable **Email/Password** and **Google**. Add your GitHub Pages URL to Authentication → Settings → Authorized domains.
4. Create a Cloud Firestore database.
5. Install Firebase CLI on a computer: `npm install -g firebase-tools`, then `firebase login` and `firebase use --add`.
6. From the project root run `cd functions && npm install && cd ..`, then `firebase deploy --only functions,firestore:rules`.
7. Copy the deployed `phonePasswordAuth` HTTPS URL into `BAZAARBOOK_PHONE_AUTH_URL` in `firebase-config.js`.
8. Deploy the root files to GitHub Pages.

Phone + password is implemented by a server-side Cloud Function that hashes passwords with bcrypt and issues Firebase custom tokens. Keep the `phoneCredentials` collection private; the supplied Firestore rules deny client access.

## GitHub Pages
Repository → Settings → Pages → Deploy from a branch → `main` → `/ (root)`. Keep Custom domain empty unless you own a separate domain. Commit `index.html`, `styles.css`, `app.js`, `firebase-config.js`, `assets/`, `functions/`, `firebase.json`, and `firestore.rules` to the repository root.

## PDF / WhatsApp
The invoice can be printed from the browser and saved as PDF. On supported devices, the share action opens the native share sheet; if PDF file sharing is unavailable, share the invoice summary and attach the saved PDF from your device. WhatsApp Web/mobile does not allow a website to silently attach a file without the user's action.

## Production checklist
- Set Firebase billing/usage alerts and review security rules.
- Add App Check, rate limiting and monitoring to the phone-auth endpoint before public launch.
- Set up a secure password reset flow for phone accounts before real customer use.
- Add GST/tax calculations only after confirming the shop's tax requirements.
- Back up Firestore data and test account recovery.
- Do not use this app as audited accounting or tax-filing software without professional review.

## Local preview
Serve this folder with a local static server (for example VS Code Live Server). Opening `index.html` directly as a file may block Firebase features.
