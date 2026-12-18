// Only public Convex deployment URL is allowed on the client.
// Never read or expose CONVEX_DEPLOY_KEY in frontend code.
declare const __PUBLIC_CONVEX_URL__: string | undefined;

export function getPublicConvexUrl(): string {
  const fromVite = import.meta.env.VITE_CONVEX_URL;
  if (typeof fromVite === 'string' && fromVite.trim().startsWith('https://')) {
    return fromVite.trim().replace(/\/$/, '');
  }
  if (
    typeof __PUBLIC_CONVEX_URL__ === 'string' &&
    __PUBLIC_CONVEX_URL__.trim().startsWith('https://')
  ) {
    return __PUBLIC_CONVEX_URL__.trim().replace(/\/$/, '');
  }
  return '';
}
