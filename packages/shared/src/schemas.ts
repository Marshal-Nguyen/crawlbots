import { z } from 'zod';
import {
  UserRole,
  ObservationStatus,
  ShopifyDetectionStatus,
  JobState,
  ResearchWorkflowState,
  AdPlatform,
  CreativeFormat,
  ConnectorStatus,
} from './enums';

export const UserSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  name: z.string().min(1),
  role: z.enum([UserRole.ADMIN, UserRole.RESEARCHER, UserRole.VIEWER]),
  createdAt: z.string().datetime(),
});
export type User = z.infer<typeof UserSchema>;

export const WorkspaceSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1, 'Tên workspace không được trống'),
  objective: z.string().optional(),
  industry: z.string().default('General E-commerce'),
  targetMarket: z.string().length(2).default('US'),
  reportingCurrency: z.string().default('USD'),
  leadOwner: z.string().optional(),
  tags: z.array(z.string()).default([]),
  createdAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
});
export type Workspace = z.infer<typeof WorkspaceSchema>;

export const StoreSchema = z.object({
  id: z.string().uuid(),
  workspaceId: z.string().uuid(),
  competitorId: z.string().uuid().optional(),
  name: z.string().min(1),
  domain: z.string().min(1),
  url: z.string().url(),
  shopifyStatus: z.enum([
    ShopifyDetectionStatus.CONFIRMED,
    ShopifyDetectionStatus.PROBABLE,
    ShopifyDetectionStatus.UNKNOWN,
    ShopifyDetectionStatus.NOT_SHOPIFY,
  ]).default(ShopifyDetectionStatus.UNKNOWN),
  shopifyConfidence: z.number().min(0).max(1).default(0),
  shopifyEvidence: z.array(z.string()).default([]),
  targetMarkets: z.array(z.string()).default(['US']),
  currency: z.string().default('USD'),
  socialChannels: z.record(z.string()).default({}),
  notes: z.string().optional(),
  owner: z.string().optional(),
  tags: z.array(z.string()).default([]),
  isArchived: z.boolean().default(false),
  lastCollectedAt: z.string().datetime().nullable().optional(),
  createdAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
});
export type Store = z.infer<typeof StoreSchema>;

export const ProductVariantSchema = z.object({
  id: z.string().optional(),
  title: z.string(),
  sku: z.string().optional(),
  originalPrice: z.number().nullable().optional(),
  salePrice: z.number().nullable().optional(),
  currency: z.string(),
  isAvailable: z.boolean().default(true),
});
export type ProductVariant = z.infer<typeof ProductVariantSchema>;

export const ProductSchema = z.object({
  id: z.string().uuid(),
  workspaceId: z.string().uuid(),
  storeId: z.string().uuid().optional(),
  storeName: z.string().optional(),
  title: z.string().min(1),
  description: z.string().optional(),
  category: z.string().default('General'),
  brand: z.string().optional(),
  url: z.string().url(),
  canonicalUrl: z.string().optional(),
  imageUrl: z.string().url().optional(),
  additionalImages: z.array(z.string().url()).default([]),
  market: z.string().default('US'),
  currency: z.string().default('USD'),
  originalPrice: z.number().nullable().optional(),
  salePrice: z.number().nullable().optional(),
  offerText: z.string().optional(),
  shippingInfo: z.string().optional(),
  returnPolicy: z.string().optional(),
  reviewCount: z.number().default(0),
  reviewRating: z.number().min(0).max(5).default(0),
  reviewSummary: z.string().optional(),
  variants: z.array(ProductVariantSchema).default([]),
  completenessScore: z.number().min(0).max(100).default(0),
  workflowState: z.enum([
    ResearchWorkflowState.DISCOVERED,
    ResearchWorkflowState.RESEARCHING,
    ResearchWorkflowState.SOURCING,
    ResearchWorkflowState.PROPOSED,
    ResearchWorkflowState.TESTING,
    ResearchWorkflowState.CONTINUE,
    ResearchWorkflowState.PAUSE,
    ResearchWorkflowState.REJECT,
  ]).default(ResearchWorkflowState.DISCOVERED),
  groupId: z.string().uuid().nullable().optional(),
  isDemo: z.boolean().default(false),
  createdAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
});
export type Product = z.infer<typeof ProductSchema>;

