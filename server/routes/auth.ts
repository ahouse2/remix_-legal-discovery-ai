import express from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { getAuthUrl, getOAuth2Client } from '../services/drive.js';
import db from '../services/db.js';

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || 'your-secret-key';

// --- User Authentication ---

router.post('/register', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  try {
    const existingUser = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (existingUser) {
      return res.status(400).json({ error: 'Email already exists' });
    }

    const id = `user-${Date.now()}`;
    const passwordHash = await bcrypt.hash(password, 10);
    const createdAt = new Date().toISOString();

    db.prepare('INSERT INTO users (id, email, passwordHash, createdAt) VALUES (?, ?, ?, ?)')
      .run(id, email, passwordHash, createdAt);

    const token = jwt.sign({ uid: id, email }, JWT_SECRET, { expiresIn: '7d' });
    res.json({ token, user: { uid: id, email } });
  } catch (error: any) {
    console.error('Registration error:', error);
    res.status(500).json({ error: 'Failed to register user' });
  }
});

router.post('/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  try {
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as any;
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const match = await bcrypt.compare(password, user.passwordHash);
    if (!match) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const token = jwt.sign({ uid: user.id, email: user.email }, JWT_SECRET, { expiresIn: '7d' });
    res.json({ token, user: { uid: user.id, email: user.email } });
  } catch (error: any) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Failed to login' });
  }
});

router.get('/me', (req: any, res) => {
  try {
    const user = db.prepare('SELECT id, email, createdAt FROM users WHERE id = ?').get('local-user') as any;
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json({ user: { uid: user.id, email: user.email } });
  } catch (error: any) {
    console.error('Get user error:', error);
    res.status(500).json({ error: 'Failed to get user' });
  }
});

// Helper to get consistent origin
const getOrigin = (req: express.Request) => {
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  const protocol = req.headers['x-forwarded-proto'] || (host?.toString().includes('localhost') ? 'http' : 'https');
  
  console.log('getOrigin - host:', host, 'protocol:', protocol);

  // If we have an APP_URL env var, and the current host matches it (ignoring protocol), use it
  if (process.env.APP_URL) {
    const appUrl = process.env.APP_URL.replace(/\/$/, '');
    const appHost = appUrl.split('://')[1];
    if (host === appHost) {
      console.log('getOrigin - using APP_URL:', appUrl);
      return appUrl;
    }
  }

  const origin = `${protocol}://${host}`.replace(/\/$/, '');
  console.log('getOrigin - returning:', origin);
  return origin;
};

// --- Google Drive OAuth ---

router.get('/url', (req, res) => {
  try {
    let origin = req.query.origin as string || getOrigin(req);
    origin = origin.replace(/\/$/, ''); // Ensure no trailing slash
    const token = req.query.token as string;
    
    // Create a state token that includes the origin for the callback
    const state = jwt.sign({ 
      token, // original token if provided
      origin 
    }, JWT_SECRET, { expiresIn: '1h' });

    const redirectUri = `${origin}/api/auth/callback`;
    
    console.log('Generating auth URL with redirectUri:', redirectUri);
    const url = getAuthUrl(redirectUri, state);
    res.json({ url });
  } catch (error) {
    console.error('Error generating auth URL:', error);
    res.status(500).json({ error: 'Failed to generate auth URL' });
  }
});

router.post('/exchange', async (req: any, res) => {
  const { code, origin } = req.body;

  if (!code) {
    return res.status(400).json({ error: 'Missing code' });
  }

  try {
    const uid = 'local-user';

    // 2. Exchange code for Google tokens
    let effectiveOrigin = origin || getOrigin(req);
    effectiveOrigin = effectiveOrigin.replace(/\/$/, ''); // Ensure no trailing slash
    const redirectUri = `${effectiveOrigin}/api/auth/callback`;
    
    console.log('Exchanging token with redirectUri:', redirectUri);
    const oauth2Client = getOAuth2Client(redirectUri);
    const { tokens } = await oauth2Client.getToken(code);

    // Save tokens to SQLite
    const stmt = db.prepare(`
      INSERT INTO tokens (uid, access_token, refresh_token, scope, token_type, expiry_date)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(uid) DO UPDATE SET
        access_token = excluded.access_token,
        refresh_token = excluded.refresh_token,
        scope = excluded.scope,
        token_type = excluded.token_type,
        expiry_date = excluded.expiry_date
    `);
    stmt.run(
      uid,
      tokens.access_token,
      tokens.refresh_token,
      tokens.scope,
      tokens.token_type,
      tokens.expiry_date
    );

    res.json({ tokens });
  } catch (error: any) {
    console.error('Error exchanging token:', error);
    res.status(500).json({ error: error.message || 'Failed to exchange token' });
  }
});

