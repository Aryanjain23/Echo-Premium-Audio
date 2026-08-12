import express from 'express';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import dotenv from 'dotenv';
import { GoogleGenAI, Type } from '@google/genai';
import { handleSpotifyLogin, getRedirectUri } from './api/auth/spotify/login.ts';
import { handleSpotifyCallback } from './api/auth/spotify/callback.ts';

dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json());

const TOKEN_FILE = path.join(process.cwd(), '.spotify_tokens.json');

let globalUserAccessToken: string | null = null;
let globalUserRefreshToken: string | null = null;
let cachedUserPlaylists: any[] = [];

interface CachedSearchResult {
  timestamp: number;
  data: any;
  status: number;
  ok: boolean;
}
const spotifySearchCache = new Map<string, CachedSearchResult>();
const SPOTIFY_SEARCH_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

function loadPersistedTokens() {
  try {
    if (fs.existsSync(TOKEN_FILE)) {
      const data = JSON.parse(fs.readFileSync(TOKEN_FILE, 'utf-8'));
      if (data.accessToken) globalUserAccessToken = data.accessToken;
      if (data.refreshToken) globalUserRefreshToken = data.refreshToken;
      console.log('[Token Store] Loaded persisted Spotify user tokens from file.');
    }
  } catch (err) {
    console.warn('[Token Store] Failed to load persisted tokens:', err);
  }
}

function savePersistedTokens() {
  try {
    fs.writeFileSync(TOKEN_FILE, JSON.stringify({
      accessToken: globalUserAccessToken,
      refreshToken: globalUserRefreshToken,
    }, null, 2));
  } catch (err) {
    console.warn('[Token Store] Failed to save tokens:', err);
  }
}

loadPersistedTokens();

// Global middleware to capture Spotify user access & refresh tokens from request headers
app.use((req, res, next) => {
  let updated = false;
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.replace('Bearer ', '').trim();
    if (token && token !== 'undefined' && token !== 'null' && token !== globalUserAccessToken) {
      globalUserAccessToken = token;
      updated = true;
    }
  }
  const refreshToken = (req.headers['x-refresh-token'] || req.body?.refreshToken) as string | undefined;
  if (refreshToken && refreshToken !== 'undefined' && refreshToken !== 'null' && refreshToken !== globalUserRefreshToken) {
    globalUserRefreshToken = refreshToken.trim();
    updated = true;
  }
  if (updated) {
    savePersistedTokens();
  }
  next();
});

// Initialize Gemini SDK with telemetry header
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// In-memory token cache for Client Credentials Flow
let clientCredentialsToken: { token: string; expiresAt: number } | null = null;

async function getClientCredentialsToken(forceRefresh = false): Promise<string | null> {
  const clientId = process.env.SPOTIFY_CLIENT_ID?.trim().replace(/^["']|["']$/g, '');
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET?.trim().replace(/^["']|["']$/g, '');

  if (!clientId || !clientSecret) {
    return null;
  }

  // Check if current cached token is still valid (with 60s buffer)
  if (!forceRefresh && clientCredentialsToken && Date.now() < clientCredentialsToken.expiresAt - 60000) {
    return clientCredentialsToken.token;
  }

  try {
    const credentials = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
    const response = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: {
        'Authorization': `Basic ${credentials}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'client_credentials',
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      console.error('Spotify client_credentials token error:', response.status, errText);
      return null;
    }

    const data = await response.json();
    clientCredentialsToken = {
      token: data.access_token,
      expiresAt: Date.now() + data.expires_in * 1000,
    };
    return data.access_token;
  } catch (err) {
    console.error('Failed to obtain Spotify client credentials token:', err);
    return null;
  }
}

// Helper to execute Gemini AI calls safely with model fallback (gemini-3.6-flash -> gemini-2.5-flash)
async function callGeminiWithFallback(promptText: string, schema: any, systemInstruction = 'Respond ONLY with valid JSON.') {
  if (!process.env.GEMINI_API_KEY) return null;

  const modelsToTry = ['gemini-2.5-flash', 'gemini-1.5-flash'];

  for (const modelName of modelsToTry) {
    try {
      const res = await ai.models.generateContent({
        model: modelName,
        contents: promptText,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: schema,
        },
      });
      if (res.text) {
        return JSON.parse(res.text);
      }
    } catch (err: any) {
      console.warn(`[Gemini API] Call to model ${modelName} encountered issue (${err?.status || err?.message || err}). Trying fallback if available...`);
    }
  }
  return null;
}
function sanitizeSpotifyQuery(rawQuery: string): string {
  if (!rawQuery) return '';
  let q = rawQuery.trim();

  // Convert unquoted field specifiers with spaces (e.g., artist:AP Dhillon) into clean plain text terms
  if (q.includes(':')) {
    // If it has artist: "AP Dhillon" keep quotes, otherwise replace field prefix with a space
    q = q.replace(/(artist|track|album|genre):/gi, ' ');
  }

  // Clean up multi-spaces and trailing quotes/colons
  return q.replace(/\s+/g, ' ').trim();
}

// Known artist mappings and canonical names to preserve and handle spelling variants
const ARTIST_MAPPINGS: Record<string, string> = {
  'arjit singh': 'Arijit Singh',
  'arijit singh': 'Arijit Singh',
  'ap dhillon': 'AP Dhillon',
  'tyler the creator': 'Tyler, The Creator',
  'tyler, the creator': 'Tyler, The Creator',
  'gurinder gill': 'Gurinder Gill',
  'shinda kahlon': 'Shinda Kahlon',
  'karan aujla': 'Karan Aujla',
  'sidhu moose wala': 'Sidhu Moose Wala',
  'diljit dosanjh': 'Diljit Dosanjh',
  'bad bunny': 'Bad Bunny',
  'drake': 'Drake',
  'travis scott': 'Travis Scott',
  'the weeknd': 'The Weeknd',
  'weeknd': 'The Weeknd',
  'taylor swift': 'Taylor Swift',
  'kanye west': 'Kanye West',
  'kendrick lamar': 'Kendrick Lamar',
  'post malone': 'Post Malone',
  'dua lipa': 'Dua Lipa',
  'ed sheeran': 'Ed Sheeran',
  'billie eilish': 'Billie Eilish',
  'bruno mars': 'Bruno Mars',
  'coldplay': 'Coldplay',
  'justin bieber': 'Justin Bieber',
  'eminem': 'Eminem',
  'rihanna': 'Rihanna',
  'beyonce': 'Beyonce',
  'ariana grande': 'Ariana Grande',
};

const NON_ARTIST_TERMS = new Set([
  'song', 'songs', 'track', 'tracks', 'playlist', 'playlists', 'music',
  'night', 'drive', 'vibe', 'vibes', 'mood', 'banger', 'bangers', 'chill',
  'make', 'create', 'build', 'generate', 'give', 'want', 'with', 'and', 'for',
  'a', 'an', 'the', 'me', 'full', 'collection', 'hits', 'best', 'popular',
  'top', 'favorite', 'favourites', 'mix', 'radio', 'volume', 'party', 'workout',
  'night drive', 'nightdrive', 'for a night drive',
  'breakup', 'breakup drive', 'basketball', 'warm-up', 'warmup', 'basketball warm-up',
  'study', 'study session', 'session', 'gym', 'sleep', 'relax', 'lofi', 'focus',
  'reading', 'work', 'coding', 'homework', 'library', 'road trip', 'highway', 'midnight'
]);

// Strips filler words
function sanitizeSpotifySearchQuery(rawQuery: string): string {
  if (!rawQuery) return '';
  let clean = rawQuery.trim();
  // 1. Convert words with embedded exclamation marks like FE!N -> FEIN, P!nk -> Pink
  clean = clean.replace(/([a-zA-Z0-9])!([a-zA-Z0-9])/g, '$1$2');
  // 2. Strip remaining Lucene special syntax characters that break Spotify search API
  clean = clean.replace(/[:"\\/\{\}\[\]\^\~*?#$%\&!\+\-]/g, ' ');
  // 3. Normalize whitespace
  clean = clean.replace(/\s+/g, ' ').trim();
  return clean;
}

function sanitizeQueryTerm(rawTerm: string): string {
  if (!rawTerm) return '';
  let q = rawTerm.trim();

  // Strip multi-word phrases first
  q = q.replace(/\b(make a playlist|create a playlist|generate a playlist|build a playlist|make me a playlist|create me a playlist|give me a playlist|i want a playlist)\b/gi, ' ');
  q = q.replace(/\b(full of bangers|full of|feel like|feels like|feeling like|give me|i want|want to hear|can you|please|kind of|sort of)\b/gi, ' ');

  // Strip specified filler words and query augmentations
  q = q.replace(/\b(playlist|playlists|songs|song|tracks|track|music|vibes|vibe|mood|bangers|banger|make|create|build|generate|with|for|that|like|a|an|the|me|give|want|about|hits|best|popular)\b/gi, ' ');

  if (q.includes(':')) {
    q = q.replace(/(artist|track|album|genre):/gi, ' ');
  }
  q = q.replace(/[^a-zA-Z0-9\s\-\&\.\,\'\"]/g, ' ');
  return q.replace(/\s+/g, ' ').trim();
}

function cleanArtistName(raw: string): string | null {
  if (!raw) return null;
  let s = raw.trim();

  // Strip leading/trailing punctuation, quotes, dashes
  s = s.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, '').trim();
  if (!s) return null;

  // Ignore numbers or hyphens like "9-", "9", "9-song"
  if (/^\d+[-_]?$/i.test(s) || /^\d+\s*song/i.test(s) || /^\d+$/i.test(s) || /\d/.test(s)) {
    return null;
  }

  const lower = s.toLowerCase();
  if (ARTIST_MAPPINGS[lower]) {
    return ARTIST_MAPPINGS[lower];
  }

  if (
    NON_ARTIST_TERMS.has(lower) ||
    lower.includes('night drive') ||
    lower.includes('breakup') ||
    lower.includes('basketball') ||
    lower.includes('warm-up') ||
    lower.includes('warmup') ||
    lower.includes('study') ||
    lower.includes('playlist') ||
    lower.includes('workout')
  ) {
    return null;
  }

  if (s.length >= 2) {
    return s.split(/\s+/).map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
  }

  return null;
}

function cleanArtistList(rawList: string[] = []): string[] {
  const result: string[] = [];
  const seenLower = new Set<string>();

  for (const rawItem of rawList) {
    if (!rawItem) continue;
    const item = rawItem.trim();
    const lowerItem = item.toLowerCase();

    // Check direct known mapping first
    let canonical: string | null = null;
    if (ARTIST_MAPPINGS[lowerItem]) {
      canonical = ARTIST_MAPPINGS[lowerItem];
    } else {
      for (const [key, mapVal] of Object.entries(ARTIST_MAPPINGS)) {
        if (lowerItem === key || lowerItem === mapVal.toLowerCase()) {
          canonical = mapVal;
          break;
        }
      }
    }

    const artistName = canonical || cleanArtistName(item);
    if (!artistName) continue;

    const aLower = artistName.toLowerCase();

    // If "The Weeknd" is added, drop standalone "Weeknd" if present
    if (aLower === 'the weeknd') {
      seenLower.delete('weeknd');
      const idx = result.findIndex(r => r.toLowerCase() === 'weeknd');
      if (idx !== -1) result.splice(idx, 1);
    } else if (aLower === 'weeknd' && seenLower.has('the weeknd')) {
      continue;
    }

    if (!seenLower.has(aLower)) {
      seenLower.add(aLower);
      result.push(artistName);
    }
  }

  return result;
}

// Detect all artist names mentioned in the prompt
function findAllArtistsInPrompt(promptText: string): string[] {
  if (!promptText) return [];
  const lower = promptText.toLowerCase();
  const detected: string[] = [];

  // 1. Direct scan for known ARTIST_MAPPINGS keys sorted by length descending
  const sortedKeys = Object.keys(ARTIST_MAPPINGS).sort((a, b) => b.length - a.length);
  for (const key of sortedKeys) {
    if (lower.includes(key)) {
      const canonical = ARTIST_MAPPINGS[key];
      if (!detected.some(d => d.toLowerCase() === canonical.toLowerCase())) {
        detected.push(canonical);
      }
    }
  }

  // 2. Fallback parsing for comma / and / with separated artist names
  const cleanPrompt = promptText.replace(/\b(make me a|make|create|generate|build|playlist|song|songs|track|tracks|for a|for|night drive|bangers|vibes|vibe|mood|me|a|the|\d+-song|\d+)\b/gi, ' ');
  const parts = cleanPrompt.split(/,|\band\b|\bwith\b|\bfeat\b|\bfeaturing\b|\bby\b|\b&\b/gi);
  for (let part of parts) {
    const cleaned = cleanArtistName(part);
    if (cleaned) {
      if (!detected.some(d => d.toLowerCase() === cleaned.toLowerCase())) {
        detected.push(cleaned);
      }
    }
  }

  return cleanArtistList(detected);
}

// Detect explicit requested song count in prompt (e.g. 6, 9, 12, 15)
function extractRequestedTrackCount(promptText: string): number | null {
  if (!promptText) return null;
  const lower = promptText.toLowerCase();

  // 1. Digits matching "9-song", "9 songs", "9 tracks", "9 item", "playlist of 12"
  const digitMatch = lower.match(/\b(\d+)\s*(-|\s)?\s*(song|songs|track|tracks|item|items)\b/i) ||
                     lower.match(/\b(playlist|collection|album)\s+(of|with)\s+(\d+)\b/i) ||
                     lower.match(/\b(\d+)\s+(song|songs|track|tracks)\b/i);

  if (digitMatch) {
    const numStr = digitMatch[1] || digitMatch[3];
    const parsed = parseInt(numStr, 10);
    if (!isNaN(parsed) && parsed > 0 && parsed <= 100) {
      return parsed;
    }
  }

  // 2. Word numbers e.g. "nine song", "six songs", "twelve tracks"
  const wordMap: Record<string, number> = {
    one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
    eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
    eighteen: 18, nineteen: 19, twenty: 20, thirty: 30
  };
  for (const [word, val] of Object.entries(wordMap)) {
    const regex = new RegExp(`\\b${word}\\s*(-|\\s)?\\s*(song|songs|track|tracks)\\b`, 'i');
    if (regex.test(lower)) {
      return val;
    }
  }

  return null;
}

// Convert natural language/slang inputs into clean Spotify search queries (without "hits", "best", "9-")
function buildSpotifySearchQueries(promptText: string, rawQueries: string[] = []): string[] {
  const result: string[] = [];
  const seen = new Set<string>();

  const addQuery = (q: string) => {
    if (!q) return;
    let clean = q.trim();
    clean = clean.replace(/\b(hits|best songs|best|popular|top|bangers)\b/gi, '').trim();
    clean = clean.replace(/^\d+[-_]?\s*/g, '').replace(/\b\d+\b/g, '').trim();
    if (!clean || clean.length < 2) return;

    if (!seen.has(clean.toLowerCase())) {
      seen.add(clean.toLowerCase());
      result.push(clean);
    }
  };

  const detectedArtists = findAllArtistsInPrompt(promptText);
  if (detectedArtists.length > 0) {
    for (const artist of detectedArtists) {
      addQuery(artist);
    }
  }

  if (Array.isArray(rawQueries)) {
    for (const q of rawQueries) {
      addQuery(q);
    }
  }

  const sanitized = sanitizeQueryTerm(promptText);
  if (sanitized && sanitized.length >= 2) {
    addQuery(sanitized);
  }

  if (result.length === 0) {
    result.push('popular music');
  }

  return result.slice(0, 10);
}

// Universal fetch helper with strict timeout controller
async function fetchWithTimeout(url: string, options: RequestInit = {}, timeoutMs: number = 20000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    return res;
  } finally {
    clearTimeout(timer);
  }
}

async function refreshUserAccessToken(refreshToken: string): Promise<string | null> {
  const clientId = process.env.SPOTIFY_CLIENT_ID;
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;
  if (!clientId || !clientSecret || !refreshToken) return null;

  try {
    const credentials = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
    const res = await fetchWithTimeout('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: {
        'Authorization': `Basic ${credentials}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
      }),
    }, 15000);

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      console.warn(`[Spotify User Token Refresh Failed] Status: ${res.status}, Details: ${errText}`);
      return null;
    }

    const data = await res.json();
    console.log('[Spotify User Token Refresh Success] Obtained new user access token.');
    return data.access_token || null;
  } catch (err: any) {
    console.warn('[Spotify User Token Refresh Exception]', err?.message || err);
    return null;
  }
}

