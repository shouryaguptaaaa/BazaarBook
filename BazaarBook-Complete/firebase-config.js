// 1) Create a Firebase project at https://console.firebase.google.com/
// 2) Add a Web App, copy its config below, and enable Email/Password + Google providers.
// 3) Enable Cloud Firestore. Never commit service-account keys or private secrets here.
window.BAZAARBOOK_FIREBASE_CONFIG = {
  apiKey: "PASTE_YOUR_FIREBASE_API_KEY",
  authDomain: "PASTE_YOUR_PROJECT.firebaseapp.com",
  projectId: "PASTE_YOUR_PROJECT_ID",
  storageBucket: "PASTE_YOUR_PROJECT.appspot.com",
  messagingSenderId: "PASTE_YOUR_MESSAGING_SENDER_ID",
  appId: "PASTE_YOUR_APP_ID"
};
// Deploy the Cloud Function in functions/ and paste its HTTPS URL here.
window.BAZAARBOOK_PHONE_AUTH_URL = "PASTE_YOUR_PHONE_AUTH_FUNCTION_URL";