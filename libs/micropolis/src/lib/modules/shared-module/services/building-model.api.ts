// Shared DB accessors for building 3D models (Amjad 2026-07-16): the yellow
// models are DB-driven — any edit to a stored model must show identically in
// the dashboard AND the home map, so both apps go through this ONE api.
// Framework-free plain functions (usable from services and controllers).
import { BuildingModelDoc } from '../models/geo.model';

/** the stored model for one building — null when never generated (404). */
export async function fetchBuildingModel(
  gId: string | number
): Promise<(BuildingModelDoc & { source: string }) | null> {
  try {
    const r = await fetch('/api/v1/geo/buildings/' + gId + '/model');
    if (!r.ok) return null;
    const d = (await r.json()) as {
      geometry: string;
      topHeight?: number;
      baseHeight?: number;
      source?: string;
    };
    return {
      geometry: JSON.parse(d.geometry) as GeoJSON.FeatureCollection,
      topHeight: d.topHeight || 0,
      baseHeight: d.baseHeight || 0,
      source: d.source || 'auto',
    };
  } catch {
    return null;
  }
}

/** upsert a building's auto-generated model (the server refuses to
 *  overwrite an uploaded one — the download/edit/re-upload flow). */
export async function saveBuildingModel(
  gId: string | number,
  model: BuildingModelDoc
): Promise<void> {
  try {
    await fetch('/api/v1/geo/buildings/' + gId + '/model', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        geometry: JSON.stringify(model.geometry),
        topHeight: model.topHeight,
        baseHeight: model.baseHeight,
      }),
    });
  } catch {
    /* offline — the next selection retries */
  }
}

/** save a user-DESIGNED model (source=upload): the server keeps it and never
 *  lets auto extraction overwrite it (Amjad 2026-07-17: import flow). Throws
 *  on failure so the UI can tell the user it did not save. */
export async function uploadBuildingModel(
  gId: string | number,
  model: BuildingModelDoc
): Promise<void> {
  const r = await fetch(
    '/api/v1/geo/buildings/' + gId + '/model?source=upload',
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        geometry: JSON.stringify(model.geometry),
        topHeight: model.topHeight,
        baseHeight: model.baseHeight,
      }),
    }
  );
  if (!r.ok) throw new Error('upload failed: HTTP ' + r.status);
}