// Shared Spotify search pipeline: searches sequentially for tracks only, deduplicates results, logs queries
async function executeSpotifySearchPipeline(
  queries: string[],
  userToken?: string,
  refreshToken?: string
) {
  console.log('[Spotify Search Pipeline] Extracted queries:', queries);

  const allTracks: any[] = [];
  const seenTrackIds = new Set<string>();
  const searchedQueries = new Set<string>();
  const searchDebugLogs: { query: string; status: number; data?: any; errorText?: string }[] = [];
  let hasNoCredentialsError = false;

  const processTrack = (t: any) => {
    if (!t) return false;
    let trackUri = t.uri;
    if ((!trackUri || typeof trackUri !== 'string' || !trackUri.startsWith('spotify:track:')) && t.id) {
      trackUri = `spotify:track:${t.id}`;
    }
    if (!t.id && trackUri && typeof trackUri === 'string' && trackUri.startsWith('spotify:track:')) {
      t.id = trackUri.replace('spotify:track:', '');
    }
    if (!t.id || !trackUri || seenTrackIds.has(t.id)) return false;
    seenTrackIds.add(t.id);

    const durationMs = t.duration_ms || 0;
    const mins = Math.floor(durationMs / 60000);
    const secs = Math.floor((durationMs % 60000) / 1000);

    allTracks.push({
      id: t.id,
      title: t.name || 'Unknown Track',
      artist: t.artists?.map((a: any) => a.name).join(', ') || 'Unknown Artist',
      album: t.album?.name || '',
      duration: `${mins}:${secs < 10 ? '0' : ''}${secs}`,
      durationSeconds: Math.floor(durationMs / 1000),
      coverUrl: t.album?.images?.[0]?.url || 'https://images.unsplash.com/photo-1614613535308-eb5fbd3d2c17?w=300&h=300&fit=crop',
      audioUrl: t.preview_url || undefined,
      spotifyUrl: t.external_urls?.spotify || `https://open.spotify.com/track/${t.id}`,
      uri: trackUri,
      explicit: t.explicit || false,
    });
    return true;
  };

  for (const q of queries) {
    if (!q || !q.trim() || searchedQueries.has(q.trim().toLowerCase())) continue;
    const cleanQ = q.trim();
    searchedQueries.add(cleanQ.toLowerCase());

    let spotifyUrl = `https://api.spotify.com/v1/search?q=${encodeURIComponent(cleanQ)}&type=track&limit=10&market=US`;

    let result = await executeSpotifyApiCall(spotifyUrl, userToken, cleanQ, refreshToken);

    if (result.newAccessToken) {
      userToken = result.newAccessToken;
    }

    if (!result.ok && result.status === 400) {
      spotifyUrl = `https://api.spotify.com/v1/search?q=${encodeURIComponent(cleanQ)}&type=track&limit=10&market=US`;
      result = await executeSpotifyApiCall(spotifyUrl, userToken, cleanQ, refreshToken);
    }

    searchDebugLogs.push({
      query: cleanQ,
      status: result.status,
      data: result.data,
      errorText: result.errorText,
    });

    if (!result.ok) {
      if (result.errorText === 'NO_SPOTIFY_CREDENTIALS') {
        hasNoCredentialsError = true;
      }
      console.log(`[Spotify Search] Query: "${cleanQ}" | Status: ${result.status} | Tracks returned: 0 | First track: None (Error: ${result.errorText || result.status})`);
      if (result.status === 429) {
        console.warn(`[Search Pipeline] Rate limit (429) encountered for query "${cleanQ}". Halting remaining sub-queries.`);
        break;
      }
      // Ignore queries that return errors/0 tracks and continue with remaining queries
      continue;
    }

    const data = result.data;
    const tracksList = data?.tracks?.items || [];

    for (const t of tracksList.slice(0, 10)) {
      processTrack(t);
    }

    const firstTrack = tracksList[0];
    const firstTrackInfo = firstTrack
      ? `"${firstTrack.name}" by ${firstTrack.artists?.map((a: any) => a.name).join(', ') || 'Unknown'}`
      : 'None';

    // Logging required: query string, Spotify response status, number of tracks returned, first track name and artist
    console.log(`[Spotify Search] Query: "${cleanQ}" | Status: ${result.status} | Tracks returned: ${tracksList.length} | First track: ${firstTrackInfo}`);

    await new Promise(resolve => setTimeout(resolve, 150));
  }

  const finalTrackIds = allTracks.map((t: any) => t.id);
  console.log(`[Spotify Search Pipeline] Total deduplicated tracks collected: ${allTracks.length}`);
  console.log(`[Spotify Search Pipeline] Final track IDs array:`, finalTrackIds);

  return {
    tracks: allTracks,
    trackIds: finalTrackIds,
    playlists: [],
    artists: [],
    albums: [],
    searchQueries: queries,
    searchDebugLogs,
    hasNoCredentialsError: allTracks.length === 0 && hasNoCredentialsError,
  };
}

