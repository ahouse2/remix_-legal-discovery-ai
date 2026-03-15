import admin from 'firebase-admin';
import { getFirestore } from 'firebase-admin/firestore';
import fs from 'fs';

const config = JSON.parse(fs.readFileSync('firebase-applet-config.json', 'utf8'));
console.log('Config:', config);

admin.initializeApp({
  projectId: config.projectId,
  credential: admin.credential.applicationDefault()
});

(async () => {
  try {
    console.log('Testing Admin SDK with (default) database...');
    const dbDefault = getFirestore();
    await dbDefault.collection('test_connection').limit(1).get();
    console.log('Success with (default)');
  } catch (error: any) {
    console.error('Failed with (default):', error.message);
  }

  try {
    console.log(`Testing Admin SDK with named database: ${config.firestoreDatabaseId}...`);
    const dbNamed = getFirestore(admin.app(), config.firestoreDatabaseId);
    await dbNamed.collection('test_connection').limit(1).get();
    console.log('Success with named DB');
  } catch (error: any) {
    console.error('Failed with named DB:', error.message);
  }
})();
