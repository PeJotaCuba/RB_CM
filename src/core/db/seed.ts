import { remoteRestoreDefaultCatalog } from '../services/workspaceDataStore';

export async function restoreDefaultCatalog(onlyMissing = true): Promise<number> {
  return remoteRestoreDefaultCatalog(onlyMissing);
}