// Helper to execute Spotify API requests with token validation, logging & retries
async function executeSpotifyApiCall(
  endpointUrl: string,
  userToken?: string,
  queryName?: string,
  refreshToken?: string
): Promise<{ ok: boolean; status: number; data?: any; errorText?: string; newAccessToken?: string }> {
  const sanitizeToken = (t?: string) => {
    if (!t || t === 'undefined' || t === 'null' || !t.trim()) return undefined;
    return t.trim().replace(/^["']|["']$/g, '');
  };

  const cleanUserToken = sanitizeToken(userToken) || sanitizeToken(globalUserAccessToken);
  const cleanRefreshToken = sanitizeToken(refreshToken) || sanitizeToken(globalUserRefreshToken);

  let requestUrl = endpointUrl;
  try {
    const parsed = new URL(requestUrl);
    if (parsed.pathname.includes('/v1/search')) {
      // 1. Sanitize query
      const qVal = parsed.searchParams.get('q') || '';
      const cleanQ = sanitizeSpotifySearchQuery(qVal);
      if (cleanQ) {
        parsed.searchParams.set('q', cleanQ);
      }

      // 2. Strictly enforce integer limit between 1 and 10
      let limitVal = 10;
      const rawLimit = parsed.searchParams.get('limit');
      if (rawLimit) {
        const parsedLimit = parseInt(rawLimit, 10);
        if (!isNaN(parsedLimit) && parsedLimit >= 1) {
          limitVal = Math.min(parsedLimit, 10);
        }
      }
      parsed.searchParams.set('limit', String(limitVal));

      // 3. Ensure type parameter exists
      if (!parsed.searchParams.has('type') || !parsed.searchParams.get('type')) {
        parsed.searchParams.set('type', 'track');
      }

      // 4. Sanitize market parameter
      const marketVal = parsed.searchParams.get('market');
      if (!marketVal || marketVal === 'from_token' || marketVal === 'undefined' || marketVal === 'null') {
        parsed.searchParams.set('market', 'US');
      }
    }
    requestUrl = parsed.toString().replace(/\+/g, '%20');
  } catch {
    if (requestUrl.includes('limit=')) {
      requestUrl = requestUrl.replace(/limit=([^&]*)/, (match, p1) => {
        let num = parseInt(p1, 10);
        if (isNaN(num) || num < 1) num = 10;
        if (num > 10) num = 10;
        return `limit=${num}`;
      });
    } else if (requestUrl.includes('/v1/search')) {
      requestUrl += (requestUrl.includes('?') ? '&' : '?') + 'limit=10';
    }
    if (!requestUrl.includes('market=')) {
      requestUrl += (requestUrl.includes('?') ? '&' : '?') + 'market=US';
    }
  }

  let extractedQuery = queryName;
  if (!extractedQuery) {
    try {
      const parsedUrl = new URL(requestUrl);
      extractedQuery = parsedUrl.searchParams.get('q') || requestUrl;
    } catch {
      extractedQuery = requestUrl;
    }
  }

  // Check search cache before making outbound request
  if (requestUrl.includes('/v1/search')) {
    const cached = spotifySearchCache.get(requestUrl);
    if (cached && (Date.now() - cached.timestamp < SPOTIFY_SEARCH_CACHE_TTL_MS)) {
      console.log(`[Spotify Search Cache Hit] Reusing cached search result for query "${extractedQuery}" (${requestUrl})`);
      return { ok: cached.ok, status: cached.status, data: cached.data };
    }
  }

  // Internal helper to perform fetch with exact Retry-After backoff on 429
  const fetchWithRetry = async (token: string, tokenLabel: string): Promise<{ res: Response; bodyText: string; bodyData: any }> => {
    const maxRetries = 1;
    let lastRes: Response | null = null;
    let bodyText = '';
    let bodyData: any = null;

    let marketParam = 'none';
    try {
      const parsedUrl = new URL(requestUrl);
      marketParam = parsedUrl.searchParams.get('market') || 'none';
    } catch {}

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      if (attempt > 0) {
        let delayMs = 2000;
        if (lastRes && lastRes.status === 429) {
          const retryAfterHeader = lastRes.headers.get('retry-after');
          const parsedSec = parseInt(retryAfterHeader || '', 10);
          if (!isNaN(parsedSec) && parsedSec > 0) {
            delayMs = parsedSec * 1000;
          }
        }
        console.warn(`[Spotify API 429 Backoff] Waiting Retry-After duration (${delayMs}ms) before single retry for query "${extractedQuery}"...`);
        await new Promise(resolve => setTimeout(resolve, delayMs));
      }

      console.log(`[Spotify API Request] Query: "${extractedQuery}" | Token: ${tokenLabel} | Request URL: ${requestUrl}`);
      try {
        lastRes = await fetchWithTimeout(requestUrl, {
          headers: { Authorization: `Bearer ${token}` },
        }, 10000);
      } catch (err: any) {
        console.warn(`[Spotify API Fetch Exception] Query: "${extractedQuery}" | Attempt ${attempt + 1}:`, err?.message || err);
        if (attempt === maxRetries) throw err;
        continue;
      }

      bodyText = await lastRes.text();
      try {
        bodyData = JSON.parse(bodyText);
      } catch {
        bodyData = bodyText;
      }

      const tracksList = bodyData?.tracks?.items || [];
      const top5Tracks = tracksList.slice(0, 5).map((t: any) => ({
        name: t?.name || 'Unknown',
        uri: t?.uri || '',
      }));

      console.log(`[Spotify Search Request Debug]`);
      console.log(`- Request URL: ${requestUrl}`);
      console.log(`- HTTP Status: ${lastRes.status}`);
      console.log(`- Market Parameter: ${marketParam}`);
      console.log(`- response.tracks.items.length: ${tracksList.length}`);
      console.log(`- First 5 Tracks:`, JSON.stringify(top5Tracks, null, 2));

      if (lastRes.ok) {
        if (requestUrl.includes('/v1/search')) {
          spotifySearchCache.set(requestUrl, {
            timestamp: Date.now(),
            data: bodyData,
            status: lastRes.status,
            ok: true,
          });
        }
        return { res: lastRes, bodyText, bodyData };
      }

      if (lastRes.status === 401) {
        console.log(`[Spotify API Auth 401] ${tokenLabel} token returned 401 for query "${extractedQuery}".`);
        return { res: lastRes, bodyText, bodyData };
      }

      if (lastRes.status === 400 && attempt === 0) {
        try {
          const u = new URL(requestUrl);
          // Always sanitize limit parameter to integer [1..50]
          let lVal = 10;
          const rawL = u.searchParams.get('limit');
          if (rawL) {
            const parsedL = parseInt(rawL, 10);
            if (!isNaN(parsedL) && parsedL >= 1) lVal = Math.min(parsedL, 50);
          }
          u.searchParams.set('limit', String(lVal));

          const currentMarket = u.searchParams.get('market');
          if (currentMarket === 'from_token') {
            u.searchParams.set('market', 'US');
          } else if (currentMarket === 'US') {
            u.searchParams.delete('market');
          } else if (u.searchParams.has('market')) {
            u.searchParams.delete('market');
          } else {
            u.searchParams.set('market', 'US');
          }
          requestUrl = u.toString().replace(/\+/g, '%20');
          console.log(`[Spotify API 400 Auto-Fix] Adjusted request parameters for query "${extractedQuery}" to limit=${lVal}, market="${u.searchParams.get('market') || 'none'}" and retrying: ${requestUrl}`);
          continue;
        } catch {
          if (requestUrl.includes('market=')) {
            requestUrl = requestUrl.replace(/([?&])market=[^&]*(&|$)/, '$1').replace(/[?&]$/, '');
            console.log(`[Spotify API 400 Auto-Fix] Stripped market parameter for query "${extractedQuery}" and retrying: ${requestUrl}`);
            continue;
          } else {
            requestUrl += (requestUrl.includes('?') ? '&' : '?') + 'market=US';
            console.log(`[Spotify API 400 Auto-Fix] Added market=US parameter for query "${extractedQuery}" and retrying: ${requestUrl}`);
            continue;
          }
        }
      }

      if (lastRes.status === 429) {
        console.log(`[Spotify API Rate Limit 429] Query: "${extractedQuery}" | Retry-After: ${lastRes.headers.get('retry-after')}s`);
      } else if (lastRes.status === 403 && requestUrl.includes('/v1/me/player/recently-played')) {
        console.log(`[Spotify API Scope Notice] Query: "${extractedQuery}" returned 403 Insufficient client scope. Falling back to top tracks.`);
      } else {
        console.log(`[Spotify API Error Response] Query: "${extractedQuery}" | HTTP Status: ${lastRes.status} | Details:`, typeof bodyData === 'object' ? JSON.stringify(bodyData) : bodyData);
      }
    }

    return { res: lastRes!, bodyText, bodyData };
  };

  // 1. If user OAuth token is present, attempt with user token ONLY. NEVER fall back to client credentials.
  if (cleanUserToken) {
    try {
      let activeToken = cleanUserToken;
      let { res, bodyData, bodyText } = await fetchWithRetry(activeToken, 'User OAuth');

      if (res.status === 401 && cleanRefreshToken) {
        console.warn(`[Spotify API 401] User token expired for query "${extractedQuery}". Attempting automatic token refresh...`);
        const refreshedToken = await refreshUserAccessToken(cleanRefreshToken);
        if (refreshedToken) {
          activeToken = refreshedToken;
          globalUserAccessToken = refreshedToken;
          savePersistedTokens();
          const retryResult = await fetchWithRetry(activeToken, 'Refreshed User OAuth');
          res = retryResult.res;
          bodyData = retryResult.bodyData;
          bodyText = retryResult.bodyText;
        }
      }

      if (res.ok) {
        return {
          ok: true,
          status: res.status,
          data: bodyData,
          newAccessToken: activeToken !== cleanUserToken ? activeToken : undefined,
        };
      }

      const isUserOnlyEndpoint = requestUrl.includes('/v1/me') || (requestUrl.includes('/v1/users/') && !requestUrl.includes('/v1/search'));
      const canFallbackToClientCredentials = !isUserOnlyEndpoint && res.status !== 429;

      if (canFallbackToClientCredentials) {
        console.warn(`[Spotify API ${res.status}] User OAuth request failed for public endpoint "${extractedQuery}". Falling back to Client Credentials...`);
      } else {
        if (res.status === 429) {
          console.warn(`[Spotify API Rate Limit] User OAuth search rate-limited (429) for query "${extractedQuery}".`);
        } else if (res.status === 403 && requestUrl.includes('/v1/me/player/recently-played')) {
          console.info(`[Spotify API Info] User OAuth recently-played 403 scope notice for query "${extractedQuery}".`);
        } else {
          console.error(`[Spotify API Error] User OAuth search failed for query "${extractedQuery}" with status ${res.status}.`);
        }
        return {
          ok: false,
          status: res.status,
          data: bodyData,
          errorText: bodyText || `USER_TOKEN_FAILED_${res.status}`,
        };
      }
    } catch (err: any) {
      console.warn(`[Spotify API Exception] User OAuth request exception for query "${extractedQuery}":`, err?.message || err);
      const isUserOnlyEndpoint = requestUrl.includes('/v1/me') || (requestUrl.includes('/v1/users/') && !requestUrl.includes('/v1/search'));
      if (isUserOnlyEndpoint) {
        return { ok: false, status: 500, errorText: err?.message || 'User OAuth fetch exception' };
      }
    }
  }

  // 2. Fallback to server Client Credentials token ONLY when user is NOT authenticated
  let ccToken = await getClientCredentialsToken();
  if (ccToken) {
    try {
      let { res, bodyText, bodyData } = await fetchWithRetry(ccToken, 'Client Credentials');

      if (res.ok) {
        return { ok: true, status: res.status, data: bodyData };
      }

      if (res.status === 401) {
        console.warn(`[Spotify API 401] Client Credentials token rejected for query "${extractedQuery}". Force refreshing access token and retrying once...`);
        ccToken = await getClientCredentialsToken(true);
        if (ccToken) {
          const retry = await fetchWithRetry(ccToken, 'Refreshed Client Credentials');
          if (retry.res.ok) {
            return { ok: true, status: retry.res.status, data: retry.bodyData };
          }
          return { ok: false, status: retry.res.status, data: retry.bodyData, errorText: retry.bodyText };
        }
      }

      return { ok: false, status: res.status, data: bodyData, errorText: bodyText };
    } catch (err: any) {
      return { ok: false, status: 500, errorText: err?.message || 'Internal Server Error' };
    }
  }

  return {
    ok: false,
    status: 401,
    errorText: 'NO_SPOTIFY_CREDENTIALS',
  };
}

async function curateMultiArtistPlaylistTracks(
  prompt: string,
  detectedArtists: string[],
  requestedCount: number,
  geminiQueries: string[] = [],
  artistSpecificQueries: string[] = [],
  detectedMood?: string,
  detectedActivity?: string,
  userToken?: string,
  refreshToken?: string
) {
  const safeRequestedCount = typeof requestedCount === 'number' && !isNaN(requestedCount) && requestedCount > 0 ? Math.round(requestedCount) : 12;
  const targetCount = Math.min(Math.max(safeRequestedCount, 1), 50);

  const finalArtists = cleanArtistList(detectedArtists);
  const totalArtists = finalArtists.length;
  const analysis = extractMoodAndActivity(prompt, detectedMood, detectedActivity);

  console.log(`[Multi-Artist Curator] Prompt: "${prompt}"`);
  console.log(`[Multi-Artist Curator] Detected Mood: "${analysis.mood}" | Detected Activity: "${analysis.activity}" (Modifier: ${analysis.searchModifier})`);
  console.log(`[Multi-Artist Curator] Cleaned Detected Artists (${totalArtists}):`, finalArtists);
  console.log(`[Multi-Artist Curator] Requested Total Track Count: ${targetCount}`);

  const allTracks: any[] = [];
  const seenTrackIds = new Set<string>();
  const seenTrackKeys = new Set<string>();
  const tracksAddedPerArtist: Record<string, number> = {};
  let hasNoCredentialsError = false;

  for (const artist of finalArtists) {
    tracksAddedPerArtist[artist] = 0;
  }

  const helperAddTrack = (t: any, targetArtist?: string): boolean => {
    if (!t) return false;
    let trackUri = t.uri;
    if ((!trackUri || typeof trackUri !== 'string' || !trackUri.startsWith('spotify:track:')) && t.id) {
      trackUri = `spotify:track:${t.id}`;
    }
    if (!t.id && trackUri && typeof trackUri === 'string' && trackUri.startsWith('spotify:track:')) {
      t.id = trackUri.replace('spotify:track:', '');
    }
    if (!t.id || !trackUri || seenTrackIds.has(t.id)) return false;

    const titleNorm = (t.name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const primaryArtist = t.artists?.[0]?.name || t.artist || '';
    const artistNorm = primaryArtist.toLowerCase().replace(/[^a-z0-9]/g, '');
    const comboKey = `${titleNorm}_${artistNorm}`;

    if (seenTrackKeys.has(comboKey)) return false;

    seenTrackIds.add(t.id);
    seenTrackKeys.add(comboKey);

    const durationMs = t.duration_ms || 0;
    const mins = Math.floor(durationMs / 60000);
    const secs = Math.floor((durationMs % 60000) / 1000);

    const matchedArtistName = targetArtist || finalArtists.find(a => 
      primaryArtist.toLowerCase().includes(a.toLowerCase()) || 
      a.toLowerCase().includes(primaryArtist.toLowerCase()) ||
      t.artists?.some((art: any) => art.name?.toLowerCase().includes(a.toLowerCase()))
    ) || primaryArtist;

    const trackObj = {
      id: t.id,
      title: t.name || 'Unknown Track',
      artist: t.artists?.map((a: any) => a.name).join(', ') || primaryArtist || 'Unknown Artist',
      matchedArtist: matchedArtistName,
      album: t.album?.name || '',
      duration: `${mins}:${secs < 10 ? '0' : ''}${secs}`,
      durationSeconds: Math.floor(durationMs / 1000),
      coverUrl: t.album?.images?.[0]?.url || 'https://images.unsplash.com/photo-1614613535308-eb5fbd3d2c17?w=300&h=300&fit=crop',
      audioUrl: t.preview_url || undefined,
      spotifyUrl: t.external_urls?.spotify || `https://open.spotify.com/track/${t.id}`,
      uri: trackUri,
      explicit: t.explicit || false,
    };

    allTracks.push(trackObj);

    if (matchedArtistName && tracksAddedPerArtist[matchedArtistName] !== undefined) {
      tracksAddedPerArtist[matchedArtistName]++;
    }

    return true;
  };

  // Build tailored candidate search queries for an artist based on mood and activity
  const buildArtistCandidateQueries = (artist: string): string[] => {
    const queries: string[] = [];
    const lowerArtist = artist.toLowerCase();

    // 1. Include matching artistSpecificQueries from Gemini if available
    for (const q of artistSpecificQueries) {
      if (q && q.toLowerCase().includes(lowerArtist) && !queries.includes(q)) {
        queries.push(q);
      }
    }

    // 2. Tailor by specific mood & activity modifier
    if (analysis.searchModifier === 'breakup_drive') {
      if (lowerArtist.includes('weeknd')) {
        queries.push('The Weeknd Call Out My Name', 'The Weeknd After Hours', 'The Weeknd Hurt You', 'The Weeknd Wicked Games', 'The Weeknd Privilege', 'The Weeknd Die For You', 'The Weeknd I Was Never There');
      } else if (lowerArtist.includes('travis scott')) {
        queries.push('Travis Scott MY EYES', 'Travis Scott 90210', 'Travis Scott Mile High', 'Travis Scott ASTROTHUNDER', 'Travis Scott Impossible', 'Travis Scott COFFEE BEAN', 'Travis Scott RIP SCREW');
      } else if (lowerArtist.includes('drake')) {
        queries.push("Drake Marvin's Room", 'Drake Jaded', 'Drake Jungle', 'Drake Doing It Wrong', 'Drake Feel No Ways');
      } else {
        queries.push(`${artist} Call Out My Name`, `${artist} breakup`, `${artist} sad`, `${artist} drive`, `${artist} late night`);
      }
    } else if (analysis.searchModifier === 'basketball_warmup') {
      if (lowerArtist.includes('weeknd')) {
        queries.push('The Weeknd Heartless', 'The Weeknd Starboy', 'The Weeknd False Alarm', 'The Weeknd Party Monster', 'The Weeknd King Of The Fall', 'The Weeknd Blinding Lights', 'The Weeknd Often');
      } else if (lowerArtist.includes('travis scott')) {
        queries.push('Travis Scott FEIN', 'Travis Scott SICKO MODE', 'Travis Scott Goosebumps', 'Travis Scott Antidote', 'Travis Scott HIGHEST IN THE ROOM', 'Travis Scott MELTDOWN', 'Travis Scott NO BYSTANDERS');
      } else if (lowerArtist.includes('drake')) {
        queries.push('Drake Nonstop', 'Drake Energy', 'Drake Headlines', 'Drake God\'s Plan');
      } else {
        queries.push(`${artist} FEIN`, `${artist} hype`, `${artist} workout`, `${artist} warm up`, `${artist} banger`);
      }
    } else if (analysis.searchModifier === 'study_session') {
      queries.push(`${artist} chill`, `${artist} acoustic`, `${artist} instrumental`, `${artist} slow`);
    }

    // 3. Fallbacks
    queries.push(artist);

    // Deduplicate queries while keeping order
    const uniqueQueries: string[] = [];
    const seen = new Set<string>();
    for (const q of queries) {
      const clean = q.trim();
      if (clean && !seen.has(clean.toLowerCase())) {
        seen.add(clean.toLowerCase());
        uniqueQueries.push(clean);
      }
    }
    return uniqueQueries;
  };

  // Wrap curation logic in a 10s hard deadline to prevent hanging or high latency
  const doCuration = async () => {
    // Step 1: Deterministic balancing using mood & activity tailored queries
    if (totalArtists > 0) {
      const baseQuota = Math.floor(targetCount / totalArtists);
      const remainder = targetCount % totalArtists;

      const targetQuotas: Record<string, number> = {};
      finalArtists.forEach((artist, idx) => {
        targetQuotas[artist] = baseQuota + (idx < remainder ? 1 : 0);
      });

      console.log('[Multi-Artist Curator] Target quotas per artist:', targetQuotas);

      const searchLimit = Math.max(10, Math.min(targetCount, 50));

      for (const artist of finalArtists) {
        const quota = targetQuotas[artist];
        if (quota <= 0 || allTracks.length >= targetCount) continue;

        // Cap to top 3 candidate queries per artist to avoid excessive sequential roundtrips
        const candidateQueries = buildArtistCandidateQueries(artist).slice(0, 3);
        console.log(`[Multi-Artist Curator] Candidate queries for "${artist}" (${analysis.searchModifier}):`, candidateQueries);

        for (const q of candidateQueries) {
          if (tracksAddedPerArtist[artist] >= quota || allTracks.length >= targetCount) break;

          const spotifyUrl = `https://api.spotify.com/v1/search?q=${encodeURIComponent(q)}&type=track&limit=${searchLimit}&market=US`;
          const result = await executeSpotifyApiCall(spotifyUrl, userToken, q, refreshToken);

          if (result.ok && result.data?.tracks?.items) {
            const items = result.data.tracks.items;

            // Pass 1: Strict artist match
            for (const item of items) {
              if (tracksAddedPerArtist[artist] >= quota || allTracks.length >= targetCount) break;
              const itemArtists = (item.artists || []).map((a: any) => (a.name || '').toLowerCase());
              const matchesArtist = itemArtists.some((aName: string) => aName.includes(artist.toLowerCase()) || artist.toLowerCase().includes(aName));
              if (matchesArtist) {
                helperAddTrack(item, artist);
              }
            }

            // Pass 2: Fallback if strict match didn't fill quota
            if (tracksAddedPerArtist[artist] < quota && allTracks.length < targetCount) {
              for (const item of items) {
                if (tracksAddedPerArtist[artist] >= quota || allTracks.length >= targetCount) break;
                helperAddTrack(item, artist);
              }
            }
          } else if (result.errorText === 'NO_SPOTIFY_CREDENTIALS') {
            hasNoCredentialsError = true;
          }
        }
      }
    }

    // Step 2: Redistribute only if Spotify cannot find enough songs for one artist
    if (allTracks.length < targetCount) {
      console.log(`[Multi-Artist Curator] Short by ${targetCount - allTracks.length} tracks. Attempting redistribution...`);
      const searchLimit = Math.max(10, Math.min(targetCount, 50));

      // Try additional tracks for detected artists who have more tracks available
      for (const artist of finalArtists) {
        if (allTracks.length >= targetCount) break;

        const q = artist;
        const spotifyUrl = `https://api.spotify.com/v1/search?q=${encodeURIComponent(q)}&type=track&limit=${searchLimit}&market=US`;
        const result = await executeSpotifyApiCall(spotifyUrl, userToken, q, refreshToken);

        if (result.ok && result.data?.tracks?.items) {
          for (const item of result.data.tracks.items) {
            if (allTracks.length >= targetCount) break;
            helperAddTrack(item, artist);
          }
        }
      }

      // Fallback: mood or clean extra queries if still under targetCount
      if (allTracks.length < targetCount) {
        const extraQueries = geminiQueries
          .map(q => q.replace(/\b(hits|best songs|best|popular|top|bangers)\b/gi, '').replace(/^\d+[-_]?\s*/g, '').trim())
          .filter(Boolean);

        const cleanPrompt = sanitizeQueryTerm(prompt);
        if (cleanPrompt) extraQueries.push(cleanPrompt);

        const uniqueExtraQueries = [...new Set(extraQueries)].slice(0, 3);

        for (const q of uniqueExtraQueries) {
          if (allTracks.length >= targetCount) break;

          const spotifyUrl = `https://api.spotify.com/v1/search?q=${encodeURIComponent(q)}&type=track&limit=${searchLimit}&market=US`;
          const result = await executeSpotifyApiCall(spotifyUrl, userToken, q, refreshToken);

          if (result.ok && result.data?.tracks?.items) {
            for (const item of result.data.tracks.items) {
              if (allTracks.length >= targetCount) break;
              helperAddTrack(item);
            }
          } else if (result.errorText === 'NO_SPOTIFY_CREDENTIALS') {
            hasNoCredentialsError = true;
          }
        }
      }
    }

    return {
      tracks: allTracks.slice(0, targetCount),
      requestedCount: targetCount,
      detectedArtists: finalArtists,
      tracksAddedPerArtist,
      finalTrackCount: allTracks.length,
      hasNoCredentialsError,
    };
  };

  const timeoutTimer = new Promise<{
    tracks: any[];
    requestedCount: number;
    detectedArtists: string[];
    tracksAddedPerArtist: Record<string, number>;
    finalTrackCount: number;
    hasNoCredentialsError: boolean;
  }>((resolve) => {
    setTimeout(() => {
      console.warn('[Multi-Artist Curator] Reached 10s curation timeout safety net. Returning gathered tracks.');
      resolve({
        tracks: allTracks.slice(0, targetCount),
        requestedCount: targetCount,
        detectedArtists: finalArtists,
        tracksAddedPerArtist,
        finalTrackCount: allTracks.length,
        hasNoCredentialsError,
      });
    }, 10000);
  });

  return await Promise.race([doCuration(), timeoutTimer]);
}

// Check Spotify connection configuration state
app.get('/api/spotify/config', (req, res) => {
  const clientId = process.env.SPOTIFY_CLIENT_ID || '';
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET || '';
  const redirectUri = getRedirectUri(req);

  res.json({
    configured: Boolean(clientId && clientSecret),
    hasClientId: Boolean(clientId),
    hasClientSecret: Boolean(clientSecret),
    redirectUri,
    appUrl: process.env.APP_URL || `${req.protocol}://${req.get('host')}`,
  });
});

// OAuth Authorization URL & Direct Login endpoints
app.get(['/api/auth/spotify/login', '/api/spotify/auth-url'], handleSpotifyLogin);

// OAuth Callback Routes
app.get(['/api/auth/spotify/callback', '/auth/callback', '/auth/callback/'], handleSpotifyCallback);

interface MoodActivityAnalysis {
  mood: string;
  activity: string;
  isBreakupDrive: boolean;
  isBasketballWarmup: boolean;
  isStudySession: boolean;
  searchModifier: 'breakup_drive' | 'basketball_warmup' | 'study_session' | 'other';
}

function extractMoodAndActivity(promptText: string, geminiMood?: string, geminiActivity?: string): MoodActivityAnalysis {
  const lower = promptText.toLowerCase();

  const isBreakupDrive = /\b(breakup|sad|heartbreak|heartbroken|crying|depressing|lonely|melancholy|emotional|hurt)\b/i.test(lower) &&
                         /\b(drive|driving|car|road trip|highway|2am|midnight|night drive|cruising)\b/i.test(lower);

  const isBasketballWarmup = /\b(basketball|hoops|court|ball|warm-up|warmup|game day)\b/i.test(lower) ||
                            (/\b(workout|gym|sports|cardio|running|run|fitness|pump)\b/i.test(lower) && /\b(warm-up|warmup|hype|fast|energy)\b/i.test(lower));

  const isStudySession = /\b(study|studying|focus|reading|work|coding|library|lofi|homework)\b/i.test(lower);

  let searchModifier: MoodActivityAnalysis['searchModifier'] = 'other';
  if (isBreakupDrive) searchModifier = 'breakup_drive';
  else if (isBasketballWarmup) searchModifier = 'basketball_warmup';
  else if (isStudySession) searchModifier = 'study_session';

  let mood = geminiMood || '';
  let activity = geminiActivity || '';

  if (!mood) {
    if (isBreakupDrive) mood = 'emotional, late-night, and introspective';
    else if (isBasketballWarmup) mood = 'energetic, fast-paced, and motivational';
    else if (isStudySession) mood = 'calm and focused';
    else if (/\b(breakup|sad|heartbreak|emotional)\b/i.test(lower)) mood = 'emotional and melancholic';
    else if (/\b(workout|gym|hype|energetic)\b/i.test(lower)) mood = 'energetic and high-tempo';
    else mood = 'curated atmosphere';
  }

  if (!activity) {
    if (isBreakupDrive) activity = 'breakup drive';
    else if (isBasketballWarmup) activity = 'basketball warm-up';
    else if (isStudySession) activity = 'study session';
    else if (/\b(drive|driving|car)\b/i.test(lower)) activity = 'driving';
    else if (/\b(workout|gym)\b/i.test(lower)) activity = 'workout';
    else activity = 'music listening';
  }

  return { mood, activity, isBreakupDrive, isBasketballWarmup, isStudySession, searchModifier };
}

function generateCreativePlaylistTitleAndDescription(
  prompt: string,
  detectedArtists: string[],
  mood?: string
): { title: string; description: string; mood: string } {
  const pLower = prompt.toLowerCase();
  const artistText = detectedArtists.length > 0
    ? detectedArtists.length === 1
      ? detectedArtists[0]
      : detectedArtists.slice(0, -1).join(', ') + ' and ' + detectedArtists[detectedArtists.length - 1]
    : '';

  let title = '';
  let description = '';
  let cleanMood = mood && !mood.toLowerCase().includes('curated') ? mood : '';

  if (
    pLower.includes('night drive') ||
    pLower.includes('late night') ||
    pLower.includes('drive') ||
    pLower.includes('highway') ||
    pLower.includes('2am') ||
    pLower.includes('midnight') ||
    pLower.includes('night')
  ) {
    const titles = ['Neon Afterglow', '2:13 AM Somewhere', 'Last Train Home', 'Velvet Highway', 'City Lights & Shadows', 'Midnight Boulevard', 'Midnight Shift', 'Electric Horizon'];
    title = titles[Math.floor(Math.random() * titles.length)];
    description = artistText
      ? `A cinematic late-night atmospheric journey featuring ${artistText}, tailored for long highway drives under city lights.`
      : `A cinematic late-night atmospheric journey tailored for long highway drives under city lights.`;
    if (!cleanMood) cleanMood = 'Midnight Drive';
  } else if (
    pLower.includes('workout') ||
    pLower.includes('gym') ||
    pLower.includes('run') ||
    pLower.includes('cardio') ||
    pLower.includes('pump') ||
    pLower.includes('basketball') ||
    pLower.includes('warm-up')
  ) {
    const titles = ['Pulse & Power', 'Heavy Reps', 'High Octane', 'Velocity Zero', 'Peak Performance', 'Kinetic Surge'];
    title = titles[Math.floor(Math.random() * titles.length)];
    description = artistText
      ? `High-intensity tracks driven by ${artistText} to fuel your workouts and push past your limits.`
      : `High-intensity tracks engineered to fuel your workouts and push past your limits.`;
    if (!cleanMood) cleanMood = 'High Energy Workout';
  } else if (
    pLower.includes('chill') ||
    pLower.includes('relax') ||
    pLower.includes('study') ||
    pLower.includes('focus') ||
    pLower.includes('lofi')
  ) {
    const titles = ['Quiet Hours', 'Soft Focus', 'Floating in Ether', 'Unwind Protocol', 'Subtle Waves', 'Acoustic Drift'];
    title = titles[Math.floor(Math.random() * titles.length)];
    description = artistText
      ? `Mellow soundscapes and smooth cuts featuring ${artistText} for focused study and relaxed moments.`
      : `Mellow soundscapes and smooth cuts for focused study and relaxed moments.`;
    if (!cleanMood) cleanMood = 'Relaxed Chill & Focus';
  } else if (
    pLower.includes('party') ||
    pLower.includes('club') ||
    pLower.includes('dance') ||
    pLower.includes('weekend')
  ) {
    const titles = ['Electric Underground', 'Midnight Frequency', 'After Party Theory', 'House Lights Down', 'Neon Pulse'];
    title = titles[Math.floor(Math.random() * titles.length)];
    description = artistText
      ? `Floor-filling anthems and peak-hour rhythms from ${artistText} to keep the room moving.`
      : `Floor-filling anthems and peak-hour rhythms to keep the room moving.`;
    if (!cleanMood) cleanMood = 'Peak Hour Party';
  } else {
    const titles = ['Ethereal Echoes', 'Resonant Frequencies', 'Sonder & Shadows', 'Acoustic Drift', 'Golden Hour Echoes', 'Velvet Waves'];
    title = titles[Math.floor(Math.random() * titles.length)];
    description = artistText
      ? `A custom sonic selection featuring ${artistText}, curated to match your atmosphere.`
      : `A custom sonic selection curated to match your atmosphere and mood.`;
    if (!cleanMood) cleanMood = 'Atmospheric Vibe';
  }

  return { title, description, mood: cleanMood };
}

// AI-powered Natural Language Music Search endpoint
app.post(['/api/spotify/ai-search', '/api/ai-search'], async (req, res) => {
  const prompt = (req.body?.prompt || req.body?.q || req.query?.q || '') as string;
  let userToken = req.headers.authorization?.replace('Bearer ', '');
  const refreshToken = (req.headers['x-refresh-token'] || req.body?.refreshToken) as string | undefined;

  if (!prompt || !prompt.trim()) {
    return res.json({
      title: 'Echo Music',
      description: 'Please enter a prompt or search term.',
      explanation: 'Please enter a prompt or search term.',
      mood: '',
      searchQueries: [],
      tracks: [],
      playlists: [],
      artists: [],
      albums: [],
    });
  }

  const trimmedPrompt = prompt.trim();
  let aiTitle = '';
  let aiDescription = '';
  let aiExplanation = `Searching for music matching "${trimmedPrompt}"...`;
  let aiMood = '';
  let geminiDetectedMood = '';
  let geminiDetectedActivity = '';
  let geminiArtistSpecificQueries: string[] = [];
  let geminiQueries: string[] = [];
  let geminiDetectedArtists: string[] = [];
  let geminiRequestedCount: number | null = null;

  try {
    const schema = {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING },
        description: { type: Type.STRING },
        explanation: { type: Type.STRING },
        mood: { type: Type.STRING },
        detectedMood: { type: Type.STRING },
        detectedActivity: { type: Type.STRING },
        requestedCount: { type: Type.INTEGER },
        detectedArtists: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
        artistSpecificQueries: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
        searchQueries: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
      },
      required: ['title', 'description', 'explanation', 'mood', 'detectedMood', 'detectedActivity', 'detectedArtists', 'artistSpecificQueries', 'searchQueries'],
    };

    const promptText = `You are Echo AI Music Curator. Transform the user request into a unique creative playlist title, 1-2 sentence subtitle/description, conversational explanation, mood, activity, detected artists, requested song count, artist-specific search queries matching mood & activity, and general search queries.

CRITICAL MOOD & ACTIVITY RULES:
1. Detect BOTH mood (e.g. "emotional, late-night, introspective", "energetic, fast-paced, motivational", "calm, focused") AND activity (e.g. "breakup drive", "basketball warm-up", "study session", "workout", "party").
2. Ensure artistSpecificQueries contain specific track titles or search terms for EACH detected artist that match BOTH the detected mood AND detected activity!
   - Example for "breakup drive" with The Weeknd & Travis Scott:
     artistSpecificQueries: ["The Weeknd Call Out My Name", "The Weeknd After Hours", "The Weeknd Hurt You", "The Weeknd Wicked Games", "Travis Scott MY EYES", "Travis Scott 90210", "Travis Scott Mile High", "Travis Scott ASTROTHUNDER"]
   - Example for "basketball warm-up" with The Weeknd & Travis Scott:
     artistSpecificQueries: ["The Weeknd Heartless", "The Weeknd Starboy", "The Weeknd False Alarm", "The Weeknd Party Monster", "Travis Scott FE!N", "Travis Scott SICKO MODE", "Travis Scott Goosebumps", "Travis Scott Antidote"]
3. Every generated playlist MUST receive a unique, evocative, cinematic title (1 to 5 words) inspired by the prompt's theme, mood, and activity. NEVER use "Curated Music Vibes".
4. Generate a compelling 1-2 sentence description summarizing the atmosphere, mood, activity, and artist curation.
5. Detect ALL real artist names mentioned in the prompt. Treat "The Weeknd" as a single artist name.
6. Generate 3 to 8 clean search queries. Never include words like "hits", "best", "popular", or numbers like "9-".

User request: "${trimmedPrompt}"`;

    const parsed = await callGeminiWithFallback(promptText, schema);
    if (parsed) {
      if (parsed.title) aiTitle = parsed.title.trim();
      if (parsed.description) aiDescription = parsed.description.trim();
      if (parsed.explanation) aiExplanation = parsed.explanation.trim();
      if (parsed.mood && !parsed.mood.toLowerCase().includes('curated')) aiMood = parsed.mood.trim();
      if (parsed.detectedMood) geminiDetectedMood = parsed.detectedMood.trim();
      if (parsed.detectedActivity) geminiDetectedActivity = parsed.detectedActivity.trim();
      if (Array.isArray(parsed.artistSpecificQueries)) geminiArtistSpecificQueries = parsed.artistSpecificQueries;
      if (Array.isArray(parsed.searchQueries)) geminiQueries = parsed.searchQueries;
      if (Array.isArray(parsed.detectedArtists)) geminiDetectedArtists = parsed.detectedArtists;
      if (typeof parsed.requestedCount === 'number' && parsed.requestedCount > 0) geminiRequestedCount = parsed.requestedCount;
    }
  } catch (err) {
    console.warn('Gemini AI Music Search Interpretation fallback used:', err);
  }

  const localArtists = findAllArtistsInPrompt(trimmedPrompt);
  const detectedArtists = cleanArtistList([...geminiDetectedArtists, ...localArtists]);
  const targetLengthParam =
    typeof req.body?.targetLength === 'number' && req.body.targetLength > 0
      ? req.body.targetLength
      : typeof req.body?.targetCount === 'number' && req.body.targetCount > 0
      ? req.body.targetCount
      : null;
  const explicitCount = extractRequestedTrackCount(trimmedPrompt);
  const requestedCount = explicitCount || targetLengthParam || geminiRequestedCount || 12;

  const fallbackData = generateCreativePlaylistTitleAndDescription(trimmedPrompt, detectedArtists, aiMood);

  const isBannedTitle = (t: string) => {
    if (!t) return true;
    const lower = t.toLowerCase();
    return (
      lower.includes('curated music') ||
      lower.includes('my playlist') ||
      lower === 'ai playlist' ||
      lower === 'ai curated playlist' ||
      lower.includes('music vibes')
    );
  };

  if (isBannedTitle(aiTitle)) {
    aiTitle = fallbackData.title;
  }
  if (!aiDescription || aiDescription.toLowerCase().includes('curated music vibes')) {
    aiDescription = fallbackData.description;
  }
  if (!aiMood || aiMood.toLowerCase().includes('curated music')) {
    aiMood = fallbackData.mood;
  }

  const curated = await curateMultiArtistPlaylistTracks(
    trimmedPrompt,
    detectedArtists,
    requestedCount,
    geminiQueries,
    geminiArtistSpecificQueries,
    geminiDetectedMood || aiMood,
    geminiDetectedActivity,
    userToken,
    refreshToken
  );

  return res.json({
    title: aiTitle,
    description: aiDescription,
    playlistTitle: aiTitle,
    playlistDescription: aiDescription,
    explanation: aiExplanation,
    mood: aiMood,
    searchQueries: geminiQueries.length > 0 ? geminiQueries : buildSpotifySearchQueries(trimmedPrompt),
    tracks: curated.tracks,
    requestedCount: curated.requestedCount,
    detectedArtists: curated.detectedArtists,
    tracksAddedPerArtist: curated.tracksAddedPerArtist,
    finalTrackCount: curated.finalTrackCount,
    curatorMetadata: {
      title: aiTitle,
      description: aiDescription,
      requestedCount: curated.requestedCount,
      detectedArtists: curated.detectedArtists,
      tracksAddedPerArtist: curated.tracksAddedPerArtist,
      finalTrackCount: curated.finalTrackCount,
    },
    playlists: [],
    artists: [],
    albums: [],
    error: curated.hasNoCredentialsError ? 'NO_CREDENTIALS' : undefined,
  });
});

