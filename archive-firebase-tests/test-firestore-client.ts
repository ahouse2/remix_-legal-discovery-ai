import { db, collection, getDocs, limit, query } from './server/services/firebaseClient.js';

(async () => {
  try {
    console.log('Testing Firestore Client SDK connection...');
    const q = query(collection(db, 'test_connection'), limit(1));
    const querySnapshot = await getDocs(q);
    console.log('Connection successful. Documents found:', querySnapshot.size);
  } catch (error) {
    console.error('Connection failed:', error);
  }
})();