export const AdSchema = z.object({
  id: z.string().uuid(),
  workspaceId: z.string().uuid(),
  storeId: z.string().uuid().optional(),
  productId: z.string().uuid().optional(),
  platform: z.enum([
    AdPlatform.META,
    AdPlatform.TIKTOK,
    AdPlatform.GOOGLE,
    AdPlatform.PINTEREST,
    AdPlatform.YOUTUBE,
    AdPlatform.OTHER,
  ]),
  advertiserName: z.string().min(1),
  externalAdId: z.string().optional(),
  format: z.enum([
    CreativeFormat.IMAGE,
    CreativeFormat.VIDEO,
    CreativeFormat.CAROUSEL,
    CreativeFormat.TEXT,
  ]).default(CreativeFormat.VIDEO),
  adCopy: z.string().optional(),
  headline: z.string().optional(),
  cta: z.string().optional(),
  landingUrl: z.string().url().optional(),
  sourceUrl: z.string().url(),
  creativeMediaUrl: z.string().optional(),
  country: z.string().default('US'),
  status: z.enum([
    ObservationStatus.OBSERVED_ACTIVE,
    ObservationStatus.OBSERVED_INACTIVE,
    ObservationStatus.NOT_SEEN,
    ObservationStatus.UNKNOWN,
    ObservationStatus.SOURCE_UNAVAILABLE,
  ]).default(ObservationStatus.OBSERVED_ACTIVE),
  firstSeenAt: z.string().datetime().optional(),
  lastSeenAt: z.string().datetime().optional(),
  // Creative classification breakdown (section 2.4)
  hookText: z.string().optional(),
  problemStated: z.string().optional(),
  benefitClaimed: z.string().optional(),
  proofMechanism: z.string().optional(),
  offerPresented: z.string().optional(),
  assumedAudience: z.string().optional(),
  isDemo: z.boolean().default(false),
  createdAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
});
export type Ad = z.infer<typeof AdSchema>;

// Opportunity Score Input Schema (0-5 for each criteria)
export const OpportunityScoreInputSchema = z.object({
  productId: z.string().uuid(),
  workspaceId: z.string().uuid(),
  demandScore: z.number().min(0).max(5).nullable(),
  marginScore: z.number().min(0).max(5).nullable(),
  sourcingScore: z.number().min(0).max(5).nullable(),
  differentiationScore: z.number().min(0).max(5).nullable(),
  creativeScore: z.number().min(0).max(5).nullable(),
  riskScore: z.number().min(0).max(5).nullable(),
  notes: z.string().optional(),
  assessedBy: z.string().optional(),
});
export type OpportunityScoreInput = z.infer<typeof OpportunityScoreInputSchema>;

// Unit Economics / Profit Calculator Input Schema (section 2.6)
export const ProfitCalculatorInputSchema = z.object({
  scenarioName: z.enum(['conservative', 'base', 'optimistic']).default('base'),
  market: z.string().default('US'),
  currency: z.string().default('USD'),
  orderQuantity: z.number().min(1).default(1),
  grossProductRevenue: z.number().min(0),
  shippingChargedToCustomer: z.number().min(0).default(0),
  discounts: z.number().min(0).default(0),
  expectedRefundRatePercent: z.number().min(0).max(100).default(3.0),
  taxRatePercent: z.number().min(0).max(100).default(0),
  
  // Variable Costs
  cogsPerUnit: z.number().min(0),
  inboundShippingPerUnit: z.number().min(0).default(0),
  fulfillmentFeePerOrder: z.number().min(0).default(0),
  outboundShippingPerOrder: z.number().min(0).default(0),
  packagingCostPerOrder: z.number().min(0).default(0),
  paymentFeePercent: z.number().min(0).max(100).default(2.9),
  paymentFeeFixed: z.number().min(0).default(0.30),
  platformFeePercent: z.number().min(0).max(100).default(0),
  otherVariableCost: z.number().min(0).default(0),

  // Targets
  targetNetProfitMarginPercent: z.number().min(0).max(100).default(20),
});
export type ProfitCalculatorInput = z.infer<typeof ProfitCalculatorInputSchema>;

export const ExperimentSchema = z.object({
  id: z.string().uuid(),
  workspaceId: z.string().uuid(),
  productId: z.string().uuid().optional(),
  productTitle: z.string().optional(),
  hypothesis: z.string().min(1),
  market: z.string().default('US'),
  landingPageUrl: z.string().url().optional(),
  adPlatform: z.enum([AdPlatform.META, AdPlatform.TIKTOK, AdPlatform.GOOGLE]),
  maxBudget: z.number().min(0),
  currency: z.string().default('USD'),
  targetCPA: z.number().min(0),
  targetROAS: z.number().min(0).default(2.0),
  currentSpend: z.number().default(0),
  currentOrders: z.number().default(0),
  currentRevenue: z.number().default(0),
  owner: z.string().optional(),
  status: z.enum(['draft', 'testing', 'continue', 'paused', 'rejected']).default('draft'),
  decisionNotes: z.string().optional(),
  lessonsLearned: z.string().optional(),
  createdAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
});
export type Experiment = z.infer<typeof ExperimentSchema>;

export const CollectionJobSchema = z.object({
  id: z.string().uuid(),
  workspaceId: z.string().uuid(),
  targetUrl: z.string().url(),
  domain: z.string(),
  kind: z.enum(['product_scrape', 'store_check', 'ad_check', 'price_refresh']),
  market: z.string().default('US'),
  state: z.enum([
    JobState.QUEUED,
    JobState.RUNNING,
    JobState.PARTIAL,
    JobState.SUCCEEDED,
    JobState.RETRY_SCHEDULED,
    JobState.BLOCKED,
    JobState.FAILED,
    JobState.CANCELLED,
  ]).default(JobState.QUEUED),
  priority: z.number().default(1),
  attemptCount: z.number().default(0),
  maxAttempts: z.number().default(3),
  runAfter: z.string().datetime().optional(),
  errorCode: z.string().nullable().optional(),
  errorMessage: z.string().nullable().optional(),
  createdAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
});
export type CollectionJob = z.infer<typeof CollectionJobSchema>;