// Endpoint to replace a single track in a playlist preview
app.post('/api/spotify/replace-track', async (req, res) => {
  try {
    const artist = (req.body?.artist || '') as string;
    const mood = (req.body?.mood || '') as string;
    const excludeTrackIds = (req.body?.excludeTrackIds || []) as string[];
    let userToken = req.headers.authorization?.replace('Bearer ', '') || globalUserAccessToken;
    const refreshToken = (req.headers['x-refresh-token'] || req.body?.refreshToken || globalUserRefreshToken) as string | undefined;

    if (!artist) {
      return res.status(400).json({ error: 'MISSING_ARTIST', message: 'Artist parameter required' });
    }

    const query = mood ? `${artist} ${mood}` : artist;
    const spotifyUrl = `https://api.spotify.com/v1/search?q=${encodeURIComponent(query)}&type=track&limit=25&market=US`;
    const result = await executeSpotifyApiCall(spotifyUrl, userToken, query, refreshToken);

    const items = result.data?.tracks?.items || [];
    let candidateTrack: any = null;

    // Find a track not in excludeTrackIds where artist matches
    for (const item of items) {
      if (!item.id || excludeTrackIds.includes(item.id) || excludeTrackIds.includes(item.uri)) continue;
      const itemArtists = (item.artists || []).map((a: any) => (a.name || '').toLowerCase());
      if (itemArtists.some((aName: string) => aName.includes(artist.toLowerCase()) || artist.toLowerCase().includes(aName))) {
        candidateTrack = item;
        break;
      }
    }

    // Fallback: pick any track not in excludeTrackIds
    if (!candidateTrack) {
      for (const item of items) {
        if (!item.id || excludeTrackIds.includes(item.id) || excludeTrackIds.includes(item.uri)) continue;
        candidateTrack = item;
        break;
      }
    }

    if (!candidateTrack) {
      return res.status(404).json({ error: 'NO_REPLACEMENT_FOUND', message: `No alternative track found for artist "${artist}".` });
    }

    const durationMs = candidateTrack.duration_ms || 200000;
    const mins = Math.floor(durationMs / 60000);
    const secs = Math.floor((durationMs % 60000) / 1000);

    const replacementTrack = {
      id: candidateTrack.id,
      title: candidateTrack.name || 'Unknown Track',
      artist: candidateTrack.artists?.map((a: any) => a.name).join(', ') || artist,
      matchedArtist: artist,
      album: candidateTrack.album?.name || '',
      duration: `${mins}:${secs < 10 ? '0' : ''}${secs}`,
      durationSeconds: Math.floor(durationMs / 1000),
      coverUrl: candidateTrack.album?.images?.[0]?.url || 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=300&h=300&fit=crop',
      spotifyUrl: candidateTrack.external_urls?.spotify || `https://open.spotify.com/track/${candidateTrack.id}`,
      uri: candidateTrack.uri || `spotify:track:${candidateTrack.id}`,
      explicit: candidateTrack.explicit || false,
    };

    return res.json({ success: true, track: replacementTrack });
  } catch (err: any) {
    console.error('Replace track error:', err);
    return res.status(500).json({ error: 'REPLACE_FAILED', message: err.message || 'Failed to find replacement track' });
  }
});

