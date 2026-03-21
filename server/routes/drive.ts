import express from 'express';
import { getOAuth2Client } from '../services/drive.js';
import db from '../services/db.js';

const router = express.Router();
const SCOPES = ['https://www.googleapis.com/auth/drive.readonly'];

// Generate Google Drive auth URL
router.get('/auth/url', (req, res) => {
  const oauth2Client = getOAuth2Client();
  const authUrl = oauth2Client.generateAuthUrl({
    access_type: 'offline',
    scope: SCOPES,
  });
  res.json({ url: authUrl });
});

// Handle Google Drive OAuth callback
router.get('/auth/callback', async (req, res) => {
  const { code } = req.query;
  const oauth2Client = getOAuth2Client();
  try {
    const { tokens } = await oauth2Client.getToken(code as string);
    oauth2Client.setCredentials(tokens);

    // Save tokens to DB for the local user
    const stmt = db.prepare(`
      INSERT OR REPLACE INTO tokens (uid, access_token, refresh_token, scope, token_type, expiry_date)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    stmt.run(
      'local-user', 
      tokens.access_token, 
      tokens.refresh_token, 
      tokens.scope, 
      tokens.token_type, 
      tokens.expiry_date
    );
    
    res.redirect('/connect?status=success');
  } catch (error) {
    console.error('Error during Google OAuth callback:', error);
    res.redirect('/connect?error=true');
  }
});

// Check if a user is connected to Google Drive
router.get('/auth/status', (req, res) => {
    try {
        const stmt = db.prepare('SELECT access_token FROM tokens WHERE uid = ?');
        const tokenInfo = stmt.get('local-user');
        res.json({ isConnected: !!tokenInfo?.access_token });
    } catch (error) {
        console.error('Error checking Drive connection status:', error);
        res.status(500).json({ error: 'Failed to check status' });
    }
});

export default router;
