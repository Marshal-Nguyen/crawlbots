export const UserRole = {
  ADMIN: 'admin',
  RESEARCHER: 'researcher',
  VIEWER: 'viewer',
} as const;
export type UserRole = (typeof UserRole)[keyof typeof UserRole];

export const DataMode = {
  DEMO: 'demo',
  USER_ENTERED: 'user_entered',
  OBSERVED: 'observed',
  ESTIMATED: 'estimated',
  AI_INFERRED: 'ai_inferred',
  COMPANY_ACCOUNT: 'company_account',
} as const;
export type DataMode = (typeof DataMode)[keyof typeof DataMode];

export const EvidenceStatus = {
  UNVERIFIED: 'unverified',
  NEEDS_REVIEW: 'needs_review',
  VERIFIED: 'verified',
  DISPUTED: 'disputed',
} as const;
export type EvidenceStatus = (typeof EvidenceStatus)[keyof typeof EvidenceStatus];

export const ObservationStatus = {
  OBSERVED_ACTIVE: 'observed_active',
  OBSERVED_INACTIVE: 'observed_inactive',
  NOT_SEEN: 'not_seen',
  UNKNOWN: 'unknown',
  SOURCE_UNAVAILABLE: 'source_unavailable',
} as const;
export type ObservationStatus = (typeof ObservationStatus)[keyof typeof ObservationStatus];

export const ShopifyDetectionStatus = {
  CONFIRMED: 'confirmed',
  PROBABLE: 'probable',
  UNKNOWN: 'unknown',
  NOT_SHOPIFY: 'not_shopify',
} as const;
export type ShopifyDetectionStatus = (typeof ShopifyDetectionStatus)[keyof typeof ShopifyDetectionStatus];

export const JobState = {
  QUEUED: 'queued',
  RUNNING: 'running',
  PARTIAL: 'partial',
  SUCCEEDED: 'succeeded',
  RETRY_SCHEDULED: 'retry_scheduled',
  BLOCKED: 'blocked',
  FAILED: 'failed',
  CANCELLED: 'cancelled',
} as const;
export type JobState = (typeof JobState)[keyof typeof JobState];

export const ResearchWorkflowState = {
  DISCOVERED: 'discovered',
  RESEARCHING: 'researching',
  SOURCING: 'sourcing',
  PROPOSED: 'proposed',
  TESTING: 'testing',
  CONTINUE: 'continue',
  PAUSE: 'pause',
  REJECT: 'reject',
} as const;
export type ResearchWorkflowState = (typeof ResearchWorkflowState)[keyof typeof ResearchWorkflowState];

export const AdPlatform = {
  META: 'meta',
  TIKTOK: 'tiktok',
  GOOGLE: 'google',
  PINTEREST: 'pinterest',
  YOUTUBE: 'youtube',
  OTHER: 'other',
} as const;
export type AdPlatform = (typeof AdPlatform)[keyof typeof AdPlatform];

export const CreativeFormat = {
  IMAGE: 'image',
  VIDEO: 'video',
  CAROUSEL: 'carousel',
  TEXT: 'text',
} as const;
export type CreativeFormat = (typeof CreativeFormat)[keyof typeof CreativeFormat];

export const ConnectorStatus = {
  CONFIGURED: 'configured',
  REQUIRES_CONFIGURATION: 'requires_configuration',
  PENDING_APPROVAL: 'pending_approval',
  MANUAL_ONLY: 'manual_only',
  UNSUPPORTED: 'unsupported',
} as const;
export type ConnectorStatus = (typeof ConnectorStatus)[keyof typeof ConnectorStatus];

export const ReviewStatus = {
  UNREVIEWED: 'unreviewed',
  CONFIRMED: 'confirmed',
  REJECTED: 'rejected',
} as const;
export type ReviewStatus = (typeof ReviewStatus)[keyof typeof ReviewStatus];

export const RankSignalType = {
  WINNING: 'winning',
  EARLY_TREND: 'early_trend',
  EVERGREEN: 'evergreen',
  WATCHLIST: 'watchlist',
  UNTRACKED: 'untracked',
} as const;
export type RankSignalType = (typeof RankSignalType)[keyof typeof RankSignalType];

export const RankScope = {
  SHOP: 'shop',
  NICHE: 'niche',
  CATEGORY: 'category',
  PLATFORM: 'platform',
} as const;
export type RankScope = (typeof RankScope)[keyof typeof RankScope];