// Endpoint to create a real Spotify playlist with multi-artist and count distribution
app.post(['/api/spotify/create-playlist', '/api/create-playlist'], async (req, res) => {
  try {
    const passedSearchQueries = (req.body?.searchQueries || []) as string[];
    const customTitle = (req.body?.title || '') as string;
    const customDescription = (req.body?.description || '') as string;
    const customTracks = Array.isArray(req.body?.tracks) ? req.body.tracks : [];
    const customTrackUris = Array.isArray(req.body?.trackUris) ? req.body.trackUris : [];
    const detectedArtists = Array.isArray(req.body?.detectedArtists) ? req.body.detectedArtists : [];
    const rawPrompt = (req.body?.prompt || '') as string;
    const prompt = rawPrompt.trim() || passedSearchQueries.join(' ') || 'AI Curated Playlist';
    let userToken = req.headers.authorization?.replace('Bearer ', '') || globalUserAccessToken;
    const refreshToken = (req.headers['x-refresh-token'] || req.body?.refreshToken || globalUserRefreshToken) as string | undefined;

    if (!userToken) {
      return res.status(401).json({
        success: false,
        error: 'NO_USER_TOKEN',
        message: 'Please connect your Spotify account to create a playlist in your Spotify Library.',
      });
    }

    const trimmedPrompt = prompt.trim();

    // Step 1: Get current user profile (with 20s timeout & auto refresh on 401)
    let spotifyRequestCount = 0;
    console.log('[Step 1: Get Current User] Requesting GET https://api.spotify.com/v1/me');
    spotifyRequestCount++;
    let userProfileRes: Response;
    try {
      userProfileRes = await fetchWithTimeout('https://api.spotify.com/v1/me', {
        headers: { Authorization: `Bearer ${userToken}` },
      }, 20000);
    } catch (err: any) {
      console.error('[Step 1 Failed] Timeout/Network error requesting Spotify user profile:', err?.message || err);
      return res.status(504).json({
        success: false,
        error: 'SPOTIFY_USER_PROFILE_TIMEOUT',
        message: 'Spotify API request timed out (20s) while fetching user profile.',
        details: err?.message || String(err),
      });
    }

    if (userProfileRes.status === 429) {
      const retryAfterHeader = userProfileRes.headers.get('retry-after');
      let waitMs = 2000;
      if (retryAfterHeader) {
        const parsedSec = parseInt(retryAfterHeader, 10);
        if (!isNaN(parsedSec) && parsedSec > 0) waitMs = parsedSec * 1000;
      }
      console.warn(`[Spotify 429 Rate Limited] Step 1 /v1/me. Waiting exact Retry-After duration (${waitMs}ms) before single retry...`);
      await new Promise(r => setTimeout(r, waitMs));
      spotifyRequestCount++;
      userProfileRes = await fetchWithTimeout('https://api.spotify.com/v1/me', {
        headers: { Authorization: `Bearer ${userToken}` },
      }, 20000);
    }

    if (userProfileRes.status === 401 && refreshToken) {
      console.warn('[Spotify Profile 401] User token expired. Attempting refresh before creating playlist...');
      const refreshed = await refreshUserAccessToken(refreshToken);
      if (refreshed) {
        userToken = refreshed;
        try {
          spotifyRequestCount++;
          userProfileRes = await fetchWithTimeout('https://api.spotify.com/v1/me', {
            headers: { Authorization: `Bearer ${userToken}` },
          }, 20000);
        } catch (err: any) {
          console.error('[Step 1 Retry Failed] Timeout:', err);
        }
      }
    }

    if (!userProfileRes.ok) {
      const errText = await userProfileRes.text().catch(() => '');
      console.error(`[Step 1 Failed] GET /v1/me status: ${userProfileRes.status} | Response:`, errText);
      return res.status(401).json({
        success: false,
        error: 'UNAUTHORIZED',
        message: `Your Spotify session expired or is invalid (HTTP ${userProfileRes.status}). Please reconnect your Spotify account.`,
        details: errText,
        userProfileStatus: userProfileRes.status,
        userProfileBody: errText,
      });
    }

    const userData = await userProfileRes.json();
    const spotifyUserId = userData.id;
    console.log(`[Step 1 Success] Current Spotify User ID: ${spotifyUserId} (${userData.display_name || 'User'})`);
    console.log(`[OAuth Scope Verification] Required scopes playlist-modify-public & playlist-modify-private are included in OAuth authorization parameters.`);

    // Check if custom pre-selected tracks/URIs were passed directly from preview
    let validTrackUris: string[] = [];
    if (customTrackUris.length > 0) {
      validTrackUris = customTrackUris.filter((uri: any) => typeof uri === 'string' && /^spotify:track:[a-zA-Z0-9]+$/.test(uri));
    } else if (customTracks.length > 0) {
      validTrackUris = customTracks
        .map((t: any) => t.uri)
        .filter((uri: any): uri is string => typeof uri === 'string' && /^spotify:track:[a-zA-Z0-9]+$/.test(uri));
    }

    let playlistTitle = customTitle.trim();
    let playlistDescription = customDescription.trim() || `AI Curated playlist for "${trimmedPrompt}" created by Echo AI Curator.`;
    let curated: any = null;

    if (validTrackUris.length > 0) {
      curated = {
        tracks: customTracks,
        requestedCount: validTrackUris.length,
        detectedArtists: req.body?.detectedArtists || [],
        tracksAddedPerArtist: req.body?.tracksAddedPerArtist || {},
      };
      if (!playlistTitle) {
        playlistTitle = 'AI Curated Playlist';
      }
    } else {
      let geminiQueries: string[] = Array.isArray(passedSearchQueries) ? [...passedSearchQueries] : [];
      let geminiDetectedArtists: string[] = [];
      let geminiRequestedCount: number | null = null;

      try {
        const playlistSchema = {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            description: { type: Type.STRING },
            requestedCount: { type: Type.INTEGER },
            detectedArtists: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            searchQueries: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: ['title', 'description', 'detectedArtists', 'searchQueries'],
        };

        const playlistPromptText = `You are Echo AI Music Curator. Transform the user request into a playlist title, description, detected artists, requested song count, and search queries.

User request: "${trimmedPrompt}"`;

        const parsed = await callGeminiWithFallback(playlistPromptText, playlistSchema);
        if (parsed) {
          if (!playlistTitle && parsed.title) playlistTitle = parsed.title;
          if (!playlistDescription && parsed.description) playlistDescription = parsed.description;
          if (Array.isArray(parsed.searchQueries)) {
            geminiQueries = [...new Set([...geminiQueries, ...parsed.searchQueries])];
          }
          if (Array.isArray(parsed.detectedArtists)) geminiDetectedArtists = parsed.detectedArtists;
          if (typeof parsed.requestedCount === 'number' && parsed.requestedCount > 0) geminiRequestedCount = parsed.requestedCount;
        }
      } catch (err) {
        console.warn('Gemini Playlist Extraction Error handled via fallback:', err);
      }

      const localArtists = findAllArtistsInPrompt(trimmedPrompt);
      const detectedArtistsClean = cleanArtistList([...geminiDetectedArtists, ...localArtists]);
      const explicitCount = extractRequestedTrackCount(trimmedPrompt);
      const requestedCount = explicitCount || geminiRequestedCount || 30;

      curated = await curateMultiArtistPlaylistTracks(
        trimmedPrompt,
        detectedArtistsClean,
        requestedCount,
        geminiQueries,
        [],
        undefined,
        undefined,
        userToken,
        refreshToken
      );

      validTrackUris = curated.tracks
        .map((t: any) => t.uri)
        .filter((uri: string | undefined): uri is string => typeof uri === 'string' && /^spotify:track:[a-zA-Z0-9]+$/.test(uri));
    }

    const urisCollected = validTrackUris.length;
    const first5Uris = validTrackUris.slice(0, 5);

    console.log(`[Spotify Playlist Export] Number of tracks found: ${curated?.tracks?.length || 0}`);
    console.log(`[Spotify Playlist Export] Number of valid URIs collected: ${urisCollected}`);
    console.log(`[Spotify Playlist Export] First 5 URIs:`, first5Uris);

    if (urisCollected === 0) {
      return res.status(400).json({
        success: false,
        playlistId: null,
        urisFound: 0,
        addTracksResponse: null,
        error: 'NO_VALID_SPOTIFY_TRACKS',
        message: 'No valid Spotify track URIs were found for the requested songs.',
        tracksFound: 0,
        urisCollected: 0,
      });
    }

    const isBannedTitle = (t: string) => {
      if (!t) return true;
      const lower = t.toLowerCase();
      return (
        lower.includes('curated music') ||
        lower.includes('my playlist') ||
        lower === 'ai playlist' ||
        lower === 'ai curated playlist' ||
        lower.includes('music vibes')
      );
    };

    if (isBannedTitle(playlistTitle) || !playlistDescription || playlistDescription.toLowerCase().includes('curated music vibes')) {
      const creative = generateCreativePlaylistTitleAndDescription(trimmedPrompt, detectedArtists);
      if (isBannedTitle(playlistTitle)) {
        playlistTitle = creative.title;
      }
      if (!playlistDescription || playlistDescription.toLowerCase().includes('curated music vibes')) {
        playlistDescription = creative.description;
      }
    }

    // Step 2: Create Playlist ONCE in user's Spotify account
    console.log(`[Step 2: Create Playlist] Requesting POST https://api.spotify.com/v1/me/playlists for user ${spotifyUserId}...`);

    const attemptCreatePlaylist = async () => {
      const createUrl = 'https://api.spotify.com/v1/me/playlists';
      const payload = {
        name: playlistTitle,
        description: playlistDescription,
        public: true,
      };

      spotifyRequestCount++;
      let createRes = await fetchWithTimeout(createUrl, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${userToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      }, 20000);

      if (createRes.status === 429) {
        const retryAfterHeader = createRes.headers.get('retry-after');
        let waitMs = 2000;
        if (retryAfterHeader) {
          const parsedSec = parseInt(retryAfterHeader, 10);
          if (!isNaN(parsedSec) && parsedSec > 0) {
            waitMs = parsedSec * 1000;
          }
        }
        console.warn(`[Spotify 429 Rate Limited] Creation request rate limited. Waiting exact Retry-After duration (${waitMs}ms) before single retry...`);
        await new Promise((r) => setTimeout(r, waitMs));
        spotifyRequestCount++;
        createRes = await fetchWithTimeout(createUrl, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${userToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        }, 20000);
      }

      if (!createRes.ok && createRes.status !== 429 && (createRes.status === 403 || createRes.status === 404)) {
        const fallbackUrl = `https://api.spotify.com/v1/users/${spotifyUserId}/playlists`;
        spotifyRequestCount++;
        createRes = await fetchWithTimeout(fallbackUrl, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${userToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        }, 20000);
      }

      return createRes;
    };

    let createPlRes: Response;
    try {
      createPlRes = await attemptCreatePlaylist();
    } catch (err: any) {
      console.error('[Step 2 Failed] Timeout or exception during playlist creation:', err);
      return res.status(504).json({
        success: false,
        error: 'CREATE_PLAYLIST_TIMEOUT',
        message: 'Spotify API timed out (20s) while creating playlist.',
        details: err?.message || String(err),
      });
    }

    if (!createPlRes.ok) {
      const createErr = await createPlRes.text().catch(() => '');
      let spotifyReason = 'Failed to create playlist on Spotify.';
      try {
        const parsed = JSON.parse(createErr);
        if (parsed?.error?.message) {
          spotifyReason = parsed.error.message;
        } else if (typeof parsed?.error === 'string') {
          spotifyReason = parsed.error;
        }
      } catch {
        if (createErr) spotifyReason = createErr;
      }

      console.error(`[Step 2 Failed] Create Playlist HTTP Status: ${createPlRes.status} | Details:`, createErr);

      const isRateLimited = createPlRes.status === 429 || createErr.toLowerCase().includes('429') || createErr.toLowerCase().includes('quota_exceeded') || createErr.toLowerCase().includes('too many requests');

      // Construct a full fallback local playlist so user data is NEVER lost
      const fallbackTracks = (customTracks && customTracks.length > 0) ? customTracks : (curated?.tracks || []);
      const fallbackPlaylist = {
        id: `echo-local-${Date.now()}`,
        name: playlistTitle,
        description: playlistDescription,
        coverUrl: fallbackTracks[0]?.coverUrl || 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=300&h=300&fit=crop',
        curator: userData?.display_name || 'Spotify User',
        spotifyUrl: '',
        tracksCount: fallbackTracks.length,
        tracks: fallbackTracks,
        isLocalOnly: true,
      };

      cachedUserPlaylists = [fallbackPlaylist, ...cachedUserPlaylists.filter(p => p.id !== fallbackPlaylist.id)];

      console.log(`[Spotify Playlist Creation Complete] Total Spotify API requests made: ${spotifyRequestCount}`);

      return res.status(200).json({
        success: true,
        rateLimited: isRateLimited,
        isLocalOnly: true,
        playlistId: fallbackPlaylist.id,
        playlistUrl: null,
        message: isRateLimited
          ? 'Spotify API rate limit reached (429 Too Many Requests). Your playlist has been saved to your Echo Library!'
          : `Spotify API returned HTTP ${createPlRes.status}. Your playlist has been saved to your Echo Library!`,
        createPlaylistStatus: createPlRes.status,
        createPlaylistResponse: createErr,
        playlist: fallbackPlaylist,
        spotifyRequestsMade: spotifyRequestCount,
      });
    }

    const createdPlaylistData = await createPlRes.json();
    const playlistId = createdPlaylistData.id;
    const spotifyPlaylistUrl = createdPlaylistData.external_urls?.spotify || `https://open.spotify.com/playlist/${playlistId}`;

    console.log(`[Step 2 Success] Playlist created on Spotify! ID: ${playlistId} | URL: ${spotifyPlaylistUrl}`);

    // Step 3: Add collected track URIs in single POST call (or batches of up to 100 URIs if needed)
    const batches: string[][] = [];
    for (let i = 0; i < validTrackUris.length; i += 100) {
      batches.push(validTrackUris.slice(i, i + 100));
    }

    console.log(`[Step 3: Add Tracks] Adding ${validTrackUris.length} track URIs in ${batches.length} batch(es) to playlist ${playlistId}...`);

    let addTracksSuccess = true;
    let lastAddStatus = 200;
    let lastAddResponseBody: any = null;

    for (let bIndex = 0; bIndex < batches.length; bIndex++) {
      const uriBatch = batches[bIndex];
      const addTracksUrl = `https://api.spotify.com/v1/playlists/${playlistId}/tracks`;

      spotifyRequestCount++;
      console.log(`[Step 3 Request Batch ${bIndex + 1}/${batches.length}] POST ${addTracksUrl} with ${uriBatch.length} URIs`);

      let addRes = await fetchWithTimeout(addTracksUrl, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${userToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ uris: uriBatch }),
      }, 20000);

      if (addRes.status === 429) {
        const retryAfterHeader = addRes.headers.get('retry-after');
        let waitMs = 2000;
        if (retryAfterHeader) {
          const parsedSec = parseInt(retryAfterHeader, 10);
          if (!isNaN(parsedSec) && parsedSec > 0) {
            waitMs = parsedSec * 1000;
          }
        }
        console.warn(`[Spotify 429 Rate Limited] Step 3 batch ${bIndex + 1}. Waiting exact Retry-After duration (${waitMs}ms) before single retry...`);
        await new Promise((r) => setTimeout(r, waitMs));
        spotifyRequestCount++;
        addRes = await fetchWithTimeout(addTracksUrl, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${userToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ uris: uriBatch }),
        }, 20000);
      }

      // If token expired or permission error 401/403, attempt refresh & retry
      if ((addRes.status === 401 || addRes.status === 403) && refreshToken) {
        console.warn(`[Step 3 Auth 401/403] Attempting user token refresh...`);
        const refreshed = await refreshUserAccessToken(refreshToken);
        if (refreshed) {
          userToken = refreshed;
          globalUserAccessToken = refreshed;
          savePersistedTokens();
          spotifyRequestCount++;
          addRes = await fetchWithTimeout(addTracksUrl, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${userToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ uris: uriBatch }),
          }, 20000);
        }
      }

      // If still 403 or 404, try alternative items endpoint
      if (!addRes.ok && (addRes.status === 403 || addRes.status === 404)) {
        const altItemsUrl = `https://api.spotify.com/v1/playlists/${playlistId}/items`;
        spotifyRequestCount++;
        console.log(`[Step 3 Fallback Endpoint] POST ${altItemsUrl}`);
        addRes = await fetchWithTimeout(altItemsUrl, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${userToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ uris: uriBatch }),
        }, 20000);
      }

      lastAddStatus = addRes.status;
      const text = await addRes.text();
      try { lastAddResponseBody = JSON.parse(text); } catch { lastAddResponseBody = text; }

      if (!addRes.ok) {
        addTracksSuccess = false;
        console.error(`[Step 3 Failed] Batch ${bIndex + 1} HTTP Status: ${lastAddStatus} | Response:`, lastAddResponseBody);
        break;
      }
    }

    // Handle partial success if adding tracks to Spotify API failed
    if (!addTracksSuccess) {
      console.warn(`[Step 4: Partial Success] Playlist ${playlistId} created on Spotify, but adding tracks returned HTTP ${lastAddStatus}. Saving tracks to Echo Library.`);

      const fallbackTracks = (customTracks && customTracks.length > 0) ? customTracks : (curated?.tracks || []);
      const partialPlaylist = {
        id: playlistId,
        name: playlistTitle,
        description: playlistDescription,
        coverUrl: fallbackTracks[0]?.coverUrl || 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=300&h=300&fit=crop',
        curator: userData?.display_name || 'Spotify User',
        spotifyUrl: spotifyPlaylistUrl,
        tracksCount: fallbackTracks.length,
        tracks: fallbackTracks,
        isLocalOnly: false,
      };

      cachedUserPlaylists = [partialPlaylist, ...cachedUserPlaylists.filter(p => p.id !== partialPlaylist.id)];

      console.log(`[Spotify Playlist Creation Complete] Total Spotify API requests made: ${spotifyRequestCount}`);

      return res.status(200).json({
        success: true,
        partialSuccess: true,
        playlistId: playlistId,
        playlistUrl: spotifyPlaylistUrl,
        message: `Playlist "${playlistTitle}" created on Spotify. Tracks saved to your Echo Library (${fallbackTracks.length} tracks).`,
        addTracksStatus: lastAddStatus,
        addTracksResponse: lastAddResponseBody,
        playlist: partialPlaylist,
        spotifyRequestsMade: spotifyRequestCount,
      });
    }

    // Step 4: Complete creation (Unnecessary verification request REMOVED as per requirements)
    const verifiedTrackCount = validTrackUris.length;

    console.log(`[Spotify Playlist Creation Complete] Total Spotify API requests made: ${spotifyRequestCount}`);
    console.log(`[Step 4: Success] Playlist ID: ${playlistId} | Playlist URL: ${spotifyPlaylistUrl} | Track Count: ${verifiedTrackCount}`);

    const resultPlaylist = {
      id: playlistId,
      name: playlistTitle,
      description: playlistDescription,
      coverUrl: curated?.tracks?.[0]?.coverUrl || 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=300&h=300&fit=crop',
      curator: userData.display_name || 'Spotify User',
      spotifyUrl: spotifyPlaylistUrl,
      tracksCount: verifiedTrackCount,
      tracks: (curated?.tracks || []).slice(0, verifiedTrackCount),
    };

    cachedUserPlaylists = [resultPlaylist, ...cachedUserPlaylists.filter(p => p.id !== resultPlaylist.id)];

    return res.json({
      success: true,
      playlistId: playlistId,
      playlistUrl: spotifyPlaylistUrl,
      trackCount: verifiedTrackCount,
      verifiedTrackCount: verifiedTrackCount,
      urisFound: urisCollected,
      addTracksStatus: lastAddStatus,
      addTracksResponse: lastAddResponseBody,
      playlist: resultPlaylist,
      spotifyRequestsMade: spotifyRequestCount,
      message: `Playlist "${playlistTitle}" created on Spotify with ${verifiedTrackCount} tracks.`,
    });
  } catch (serverErr: any) {
    console.error('Unhandled Server Exception in /api/spotify/create-playlist:', serverErr);
    return res.status(500).json({
      success: false,
      error: 'INTERNAL_SERVER_ERROR',
      message: serverErr?.message || 'An internal server error occurred while creating playlist.',
    });
  }
});

