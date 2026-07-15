// SETUP: copy this file to `environment.ts` and `environment.prod.ts`
// (set `production: true` in the prod one), then fill in your own Mapbox
// access token. The real environment.ts / environment.prod.ts are git-ignored
// so tokens never land in the repo.
export const environment = {
  production: false,
  apiUrl: 'http://localhost:8766',
  appVersion: 'v1',
  USERDATA_KEY: 'microspot_auth',
  clientName: 'microspot',
  mapbox: {
    accessToken: 'YOUR_MAPBOX_ACCESS_TOKEN',
    styleUrl: 'mapbox://styles/your-account/your-style-id',
  },
  webSocketApiUrl: '',
  authWebSocketApiUrl: '',
  streamSocketsUrl: '',
  ptzSocket: '',
  robotSocket: '',
  googleMapKey: '',
};