router.post('/clear-tokens', async (req: any, res) => {
  try {
    const uid = 'local-user';
    db.prepare('DELETE FROM tokens WHERE uid = ?').run(uid);
    res.json({ success: true });
  } catch (error: any) {
    console.error('Error clearing tokens:', error);
    res.status(500).json({ error: error.message || 'Failed to clear tokens' });
  }
});

router.get('/status', async (req: any, res) => {
  try {
    const uid = 'local-user';
    const tokenDoc = db.prepare('SELECT * FROM tokens WHERE uid = ?').get(uid);
    
    res.json({ 
      isConnected: !!tokenDoc,
      lastUpdated: new Date().toISOString()
    });
  } catch (error: any) {
    console.error('Error checking auth status details:', error);
    res.status(500).json({ error: error.message || 'Failed to check status' });
  }
});

router.get('/callback', async (req, res) => {
  const { code, state } = req.query;
  
  if (!code || typeof code !== 'string') {
    return res.status(400).send('Missing code parameter');
  }

  if (!state || typeof state !== 'string') {
    return res.status(400).send('Missing state parameter (JWT token)');
  }

  try {
    // Verify JWT token from state
    const decoded = jwt.verify(state, JWT_SECRET) as { uid?: string, email?: string, token?: string, origin?: string };
    
    // The state might be the original auth token or our new state object
    let uid: string;
    let origin: string;

    if (decoded.origin) {
      // New state format
      origin = decoded.origin;
      
      // If there was an internal token, we might need to verify it too to get the uid
      if (decoded.token) {
        const innerDecoded = jwt.verify(decoded.token, JWT_SECRET) as { uid: string };
        uid = innerDecoded.uid;
      } else {
        // Fallback or error
        throw new Error('Missing user identification in state');
      }
    } else {
      // Old state format (just the auth token)
      uid = decoded.uid!;
      origin = getOrigin(req);
    }

    // Exchange code for tokens
    const redirectUri = `${origin}/api/auth/callback`;
    
    console.log('Callback exchanging token with redirectUri:', redirectUri);
    const oauth2Client = getOAuth2Client(redirectUri);
    const { tokens } = await oauth2Client.getToken(code);

    // Save tokens to SQLite
    const stmt = db.prepare(`
      INSERT INTO tokens (uid, access_token, refresh_token, scope, token_type, expiry_date)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(uid) DO UPDATE SET
        access_token = excluded.access_token,
        refresh_token = excluded.refresh_token,
        scope = excluded.scope,
        token_type = excluded.token_type,
        expiry_date = excluded.expiry_date
    `);
    stmt.run(
      uid,
      tokens.access_token,
      tokens.refresh_token,
      tokens.scope,
      tokens.token_type,
      tokens.expiry_date
    );

    res.send(`
      <html>
        <head><title>Authentication Successful</title></head>
        <body style="font-family: sans-serif; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; background: #000; color: #fff;">
          <div style="text-align: center; padding: 2rem; border: 1px solid #333; border-radius: 8px; background: #111;">
            <h2 style="color: #4f46e5;">Authentication Successful</h2>
            <p>You can close this window now.</p>
          </div>
          <script>
            setTimeout(() => {
              window.close();
            }, 1000);
          </script>
        </body>
      </html>
    `);
  } catch (error) {
    console.error('Error in callback:', error);
    res.status(500).send('Authentication failed');
  }
});

export default router;