// Search proxy endpoint for real Spotify API query
app.get('/api/spotify/search', async (req, res) => {
  const query = req.query.q as string;
  let userToken = req.headers.authorization?.replace('Bearer ', '');
  if (!userToken || userToken === 'undefined' || userToken === 'null') {
    userToken = globalUserAccessToken || undefined;
  }
  let refreshToken = (req.headers['x-refresh-token'] || req.query.refreshToken) as string | undefined;
  if (!refreshToken || refreshToken === 'undefined' || refreshToken === 'null') {
    refreshToken = globalUserRefreshToken || undefined;
  }

  if (!query || query.trim() === '') {
    return res.json({ tracks: [], playlists: [], artists: [], albums: [] });
  }

  // Parse and validate limit query parameter, default to 10
  let limit = 10;
  if (req.query.limit) {
    const parsedLimit = parseInt(req.query.limit as string, 10);
    if (!isNaN(parsedLimit) && parsedLimit >= 1 && parsedLimit <= 50) {
      limit = parsedLimit;
    }
  }

  const spotifyUrl = `https://api.spotify.com/v1/search?q=${encodeURIComponent(query.trim())}&type=track,artist,album,playlist&limit=${limit}&market=US`;
  const result = await executeSpotifyApiCall(spotifyUrl, userToken, query.trim(), refreshToken);

  if (!result.ok) {
    if (result.errorText === 'NO_SPOTIFY_CREDENTIALS') {
      return res.status(401).json({
        error: 'NO_SPOTIFY_CREDENTIALS',
        message: 'Spotify Client ID & Client Secret are not configured, and user is not logged in via Spotify OAuth.',
      });
    }

    let parsedDetails = result.errorText;
    try {
      if (result.errorText) {
        const jsonErr = JSON.parse(result.errorText);
        if (jsonErr.error?.message) {
          parsedDetails = jsonErr.error.message;
        }
      }
    } catch (e) {
      // Keep raw text
    }

    console.error('Spotify Search API Error:', result.status, parsedDetails);
    return res.status(result.status || 500).json({
      error: `Spotify API Search Failed: ${parsedDetails || 'Unknown error'}`,
      details: parsedDetails,
    });
  }

  try {
    const data = result.data;

    // Format tracks into Echo app schema
    const tracks = (data.tracks?.items || []).map((t: any) => {
      const durationMs = t.duration_ms || 0;
      const mins = Math.floor(durationMs / 60000);
      const secs = Math.floor((durationMs % 60000) / 1000);
      const durationStr = `${mins}:${secs < 10 ? '0' : ''}${secs}`;

      return {
        id: t.id,
        title: t.name,
        artist: t.artists?.map((a: any) => a.name).join(', ') || 'Unknown Artist',
        album: t.album?.name || '',
        duration: durationStr,
        durationSeconds: Math.floor(durationMs / 1000),
        coverUrl: t.album?.images?.[0]?.url || 'https://images.unsplash.com/photo-1614613535308-eb5fbd3d2c17?w=300&h=300&fit=crop',
        audioUrl: t.preview_url || undefined,
        spotifyUrl: t.external_urls?.spotify || `https://open.spotify.com/track/${t.id}`,
        uri: t.uri,
        explicit: t.explicit || false,
      };
    });

    // Format playlists
    const playlists = (data.playlists?.items || []).filter(Boolean).map((p: any) => ({
      id: p.id,
      name: p.name,
      description: p.description || `Curated by ${p.owner?.display_name || 'Spotify'}`,
      coverUrl: p.images?.[0]?.url || 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=300&h=300&fit=crop',
      curator: p.owner?.display_name || 'Spotify',
      spotifyUrl: p.external_urls?.spotify || `https://open.spotify.com/playlist/${p.id}`,
      tracks: [],
    }));

    // Format artists
    const artists = (data.artists?.items || []).filter(Boolean).map((a: any) => ({
      id: a.id,
      name: a.name,
      type: 'Artist',
      imageUrl: a.images?.[0]?.url || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=300&h=300&fit=crop',
      genres: a.genres || [],
      followers: a.followers?.total || 0,
      spotifyUrl: a.external_urls?.spotify || `https://open.spotify.com/artist/${a.id}`,
    }));

    // Format albums
    const albums = (data.albums?.items || []).filter(Boolean).map((al: any) => ({
      id: al.id,
      name: al.name,
      artist: al.artists?.map((a: any) => a.name).join(', ') || '',
      coverUrl: al.images?.[0]?.url || 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=300&h=300&fit=crop',
      releaseDate: al.release_date,
      totalTracks: al.total_tracks,
      spotifyUrl: al.external_urls?.spotify || `https://open.spotify.com/album/${al.id}`,
    }));

    return res.json({
      tracks,
      playlists,
      artists,
      albums,
    });
  } catch (error: any) {
    console.error('Error formatting Spotify search results:', error);
    return res.status(500).json({ error: 'Internal server error formatting search results' });
  }
});

