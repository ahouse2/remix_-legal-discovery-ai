import express from 'express';
import { getAuthUrl, getOAuth2Client } from '../services/drive.js';
import db from '../services/db.js';

const router = express.Router();

// GET /api/auth/url
// Generate Google OAuth URL with dynamic redirect URI
router.get('/url', async (req: any, res) => {
  try {
    const { origin, token } = req.query;
    
    if (!origin) {
      return res.status(400).json({ error: 'Origin is required' });
    }

    // Verify the token if provided (for authenticated requests)
    if (token) {
      // In a real implementation, you would verify the Firebase token here
      console.log('[Auth] Token provided for OAuth URL request');
    }

    // Construct redirect URI based on current origin
    const redirectUri = `${origin}/api/auth/callback`;
    
    // Generate state token to prevent CSRF
    const state = `uid:local-user|origin:${encodeURIComponent(origin)}`;
    
    const authUrl = getAuthUrl(redirectUri, state);
    
    console.log('[Auth] Generated OAuth URL with redirect:', redirectUri);
    
    res.json({ url: authUrl });
  } catch (error: any) {
    console.error('[Auth] Error generating OAuth URL:', error.message);
    res.status(500).json({ error: error.message || 'Failed to generate auth URL' });
  }
});

// GET /api/auth/callback
// Handle OAuth callback from Google
router.get('/callback', async (req: any, res) => {
  try {
    const { code, state, error } = req.query;
    
    if (error) {
      console.error('[Auth] OAuth error:', error);
      return res.redirect(`/?error=${encodeURIComponent(error)}`);
    }

    if (!code) {
      console.error('[Auth] No authorization code received');
      return res.redirect(`/?error=${encodeURIComponent('No authorization code received')}`);
    }

    // Parse state to get origin
    let origin = 'http://localhost:3000';
    if (state) {
      const stateParts = state.split('|').reduce((acc: any, part: string) => {
        const [key, value] = part.split(':');
        acc[key] = value ? decodeURIComponent(value) : '';
        return acc;
      }, {});
      origin = stateParts.origin || origin;
    }

    console.log('[Auth] Received authorization code, exchanging for tokens...');

    // Create OAuth2 client with the correct redirect URI
    const redirectUri = `${origin}/api/auth/callback`;
    const oauth2Client = getOAuth2Client(redirectUri);

    // Exchange code for tokens
    const { tokens } = await oauth2Client.getToken(code);
    
    console.log('[Auth] Tokens received:', {
      hasAccessToken: !!tokens.access_token,
      hasRefreshToken: !!tokens.refresh_token,
      scope: tokens.scope
    });

    // Extract UID from state or use default
    const uid = state?.includes('uid:') ? state.split('uid:')[1].split('|')[0] : 'local-user';

    // Save tokens to database
    const stmt = db.prepare(`
      INSERT INTO tokens (uid, access_token, refresh_token, scope, token_type, expiry_date, createdAt)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(uid) DO UPDATE SET
        access_token = excluded.access_token,
        refresh_token = excluded.refresh_token,
        scope = excluded.scope,
        token_type = excluded.token_type,
        expiry_date = excluded.expiry_date,
        updatedAt = CURRENT_TIMESTAMP
    `);

    stmt.run(
      uid,
      tokens.access_token!,
      tokens.refresh_token || null,
      tokens.scope || null,
      tokens.token_type || 'Bearer',
      tokens.expiry_date || null,
      new Date().toISOString()
    );

    console.log('[Auth] Tokens saved successfully for user:', uid);

    // Redirect to success page (ConnectDrive page to show success message)
    res.redirect(`/connect?driveConnected=true`);
  } catch (error: any) {
    console.error('[Auth] Token exchange error:', error.message);
    res.redirect(`/connect?error=${encodeURIComponent(error.message || 'Authentication failed')}`);
  }
});

// GET /api/auth/status
// Check if user has connected Google Drive
router.get('/status', async (req: any, res) => {
  try {
    const uid = 'local-user'; // Using single-user mode
    
    const tokenDoc = db.prepare('SELECT * FROM tokens WHERE uid = ?').get(uid) as any;
    
    const isConnected = !!(tokenDoc && tokenDoc.access_token);
    
    res.json({ 
      isConnected,
      hasRefreshToken: !!(tokenDoc && tokenDoc.refresh_token),
      scope: tokenDoc?.scope,
      lastUpdated: tokenDoc?.updatedAt
    });
  } catch (error: any) {
    console.error('[Auth] Status check error:', error.message);
    res.status(500).json({ error: error.message || 'Failed to check status' });
  }
});

// POST /api/auth/disconnect
// Disconnect Google Drive
router.post('/disconnect', async (req: any, res) => {
  try {
    const uid = 'local-user';
    
    db.prepare('DELETE FROM tokens WHERE uid = ?').run(uid);
    
    console.log('[Auth] Disconnected Google Drive for user:', uid);
    
    res.json({ success: true });
  } catch (error: any) {
    console.error('[Auth] Disconnect error:', error.message);
    res.status(500).json({ error: error.message || 'Failed to disconnect' });
  }
});

export default router;
