import type { Request, Response } from 'express';
import { getRedirectUri } from './login.ts';

export async function handleSpotifyCallback(req: any, res: any) {
  const code = (req.query?.code as string) || '';
  const error = (req.query?.error as string) || '';

  if (error || !code) {
    return res.status(400).send(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Spotify Auth Error</title>
          <style>
            body { font-family: sans-serif; background: #131313; color: #fff; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; }
            .card { background: #201f1f; padding: 2rem; border-radius: 12px; text-align: center; max-width: 400px; }
            h2 { color: #ff5555; }
          </style>
        </head>
        <body>
          <div class="card">
            <h2>Authentication Failed</h2>
            <p>${error || 'No authorization code provided.'}</p>
            <script>
              if (window.opener) {
                window.opener.postMessage({ type: 'SPOTIFY_AUTH_ERROR', error: '${error || 'No code'}' }, '*');
                setTimeout(() => window.close(), 2000);
              }
            </script>
          </div>
        </body>
      </html>
    `);
  }

  const clientId = process.env.SPOTIFY_CLIENT_ID;
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;
  const redirectUri = getRedirectUri(req);

  try {
    const credentials = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
    const tokenResponse = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: {
        'Authorization': `Basic ${credentials}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUri,
      }),
    });

    const tokenData = await tokenResponse.json();

    if (!tokenResponse.ok) {
      throw new Error(tokenData.error_description || tokenData.error || 'Failed to exchange authorization code');
    }

    // Fetch user profile using the token
    const userProfileRes = await fetch('https://api.spotify.com/v1/me', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const userProfile = userProfileRes.ok ? await userProfileRes.json() : null;

    return res.send(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Spotify Authentication Successful</title>
          <style>
            body { font-family: sans-serif; background: #131313; color: #fff; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; }
            .card { background: #201f1f; padding: 2rem; border-radius: 12px; text-align: center; border: 1px solid #53e076; }
            .icon { font-size: 48px; color: #53e076; margin-bottom: 1rem; }
          </style>
        </head>
        <body>
          <div class="card">
            <div class="icon">✓</div>
            <h2>Connected to Spotify!</h2>
            <p>You have successfully logged in. Returning to Echo...</p>
            <script>
              const authData = ${JSON.stringify({
                accessToken: tokenData.access_token,
                refreshToken: tokenData.refresh_token,
                expiresIn: tokenData.expires_in,
                user: userProfile,
              })};
              try {
                if (authData.accessToken) localStorage.setItem('spotify_token', authData.accessToken);
                if (authData.refreshToken) localStorage.setItem('spotify_refresh_token', authData.refreshToken);
                if (authData.user) localStorage.setItem('spotify_user', JSON.stringify(authData.user));
              } catch (e) {}

              if (window.opener && !window.opener.closed) {
                try {
                  window.opener.postMessage({ type: 'SPOTIFY_AUTH_SUCCESS', data: authData }, '*');
                } catch (e) {}
                setTimeout(() => window.close(), 300);
              } else {
                window.location.href = '/';
              }
            </script>
          </div>
        </body>
      </html>
    `);
  } catch (err: any) {
    console.error('Callback error:', err);
    return res.status(500).send(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Spotify Token Exchange Error</title>
          <style>
            body { font-family: sans-serif; background: #131313; color: #fff; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; }
            .card { background: #201f1f; padding: 2rem; border-radius: 12px; text-align: center; max-width: 400px; }
            h2 { color: #ff5555; }
          </style>
        </head>
        <body>
          <div class="card">
            <h2>Authentication Exception</h2>
            <p>${err.message || 'Error completing Spotify authorization'}</p>
          </div>
        </body>
      </html>
    `);
  }
}

export default function handler(req: Request, res: Response) {
  return handleSpotifyCallback(req, res);
}