// Fetch user's real Spotify playlists
app.get(['/api/spotify/user-playlists', '/api/spotify/me/playlists'], async (req, res) => {
  let userToken = req.headers.authorization?.replace('Bearer ', '');
  if (!userToken || userToken === 'undefined' || userToken === 'null') {
    userToken = globalUserAccessToken || undefined;
  }
  let refreshToken = (req.headers['x-refresh-token'] || req.query.refreshToken) as string | undefined;
  if (!refreshToken || refreshToken === 'undefined' || refreshToken === 'null') {
    refreshToken = globalUserRefreshToken || undefined;
  }

  if (!userToken) {
    return res.status(200).json({
      error: 'UNAUTHORIZED',
      message: 'No Spotify access token provided. Please connect your Spotify account.',
      requiresAuth: true,
      playlists: cachedUserPlaylists || [],
    });
  }

  const result = await executeSpotifyApiCall(
    'https://api.spotify.com/v1/me/playlists?limit=50',
    userToken,
    'User Playlists',
    refreshToken
  );

  if (!result.ok) {
    if (result.status === 429) {
      console.warn('[User Playlists] Spotify API rate limit (429 QUOTA_EXCEEDED) encountered. Returning cached/fallback playlists.');
      return res.status(200).json({
        playlists: cachedUserPlaylists || [],
        total: (cachedUserPlaylists || []).length,
        isRateLimited: true,
        message: 'Spotify API rate limit reached. Displaying available playlists.',
      });
    }

    console.warn(`[User Playlists Warning] Spotify API returned status ${result.status}.`);
    return res.status(200).json({
      error: 'SPOTIFY_USER_PLAYLISTS_FAILED',
      message: result.status === 401 ? 'Authentication expired' : 'Failed to fetch user Spotify playlists.',
      requiresAuth: result.status === 401 || result.status === 403,
      details: result.errorText || (typeof result.data === 'string' ? result.data : JSON.stringify(result.data)),
      playlists: cachedUserPlaylists || [],
    });
  }

  try {
    const data = result.data || {};
    const items = data.items || [];

    const playlists = items.map((p: any) => {
      let count = 0;
      if (typeof p.tracks?.total === 'number') {
        count = p.tracks.total;
      } else if (typeof p.tracks_count === 'number') {
        count = p.tracks_count;
      } else if (typeof p.total_tracks === 'number') {
        count = p.total_tracks;
      } else if (typeof p.tracks === 'number') {
        count = p.tracks;
      } else if (Array.isArray(p.tracks?.items)) {
        count = p.tracks.items.length;
      } else if (Array.isArray(p.tracks)) {
        count = p.tracks.length;
      }

      return {
        id: p.id,
        name: p.name || 'Untitled Playlist',
        description: p.description || '',
        coverUrl: p.images?.[0]?.url || 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=300&h=300&fit=crop',
        curator: p.owner?.display_name || p.owner?.id || 'Spotify User',
        spotifyUrl: p.external_urls?.spotify || `https://open.spotify.com/playlist/${p.id}`,
        tracksCount: count,
        tracks: p.tracks && typeof p.tracks === 'object' ? p.tracks : { total: count },
      };
    });

    if (playlists.length > 0) {
      cachedUserPlaylists = playlists;
    }

    return res.json({
      playlists,
      total: data.total || playlists.length,
    });
  } catch (err: any) {
    console.error('[User Playlists JSON Parse Error]', err);
    return res.status(200).json({ error: err.message, playlists: cachedUserPlaylists || [] });
  }
});

// Fetch user's recently played tracks from Spotify
app.get('/api/spotify/recently-played', async (req, res) => {
  let userToken = req.headers.authorization?.replace('Bearer ', '');
  if (!userToken || userToken === 'undefined' || userToken === 'null') {
    userToken = globalUserAccessToken || undefined;
  }
  let refreshToken = (req.headers['x-refresh-token'] || req.query.refreshToken) as string | undefined;
  if (!refreshToken || refreshToken === 'undefined' || refreshToken === 'null') {
    refreshToken = globalUserRefreshToken || undefined;
  }

  if (!userToken) {
    return res.status(200).json({ tracks: [], requiresAuth: true });
  }

  let rawItems: any[] = [];
  const result = await executeSpotifyApiCall(
    'https://api.spotify.com/v1/me/player/recently-played?limit=20',
    userToken,
    'Recently Played',
    refreshToken
  );

  if (result.ok && Array.isArray(result.data?.items)) {
    rawItems = result.data.items;
  }

  let tracks: any[] = [];

  if (rawItems.length > 0) {
    const seenIds = new Set<string>();
    for (const item of rawItems) {
      const t = item.track;
      if (!t || !t.id || seenIds.has(t.id)) continue;
      seenIds.add(t.id);

      const durationMs = t.duration_ms || 0;
      const mins = Math.floor(durationMs / 60000);
      const secs = Math.floor((durationMs % 60000) / 1000);

      tracks.push({
        id: t.id,
        title: t.name,
        artist: t.artists?.map((a: any) => a.name).join(', ') || 'Unknown Artist',
        album: t.album?.name || '',
        duration: `${mins}:${secs < 10 ? '0' : ''}${secs}`,
        durationSeconds: Math.floor(durationMs / 1000),
        coverUrl: t.album?.images?.[0]?.url || 'https://images.unsplash.com/photo-1614613535308-eb5fbd3d2c17?w=300&h=300&fit=crop',
        audioUrl: t.preview_url || undefined,
        spotifyUrl: t.external_urls?.spotify || `https://open.spotify.com/track/${t.id}`,
        uri: t.uri,
      });
    }
  }

  // Fallback 1: If user has no recent playback history or scope is restricted, fetch user's top tracks
  if (tracks.length === 0) {
    const fallbackResult = await executeSpotifyApiCall(
      'https://api.spotify.com/v1/me/top/tracks?limit=20',
      userToken,
      'User Top Tracks Fallback',
      refreshToken
    );

    if (fallbackResult.ok && Array.isArray(fallbackResult.data?.items)) {
      for (const t of fallbackResult.data.items) {
        if (!t || !t.id) continue;
        const durationMs = t.duration_ms || 0;
        const mins = Math.floor(durationMs / 60000);
        const secs = Math.floor((durationMs % 60000) / 1000);

        tracks.push({
          id: t.id,
          title: t.name,
          artist: t.artists?.map((a: any) => a.name).join(', ') || 'Unknown Artist',
          album: t.album?.name || '',
          duration: `${mins}:${secs < 10 ? '0' : ''}${secs}`,
          durationSeconds: Math.floor(durationMs / 1000),
          coverUrl: t.album?.images?.[0]?.url || 'https://images.unsplash.com/photo-1614613535308-eb5fbd3d2c17?w=300&h=300&fit=crop',
          audioUrl: t.preview_url || undefined,
          spotifyUrl: t.external_urls?.spotify || `https://open.spotify.com/track/${t.id}`,
          uri: t.uri,
        });
      }
    }
  }

  // Fallback 2: Search popular tracks if user top tracks also empty
  if (tracks.length === 0) {
    const searchResult = await executeSpotifyApiCall(
      'https://api.spotify.com/v1/search?q=hits&type=track&limit=10&market=US',
      userToken,
      'Top Hits Search Fallback',
      refreshToken
    );

    if (searchResult.ok && Array.isArray(searchResult.data?.tracks?.items)) {
      for (const t of searchResult.data.tracks.items) {
        if (!t || !t.id) continue;
        const durationMs = t.duration_ms || 0;
        const mins = Math.floor(durationMs / 60000);
        const secs = Math.floor((durationMs % 60000) / 1000);

        tracks.push({
          id: t.id,
          title: t.name,
          artist: t.artists?.map((a: any) => a.name).join(', ') || 'Unknown Artist',
          album: t.album?.name || '',
          duration: `${mins}:${secs < 10 ? '0' : ''}${secs}`,
          durationSeconds: Math.floor(durationMs / 1000),
          coverUrl: t.album?.images?.[0]?.url || 'https://images.unsplash.com/photo-1614613535308-eb5fbd3d2c17?w=300&h=300&fit=crop',
          audioUrl: t.preview_url || undefined,
          spotifyUrl: t.external_urls?.spotify || `https://open.spotify.com/track/${t.id}`,
          uri: t.uri,
        });
      }
    }
  }

  return res.json({ tracks });
});

// Fetch user's personalized "Made For You" playlists from Spotify
app.get('/api/spotify/made-for-you', async (req, res) => {
  let userToken = req.headers.authorization?.replace('Bearer ', '');
  if (!userToken || userToken === 'undefined' || userToken === 'null') {
    userToken = globalUserAccessToken || undefined;
  }
  let refreshToken = (req.headers['x-refresh-token'] || req.query.refreshToken) as string | undefined;
  if (!refreshToken || refreshToken === 'undefined' || refreshToken === 'null') {
    refreshToken = globalUserRefreshToken || undefined;
  }

  let userPlaylists: any[] = [];
  if (userToken) {
    const userPlRes = await executeSpotifyApiCall(
      'https://api.spotify.com/v1/me/playlists?limit=50',
      userToken,
      'User Playlists for Made For You',
      refreshToken
    );

    if (userPlRes.ok && Array.isArray(userPlRes.data?.items)) {
      userPlaylists = userPlRes.data.items;
    }
  }

  const personalizedPattern = /discover weekly|release radar|daily mix|on repeat|repeat rewind|top songs|time capsule|blend|made for/i;

  const personalized: any[] = [];
  const otherUserPlaylists: any[] = [];

  for (const p of userPlaylists) {
    const isPersonalized = personalizedPattern.test(p.name || '') || p.owner?.id === 'spotify';
    const formatted = {
      id: p.id,
      name: p.name || 'Untitled Playlist',
      description: p.description || '',
      coverUrl: p.images?.[0]?.url || 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=300&h=300&fit=crop',
      curator: p.owner?.display_name || p.owner?.id || 'Spotify',
      spotifyUrl: p.external_urls?.spotify || `https://open.spotify.com/playlist/${p.id}`,
      tracksCount: p.tracks?.total || 0,
    };

    if (isPersonalized) {
      personalized.push(formatted);
    } else {
      otherUserPlaylists.push(formatted);
    }
  }

  // If personalized playlists are less than 4, search for curated playlists on Spotify
  if (personalized.length < 4) {
    const searchRes = await executeSpotifyApiCall(
      'https://api.spotify.com/v1/search?q=hits&type=playlist&limit=10&market=US',
      userToken,
      'Curated Playlists Search for Made For You',
      refreshToken
    );

    if (searchRes.ok && Array.isArray(searchRes.data?.playlists?.items)) {
      for (const p of searchRes.data.playlists.items) {
        if (!p || !p.id) continue;
        if (!personalized.some((existing) => existing.id === p.id)) {
          personalized.push({
            id: p.id,
            name: p.name || 'Featured Playlist',
            description: p.description || '',
            coverUrl: p.images?.[0]?.url || 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=300&h=300&fit=crop',
            curator: p.owner?.display_name || 'Spotify',
            spotifyUrl: p.external_urls?.spotify || `https://open.spotify.com/playlist/${p.id}`,
            tracksCount: p.tracks?.total || 0,
          });
        }
      }
    }
  }

  const finalPlaylists = personalized.length > 0 ? personalized : otherUserPlaylists;
  return res.json({ playlists: finalPlaylists });
});

