import { google } from 'googleapis';
import db from './db.js';

export const getOAuth2Client = (customRedirectUri?: string) => {
  const defaultRedirectUri = process.env.APP_URL ? `${process.env.APP_URL}/api/auth/callback` : 'http://localhost:3000/api/auth/callback';
  const redirectUri = customRedirectUri || defaultRedirectUri;
  
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  
  if (!clientId || !clientSecret) {
    console.error('Missing GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET environment variables');
  }

  return new google.auth.OAuth2(
    clientId,
    clientSecret,
    redirectUri
  );
};

export const getAuthUrl = (customRedirectUri?: string, state?: string) => {
  const oauth2Client = getOAuth2Client(customRedirectUri);
  const scopes = [
    'https://www.googleapis.com/auth/drive',
    'https://www.googleapis.com/auth/drive.file',
    'https://www.googleapis.com/auth/drive.readonly',
    'https://www.googleapis.com/auth/drive.metadata.readonly'
  ];

  const authUrlOptions: any = {
    access_type: 'offline',
    prompt: 'consent', // Force refresh token
    scope: scopes,
    include_granted_scopes: true
  };

  if (state) {
    authUrlOptions.state = state;
  }

  return oauth2Client.generateAuthUrl(authUrlOptions);
};

export const getDriveClientForUser = async (uid: string, idToken?: string, tokens?: any) => {
  const oauth2Client = getOAuth2Client();
  
  if (tokens) {
    console.log('Using provided tokens for user:', uid, 'Refresh token present:', !!tokens.refresh_token);
    oauth2Client.setCredentials(tokens);
    return google.drive({ version: 'v3', auth: oauth2Client });
  }
  
  // Get tokens from SQLite
  const tokenDoc = db.prepare('SELECT * FROM tokens WHERE uid = ?').get(uid) as any;
  
  if (!tokenDoc) {
    throw new Error('Google Drive not connected. Please sign in again.');
  }

  console.log('Tokens retrieved for user:', uid, 'Refresh token present:', !!tokenDoc.refresh_token);
  oauth2Client.setCredentials(tokenDoc);

  // Set up listener to save refreshed tokens
  oauth2Client.on('tokens', (newTokens) => {
    console.log('Tokens refreshed for user:', uid);
    const stmt = db.prepare(`
      UPDATE tokens SET
        access_token = COALESCE(?, access_token),
        refresh_token = COALESCE(?, refresh_token),
        scope = COALESCE(?, scope),
        token_type = COALESCE(?, token_type),
        expiry_date = COALESCE(?, expiry_date)
      WHERE uid = ?
    `);
    stmt.run(
      newTokens.access_token,
      newTokens.refresh_token,
      newTokens.scope,
      newTokens.token_type,
      newTokens.expiry_date,
      uid
    );
  });

  return google.drive({ version: 'v3', auth: oauth2Client });
};

export const getDriveClient = (accessToken: string) => {
  const oauth2Client = getOAuth2Client();
  oauth2Client.setCredentials({ access_token: accessToken });
  return google.drive({ version: 'v3', auth: oauth2Client });
};
