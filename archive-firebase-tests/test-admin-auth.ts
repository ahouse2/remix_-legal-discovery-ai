import admin from 'firebase-admin';
import fs from 'fs';

const config = JSON.parse(fs.readFileSync('firebase-applet-config.json', 'utf8'));

admin.initializeApp({
  projectId: config.projectId,
  credential: admin.credential.applicationDefault()
});

(async () => {
  try {
    console.log('Testing Admin Auth...');
    const user = await admin.auth().createUser({
      uid: 'test-backend-user',
      email: 'test-backend@example.com'
    });
    console.log('Created user:', user.uid);
    await admin.auth().deleteUser(user.uid);
    console.log('Deleted user:', user.uid);
    console.log('Admin Auth success');
  } catch (error: any) {
    console.error('Admin Auth failed:', error.message);
  }
})();