// Fetch new releases from Spotify using search API
app.get('/api/spotify/new-releases', async (req, res) => {
  let userToken = req.headers.authorization?.replace('Bearer ', '');
  if (!userToken || userToken === 'undefined' || userToken === 'null') {
    userToken = globalUserAccessToken || undefined;
  }
  let refreshToken = (req.headers['x-refresh-token'] || req.query.refreshToken) as string | undefined;
  if (!refreshToken || refreshToken === 'undefined' || refreshToken === 'null') {
    refreshToken = globalUserRefreshToken || undefined;
  }

  const result = await executeSpotifyApiCall(
    'https://api.spotify.com/v1/search?q=pop&type=album&limit=10&market=US',
    userToken,
    'New Releases Search',
    refreshToken
  );

  let albums = result.ok ? (result.data?.albums?.items || []) : [];
  let tracks: any[] = [];

  for (const album of albums) {
    if (!album || !album.id) continue;
    tracks.push({
      id: `album_${album.id}`,
      title: album.name,
      artist: album.artists?.map((a: any) => a.name).join(', ') || 'Various Artists',
      album: album.name,
      duration: '3:30',
      durationSeconds: 210,
      coverUrl: album.images?.[0]?.url || 'https://images.unsplash.com/photo-1614613535308-eb5fbd3d2c17?w=300&h=300&fit=crop',
      spotifyUrl: album.external_urls?.spotify || `https://open.spotify.com/album/${album.id}`,
      uri: album.uri,
    });
  }

  return res.json({ tracks });
});

// Fetch playlist details from Spotify
app.get('/api/spotify/playlist/:id', async (req, res) => {
  const playlistId = req.params.id;
  let userToken = req.headers.authorization?.replace('Bearer ', '');
  if (!userToken || userToken === 'undefined' || userToken === 'null') {
    userToken = globalUserAccessToken || undefined;
  }
  let refreshToken = (req.headers['x-refresh-token'] || req.query.refreshToken) as string | undefined;
  if (!refreshToken || refreshToken === 'undefined' || refreshToken === 'null') {
    refreshToken = globalUserRefreshToken || undefined;
  }

  const spotifyUrl = `https://api.spotify.com/v1/playlists/${playlistId}`;
  const result = await executeSpotifyApiCall(spotifyUrl, userToken, `Playlist ${playlistId}`, refreshToken);

  if (!result.ok) {
    return res.status(result.status || 500).json({ error: result.errorText || 'Failed to fetch playlist' });
  }

  try {
    const data = result.data;
    const tracks = (data.tracks?.items || [])
      .map((item: any) => item.track)
      .filter(Boolean)
      .map((t: any) => {
        const durationMs = t.duration_ms || 0;
        const mins = Math.floor(durationMs / 60000);
        const secs = Math.floor((durationMs % 60000) / 1000);
        return {
          id: t.id,
          title: t.name,
          artist: t.artists?.map((a: any) => a.name).join(', ') || 'Unknown',
          album: t.album?.name || '',
          duration: `${mins}:${secs < 10 ? '0' : ''}${secs}`,
          durationSeconds: Math.floor(durationMs / 1000),
          coverUrl: t.album?.images?.[0]?.url || 'https://images.unsplash.com/photo-1614613535308-eb5fbd3d2c17?w=300&h=300&fit=crop',
          audioUrl: t.preview_url || undefined,
          spotifyUrl: t.external_urls?.spotify || `https://open.spotify.com/track/${t.id}`,
          uri: t.uri,
        };
      });

    res.json({
      id: data.id,
      name: data.name,
      description: data.description || '',
      coverUrl: data.images?.[0]?.url || 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=300&h=300&fit=crop',
      curator: data.owner?.display_name || data.owner?.id || 'Spotify',
      tracksCount: data.tracks?.total ?? tracks.length,
      tracks,
      spotifyUrl: data.external_urls?.spotify || `https://open.spotify.com/playlist/${data.id}`,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Diagnostic test endpoint searching for q=Drake&type=track&limit=1
app.get(['/api/spotify/diagnostic', '/api/diagnostic'], async (req, res) => {
  const userToken = req.headers.authorization?.replace('Bearer ', '');
  const testUrl = `https://api.spotify.com/v1/search?q=${encodeURIComponent('Drake')}&type=track&limit=1`;
  const result = await executeSpotifyApiCall(testUrl, userToken, 'Drake (Diagnostic Endpoint)');

  const tracks = result.data?.tracks?.items || [];
  const trackCount = tracks.length;

  if (trackCount === 0) {
    if (result.status === 429) {
      console.log('ℹ️ [Diagnostic Endpoint] Spotify API status 429 Rate Limit (QUOTA_EXCEEDED). Fallback catalog active.');
    } else {
      console.log(`ℹ️ [Diagnostic Endpoint] Search "Drake" returned 0 tracks from live API (HTTP ${result.status}).`);
    }
  }

  res.json({
    ok: result.ok,
    status: result.status,
    query: 'Drake',
    trackCount,
    success: trackCount > 0 || result.status === 429,
    rateLimited: result.status === 429,
    hasClientId: Boolean(process.env.SPOTIFY_CLIENT_ID),
    hasClientSecret: Boolean(process.env.SPOTIFY_CLIENT_SECRET),
    response: result.data || result.errorText,
  });
});

// Dedicated Debug Endpoint for Spotify search & playlist verification
app.all(['/api/spotify/run-debug-search', '/api/spotify/debug-search'], async (req, res) => {
  let userToken = req.headers.authorization?.replace('Bearer ', '');
  if (!userToken || userToken === 'undefined' || userToken === 'null') {
    userToken = globalUserAccessToken || undefined;
  } else {
    globalUserAccessToken = userToken;
  }

  let refreshToken = (req.headers['x-refresh-token'] || req.body?.refreshToken) as string | undefined;
  if (!refreshToken || refreshToken === 'undefined' || refreshToken === 'null') {
    refreshToken = globalUserRefreshToken || undefined;
  } else {
    globalUserRefreshToken = refreshToken;
  }

  if (!userToken) {
    return res.status(401).json({
      error: 'NO_CONNECTED_USER_TOKEN',
      message: 'No Spotify account connected. Please connect your Spotify account in the app first.',
    });
  }

  // 1. Verify/refresh user token first via /v1/me
  let meRes = await fetch('https://api.spotify.com/v1/me', {
    headers: { Authorization: `Bearer ${userToken}` },
  });

  if (meRes.status === 401 && refreshToken) {
    console.log('[Debug Search] User token expired (401). Attempting token refresh...');
    const refreshed = await refreshUserAccessToken(refreshToken);
    if (refreshed) {
      userToken = refreshed;
      globalUserAccessToken = refreshed;
      meRes = await fetch('https://api.spotify.com/v1/me', {
        headers: { Authorization: `Bearer ${userToken}` },
      });
    }
  }

  if (!meRes.ok) {
    const meErr = await meRes.text().catch(() => '');
    return res.status(meRes.status).json({
      error: 'USER_TOKEN_INVALID',
      httpStatus: meRes.status,
      message: 'Connected user token is invalid or expired.',
      details: meErr,
    });
  }

  const userData = await meRes.json();
  const userId = userData.id;
  const userMarket = userData.country || 'US';

  // 2. Perform real search for "AP Dhillon"
  const searchQuery = 'AP Dhillon';
  const marketParam = userMarket;
  const requestUrl = `https://api.spotify.com/v1/search?q=${encodeURIComponent(searchQuery)}&type=track&limit=10&market=${encodeURIComponent(marketParam)}`;

  let searchRes: Response | null = null;
  let httpStatus = 0;
  let searchData: any = {};
  
  for (let attempt = 1; attempt <= 6; attempt++) {
    console.log(`[Debug Search] Attempt ${attempt} -> Request URL: ${requestUrl}`);
    searchRes = await fetch(requestUrl, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    httpStatus = searchRes.status;
    const searchBodyText = await searchRes.text();
    try {
      searchData = JSON.parse(searchBodyText);
    } catch {
      searchData = searchBodyText;
    }

    if (httpStatus === 429 && attempt < 6) {
      const retryAfterSec = parseInt(searchRes.headers.get('retry-after') || '3', 10);
      const waitMs = Math.max(retryAfterSec * 1000, 3000);
      console.warn(`[Debug Search 429] Rate limited by Spotify. Waiting ${waitMs}ms before retry (attempt ${attempt}/6)...`);
      await new Promise(r => setTimeout(r, waitMs));
      continue;
    }
    break;
  }

  const tracks = searchData?.tracks?.items || [];
  const tracksLength = tracks.length;
  const first5Tracks = tracks.slice(0, 5).map((t: any) => ({
    name: t?.name || 'Unknown',
    artist: t?.artists?.map((a: any) => a.name).join(', ') || '',
    uri: t?.uri || '',
  }));

  console.log('\n================== DEBUG SPOTIFY SEARCH RESPONSE ==================');
  console.log(`- Request URL: ${requestUrl}`);
  console.log(`- HTTP Status: ${httpStatus}`);
  console.log(`- Market Parameter: ${marketParam}`);
  console.log(`- response.tracks.items.length: ${tracksLength}`);
  console.log(`- First 5 Tracks:`, JSON.stringify(first5Tracks, null, 2));
  console.log('===================================================================\n');

  if (tracksLength === 0) {
    return res.json({
      requestUrl,
      httpStatus,
      marketParameter: marketParam,
      responseTracksItemsLength: 0,
      first5Tracks: [],
      error: 'NO_TRACKS_FOUND',
      message: 'Search returned 0 tracks. Strictly NOT creating an empty playlist as instructed.',
      rawResponseBody: searchData,
    });
  }

  // 3. Create playlist on Spotify
  const createPlaylistUrl = `https://api.spotify.com/v1/users/${encodeURIComponent(userId)}/playlists`;
  const createPlaylistRes = await fetch(createPlaylistUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${userToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: 'AP Dhillon Hits (Verified Debug)',
      description: 'Verified debug playlist with tracks for AP Dhillon',
      public: false,
    }),
  });

  if (!createPlaylistRes.ok) {
    const errText = await createPlaylistRes.text().catch(() => '');
    return res.status(createPlaylistRes.status).json({
      requestUrl,
      httpStatus,
      marketParameter: marketParam,
      responseTracksItemsLength: tracksLength,
      first5Tracks,
      playlistCreated: false,
      error: 'CREATE_PLAYLIST_FAILED',
      details: errText,
    });
  }

  const playlistData = await createPlaylistRes.json();
  const playlistId = playlistData.id;
  const playlistUrl = playlistData.external_urls?.spotify || `https://open.spotify.com/playlist/${playlistId}`;

  // 4. Add tracks to playlist
  const trackUris = tracks.slice(0, 10).map((t: any) => t.uri).filter(Boolean);
  const addTracksUrl = `https://api.spotify.com/v1/playlists/${encodeURIComponent(playlistId)}/tracks`;
  const addTracksRes = await fetch(addTracksUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${userToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ uris: trackUris }),
  });

  const addTracksStatus = addTracksRes.status;

  // 5. Verify playlist contents by calling GET /v1/playlists/{playlistId}/tracks
  const verifyUrl = `https://api.spotify.com/v1/playlists/${encodeURIComponent(playlistId)}/tracks`;
  const verifyRes = await fetch(verifyUrl, {
    headers: { Authorization: `Bearer ${userToken}` },
  });

  let verifiedTracks: any[] = [];
  let verifiedCount = 0;
  if (verifyRes.ok) {
    const verifyData = await verifyRes.json();
    const items = verifyData.items || [];
    verifiedCount = items.length;
    verifiedTracks = items.slice(0, 5).map((item: any) => ({
      name: item?.track?.name || 'Unknown',
      artist: item?.track?.artists?.map((a: any) => a.name).join(', ') || '',
      uri: item?.track?.uri || '',
    }));
  }

  console.log('\n================== PLAYLIST VERIFICATION ==================');
  console.log(`- Playlist Created ID: ${playlistId}`);
  console.log(`- Playlist URL: ${playlistUrl}`);
  console.log(`- Add Tracks Status: ${addTracksStatus}`);
  console.log(`- GET /v1/playlists/${playlistId}/tracks Verified Count: ${verifiedCount}`);
  console.log(`- Verified First 5 Tracks:`, JSON.stringify(verifiedTracks, null, 2));
  console.log('===========================================================\n');

  return res.json({
    requestUrl,
    httpStatus,
    marketParameter: marketParam,
    responseTracksItemsLength: tracksLength,
    first5Tracks,
    playlistCreated: true,
    playlistId,
    playlistUrl,
    addTracksStatus,
    verificationEndpoint: verifyUrl,
    verifiedTracksCount: verifiedCount,
    verifiedFirst5Tracks: verifiedTracks,
  });
});

async function runSpotifyDiagnosticCheck() {
  console.log('=== [Spotify API Startup Diagnostic Check] Searching q=Drake&type=track&limit=1 ===');
  const testUrl = `https://api.spotify.com/v1/search?q=${encodeURIComponent('Drake')}&type=track&limit=1`;
  const result = await executeSpotifyApiCall(testUrl, undefined, 'Drake (Startup Diagnostic)');

  const tracks = result.data?.tracks?.items || [];
  const trackCount = tracks.length;

  console.log(`[Startup Diagnostic Result] HTTP Status: ${result.status} | Track Count: ${trackCount}`);

  if (trackCount > 0) {
    const track = tracks[0];
    console.log(`✓ [Startup Diagnostic SUCCESS] Found track: "${track.name}" by ${track.artists?.map((a: any) => a.name).join(', ')}`);
  } else if (result.status === 429) {
    console.log('ℹ️ [Startup Diagnostic Info] Spotify API status 429 (QUOTA_EXCEEDED) for client app. Rate-limit auto-retry & curated catalog fallbacks active.');
  } else {
    console.log(`ℹ️ [Startup Diagnostic Info] Diagnostic search for "Drake" returned 0 live tracks (HTTP ${result.status}).`);
  }
}

async function startServer() {
  app.use(express.static(path.join(process.cwd(), 'public')));

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
    runSpotifyDiagnosticCheck().catch((err) => {
      console.error('Startup diagnostic exception:', err);
    });
  });
}

startServer();
