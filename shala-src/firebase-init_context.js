//This is for context. Don't modify this. 

import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-storage.js";

const firebaseConfig = {
  apiKey: "AIzaSyDV8vMiT0ObOg2MuIL9zRmeFO5N7L2SNf8",
  authDomain: "the-school-of-lila.firebaseapp.com",
  projectId: "the-school-of-lila",
  storageBucket: "the-school-of-lila.firebasestorage.app",
  messagingSenderId: "650704390791",
  appId: "1:650704390791:web:de7c451c7b2103cb218622"
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

export async function loginWithGoogle() {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    const user = result.user;
    const userRef = doc(db, "users", user.uid);
    const snap = await getDoc(userRef);

    if (!snap.exists()) {
      await setDoc(userRef, {
        username: user.displayName || user.email.split("@")[0],
        email: user.email,
        photoURL: user.photoURL || "",
        tier: "free",
        isAmbassador: false,
        createdAt: serverTimestamp()
      });
    }
    return user;
  } catch (error) {
    console.error("Google Sign-In Error:", error);
    throw error;
  }
}

export async function logoutUser() {
  await signOut(auth);
  window.location.reload();
}

export function onAuthChange(callback) {
  return onAuthStateChanged(auth, callback);
}

