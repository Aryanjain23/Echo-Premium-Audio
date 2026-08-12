import type { Request, Response } from 'express';

export function getRedirectUri(req: any): string {
  if (process.env.SPOTIFY_REDIRECT_URI) {
    return process.env.SPOTIFY_REDIRECT_URI;
  }
  if (process.env.APP_URL) {
    const baseUrl = process.env.APP_URL.endsWith('/')
      ? process.env.APP_URL.slice(0, -1)
      : process.env.APP_URL;
    return `${baseUrl}/api/auth/spotify/callback`;
  }
  const protocol = req.headers?.['x-forwarded-proto'] || req.protocol || 'https';
  const host = req.headers?.['x-forwarded-host'] || req.headers?.host || (req.get ? req.get('host') : 'localhost:3000');
  return `${protocol}://${host}/api/auth/spotify/callback`;
}

export function handleSpotifyLogin(req: any, res: any) {
  const clientId = process.env.SPOTIFY_CLIENT_ID;
  if (!clientId) {
    const errorMsg = 'SPOTIFY_CLIENT_ID environment variable is missing.';
    if (req.headers?.accept?.includes('application/json')) {
      return res.status(400).json({ error: errorMsg });
    }
    return res.status(400).send(`
      <!DOCTYPE html>
      <html>
        <head><title>Spotify Auth Error</title></head>
        <body style="font-family:sans-serif;background:#131313;color:#fff;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;">
          <div style="background:#201f1f;padding:2rem;border-radius:12px;text-align:center;max-width:400px;">
            <h2 style="color:#ff5555;">Configuration Error</h2>
            <p>${errorMsg}</p>
          </div>
        </body>
      </html>
    `);
  }

  const redirectUri = getRedirectUri(req);
  const scopes = [
    'user-read-private',
    'user-read-email',
    'playlist-read-private',
    'playlist-read-collaborative',
    'playlist-modify-public',
    'playlist-modify-private',
    'user-library-read',
    'user-top-read',
    'user-read-playback-state',
    'user-read-recently-played',
  ].join(' ');

  const params = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    scope: scopes,
    redirect_uri: redirectUri,
    show_dialog: 'true',
  });

  const authUrl = `https://accounts.spotify.com/authorize?${params.toString()}`;

  const acceptsJson = req.headers?.accept && req.headers.accept.includes('application/json');
  if (acceptsJson) {
    return res.json({ url: authUrl, redirectUri });
  } else {
    return res.redirect(authUrl);
  }
}

export default function handler(req: Request, res: Response) {
  return handleSpotifyLogin(req, res);
}
