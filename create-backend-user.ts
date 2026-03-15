import { initializeApp } from 'firebase/app';
import { getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword } from 'firebase/auth';
import fs from 'fs';

const config = JSON.parse(fs.readFileSync('firebase-applet-config.json', 'utf8'));
const app = initializeApp(config);
const auth = getAuth(app);

const email = 'backend-service@app.com';
const password = 'backend-service-password-123'; // In production, use env var

(async () => {
  try {
    console.log('Creating backend service user...');
    await createUserWithEmailAndPassword(auth, email, password);
    console.log('User created successfully');
  } catch (error: any) {
    if (error.code === 'auth/email-already-in-use') {
      console.log('User already exists, signing in...');
      await signInWithEmailAndPassword(auth, email, password);
      console.log('Signed in successfully');
    } else {
      console.error('Failed to create user:', error.message);
    }
  }
})();
