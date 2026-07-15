// libs/micropolis/src/lib/modules/shared-module/models/interfaces/i-api-service-config.interface.ts
export interface IApiServiceConfig {
  apiUrl: string;
  appVersion: string;
  USERDATA_KEY: string;
  MapBoxToken?: string;
  MapBoxStyle?: string;
  clientName?: string;
  webSocketApiUrl?: string;
  authWebSocketApiUrl?: string;
  streamSocketsUrl?: string;
  ptzSocket?: string;
  robotSocket?: string;
  GoogleMapKey?: string;
}
