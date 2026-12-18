import { ConvexReactClient } from 'convex/react';
import { getPublicConvexUrl } from '../config/convex';

const convexUrl = getPublicConvexUrl();

export const convexConfigured = Boolean(convexUrl);

export const convexClient: ConvexReactClient | null = convexUrl
  ? new ConvexReactClient(convexUrl)
  : null;
