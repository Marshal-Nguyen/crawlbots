import { z } from 'zod';
import {
  UserRole,
  ObservationStatus,
  ShopifyDetectionStatus,
  JobState,
  ResearchWorkflowState,
  AdPlatform,
  CreativeFormat,
  DataMode,
  EvidenceStatus,
  ReviewStatus,
  RankScope,
} from './enums';
import { isMarketSupported, SUPPORTED_CURRENCIES } from './constants';

// Existing demo identifiers are part of saved links; accept them without weakening new UUIDs.
export const EntityIdSchema = z.union([z.string().uuid(), z.string().regex(/^[uwspaexj][0-9a-f]{7}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)]);

export const UserSchema = z.object({
  id: EntityIdSchema,
  email: z.string().email(),
  name: z.string().min(1),
  role: z.enum([UserRole.ADMIN, UserRole.RESEARCHER, UserRole.VIEWER]),
  createdAt: z.string().datetime(),
});
export type User = z.infer<typeof UserSchema>;

export const WorkspaceSchema = z.object({
  id: EntityIdSchema,
  name: z.string().min(1, 'Tên workspace không được trống'),
  objective: z.string().optional(),
  industry: z.string().default('General E-commerce'),
  targetMarket: z.string().min(2).max(2).default('US'),
  reportingCurrency: z.string().default('USD'),
  leadOwner: z.string().optional(),
  tags: z.array(z.string()).default([]),
  createdAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
});
export type Workspace = z.infer<typeof WorkspaceSchema>;

export const WorkspaceUpdateSchema = z.object({
  name: z.string().trim().min(1, 'Tên workspace không được trống').max(150, 'Tên workspace tối đa 150 ký tự').optional(),
  objective: z.string().trim().max(1000, 'Mục tiêu tối đa 1000 ký tự').optional(),
  industry: z.string().trim().min(1, 'Ngành hàng không được trống').max(100, 'Ngành hàng tối đa 100 ký tự').optional(),
  targetMarket: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .refine((v) => isMarketSupported(v), 'Mã thị trường ISO không được hỗ trợ')
    .optional(),
  reportingCurrency: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .refine((v) => (SUPPORTED_CURRENCIES as readonly string[]).includes(v), 'Đơn vị tiền tệ báo cáo không được hỗ trợ')
    .optional(),
  leadOwner: z.string().trim().max(150, 'Người phụ trách tối đa 150 ký tự').optional(),
  tags: z
    .array(z.string().trim().min(1).max(50))
    .max(20, 'Tối đa 20 thẻ phân loại')
    .transform((arr) => Array.from(new Set(arr)))
    .optional(),
});
export type WorkspaceUpdateInput = z.infer<typeof WorkspaceUpdateSchema>;

const clampTrimmed = (max: number) =>
  z
    .string()
    .transform((s) => s.trim().slice(0, max));

export const NicheTrendIntelSchema = z.object({
  updatedAt: z.string().optional(),
  breakoutKeywords: z
    .array(
      z.object({
        query: clampTrimmed(160).pipe(z.string().min(1)),
        growthLabel: clampTrimmed(60),
        intentTag: clampTrimmed(60).optional(),
        source: clampTrimmed(60).optional(),
      })
    )
    .transform((arr) => arr.slice(0, 25))
    .default([]),
  topProductFormats: z
    .array(z.string())
    .transform((arr) => arr.map((s) => s.trim().slice(0, 220)).filter(Boolean).slice(0, 15))
    .default([]),
  winningAngles: z
    .array(z.string())
    .transform((arr) => arr.map((s) => s.trim().slice(0, 360)).filter(Boolean).slice(0, 12))
    .default([]),
  priceSweetSpot: z
    .object({
      min: z.number().nullable(),
      median: z.number().nullable(),
      max: z.number().nullable(),
      currency: clampTrimmed(10).default('USD'),
      sampleSize: z.number().int().nonnegative().optional(),
    })
    .optional(),
  recommendedActionVi: clampTrimmed(2000).optional(),
  provider: clampTrimmed(80).optional(),
});
export type NicheTrendIntel = z.infer<typeof NicheTrendIntelSchema>;

export const NicheSchema = z.object({
  id: EntityIdSchema,
  workspaceId: EntityIdSchema,
  name: z.string().trim().min(1, 'Tên ngách không được trống').max(120),
  description: z.string().max(400).optional(),
  keywords: z.array(z.string().min(1).max(80)).default([]),
  targetMarkets: z.array(z.string().min(2).max(2)).default(['US']),
  trendIntel: NicheTrendIntelSchema.optional(),
  createdAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
});
export type NicheDefinition = z.infer<typeof NicheSchema>;

export const StoreSchema = z.object({
  id: EntityIdSchema,
  workspaceId: EntityIdSchema,
  competitorId: EntityIdSchema.optional(),
  name: z.string().min(1),
  domain: z.string().min(1),
  url: z.string().url().refine(value=>/^https?:\/\//i.test(value),'Chỉ hỗ trợ HTTP/HTTPS'),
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
  niche: z.string().optional(),
  tags: z.array(z.string()).default([]),
  isArchived: z.boolean().default(false),
  /** The company's own store: the baseline competitors are compared against. A workspace may have several. */
  isOwnStore: z.boolean().default(false),
  isDemo: z.boolean().default(false),
  dataMode: z.enum([
    DataMode.DEMO,
    DataMode.USER_ENTERED,
    DataMode.OBSERVED,
    DataMode.ESTIMATED,
    DataMode.AI_INFERRED,
    DataMode.COMPANY_ACCOUNT,
  ]).default(DataMode.USER_ENTERED),
  lastCollectedAt: z.string().datetime().nullable().optional(),
  createdAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
});
export type Store = z.infer<typeof StoreSchema>;

export const ProductVariantSchema = z.object({
  id: z.string().optional(),
  title: z.string(),
  sku: z.string().optional(),
  originalPrice: z.number().finite().min(0).nullable().optional(),
  salePrice: z.number().finite().min(0).nullable().optional(),
  currency: z.string(),
  isAvailable: z.boolean().nullable().default(null),
});
export type ProductVariant = z.infer<typeof ProductVariantSchema>;

export const ProductObservationSchema = z.object({
  id: z.string(),
  productId: z.string(),
  workspaceId: z.string().optional(),
  observedAt: z.string(),
  sourceReportedAt: z.string().datetime().nullable().optional(),
  salePrice: z.number().finite().min(0).nullable().optional(),
  originalPrice: z.number().finite().min(0).nullable().optional(),
  currency: z.string().default('USD'),
  marketSelected: z.string().default('US'),
  marketObserved: z.string().nullable().optional(),
  variantTitle: z.string().nullable().optional(),
  sourceUrl: z.string().optional().default(''),
  collectionMethod: z.enum(['extension', 'manual', 'connector', 'csv_import', 'demo_seed']).default('manual'),
  parserVersion: z.string().default('1.0'),
  confidence: z.number().min(0).max(1).default(1),
  reviewStatus: z.enum([ReviewStatus.UNREVIEWED, ReviewStatus.CONFIRMED, ReviewStatus.REJECTED]).default(ReviewStatus.UNREVIEWED),
  dataMode: z.enum([
    DataMode.DEMO,
    DataMode.USER_ENTERED,
    DataMode.OBSERVED,
    DataMode.ESTIMATED,
    DataMode.AI_INFERRED,
    DataMode.COMPANY_ACCOUNT,
  ]).default(DataMode.OBSERVED),
  availability: z.string().optional(),
  offerText: z.string().nullable().optional(),
  /** Sales Rank (R): overall sales rank across shop/niche (integer >= 1; lower is better). */
  salesRank: z.number().int().min(1).nullable().optional(),
  /** Trending Rank (TR): current interest/trend momentum rank (integer >= 1; lower is better). */
  trendingRank: z.number().int().min(1).nullable().optional(),
  rankScope: z.enum([RankScope.SHOP, RankScope.NICHE, RankScope.CATEGORY, RankScope.PLATFORM]).optional(),
  rankSource: z.string().optional(),
  /** Source of the TR value when R and TR came from different lists. */
  trendingRankSource: z.string().optional(),
  /** True when this observation comes from a successful pass of the R list: a null salesRank means the product left it. */
  salesRankChecked: z.boolean().optional(),
  /** True when this observation comes from a successful pass of the TR list: a null trendingRank means the product left it. */
  trendingRankChecked: z.boolean().optional(),
  estimatedDailySales: z.number().finite().min(0).nullable().optional(),
  estimatedMonthlyRevenue: z.number().finite().min(0).nullable().optional(),
  sourceMethod: z.string().optional(),
  recordedBy: z.string().optional(),
  /** Wall-clock timestamp when this observation was entered (used to detect backdated manual R/TR). */
  recordedAt: z.string().optional(),
  /** True when a manual rank entry was backdated into the past (>24h before recordedAt). */
  backdated: z.boolean().optional(),
  notes: z.string().optional(),
});
export type ProductObservation = z.infer<typeof ProductObservationSchema>;

export const ProductSchema = z.object({
  id: EntityIdSchema,
  workspaceId: EntityIdSchema,
  storeId: EntityIdSchema.optional(),
  storeName: z.string().optional(),
  title: z.string().min(1),
  description: z.string().optional(),
  niche: z.string().optional(),
  category: z.string().default('General'),
  brand: z.string().optional(),
  url: z.string().url().refine(value=>/^https?:\/\//i.test(value),'Chỉ hỗ trợ HTTP/HTTPS'),
  canonicalUrl: z.string().optional(),
  sourceId: z.string().optional(),
  sourceUpdatedAt: z.string().optional(),
  /** Store launch date (Shopify published_at / created_at). `createdAt` is only when we first saw it. */
  sourcePublishedAt: z.string().optional(),
  /** Merchant tags as published by the store (occasion, recipient, personalisation hints). */
  sourceTags: z.array(z.string()).default([]),
  /** Explicit occasion IDs attributed via occasion hunting (preserved across store crawls). */
  occasions: z.array(z.string()).optional(),
  imageUrl: z.string().url().refine(value=>/^https?:\/\//i.test(value),'Chỉ hỗ trợ HTTP/HTTPS').optional(),
  additionalImages: z.array(z.string().url().refine(value=>/^https?:\/\//i.test(value),'Chỉ hỗ trợ HTTP/HTTPS')).default([]),
  market: z.string().default('US'),
  currency: z.string().default('USD'),
  originalPrice: z.number().finite().min(0).nullable().optional(),
  salePrice: z.number().finite().min(0).nullable().optional(),
  offerText: z.string().optional(),
  shippingInfo: z.string().optional(),
  returnPolicy: z.string().optional(),
  reviewCount: z.number().default(0),
  reviewRating: z.number().min(0).max(5).default(0),
  reviewSummary: z.string().optional(),
  /** Latest Sales Rank (R) across shop/niche (integer >= 1; lower is better). */
  salesRank: z.number().int().min(1).nullable().optional(),
  /** Latest Trending Rank (TR) across shop/niche (integer >= 1; lower is better). */
  trendingRank: z.number().int().min(1).nullable().optional(),
  estimatedMonthlySales: z.number().finite().min(0).nullable().optional(),
  estimatedMonthlyRevenue: z.number().finite().min(0).nullable().optional(),
  variants: z.array(ProductVariantSchema).default([]),
  observations: z.array(ProductObservationSchema).default([]),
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
  /** Stage changes with who made them and why, newest last. Written by the server only. */
  decisionLog: z
    .array(
      z.object({
        at: z.string(),
        by: z.string(),
        from: z.string(),
        to: z.string(),
        reason: z.string().max(500).optional(),
      })
    )
    .default([]),
  groupId: EntityIdSchema.nullable().optional(),
  isDemo: z.boolean().default(false),
  dataMode: z.enum([
    DataMode.DEMO,
    DataMode.USER_ENTERED,
    DataMode.OBSERVED,
    DataMode.ESTIMATED,
    DataMode.AI_INFERRED,
    DataMode.COMPANY_ACCOUNT,
  ]).default(DataMode.USER_ENTERED),
  createdAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
});
export type Product = z.infer<typeof ProductSchema>;

export const AdSchema = z.object({
  id: EntityIdSchema,
  workspaceId: EntityIdSchema,
  storeId: EntityIdSchema.optional(),
  productId: EntityIdSchema.optional(),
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
  landingUrl: z.string().url().refine(value=>/^https?:\/\//i.test(value),'Chỉ hỗ trợ HTTP/HTTPS').optional().or(z.literal('')),
  sourceUrl: z.string().url().refine(value=>/^https?:\/\//i.test(value),'Chỉ hỗ trợ HTTP/HTTPS'),
  creativeMediaUrl: z.string().optional(),
  country: z.string().default('US'),
  // Default status is UNKNOWN unless verified from source (B5 & D4)
  status: z.enum([
    ObservationStatus.OBSERVED_ACTIVE,
    ObservationStatus.OBSERVED_INACTIVE,
    ObservationStatus.NOT_SEEN,
    ObservationStatus.UNKNOWN,
    ObservationStatus.SOURCE_UNAVAILABLE,
  ]).default(ObservationStatus.UNKNOWN),
  sourceReportedStartAt: z.string().datetime().nullable().optional(),
  firstSeenAt: z.string().datetime().optional(),
  lastSeenAt: z.string().datetime().optional(),
  lastNotSeenAt: z.string().datetime().nullable().optional(),
  // Creative classification breakdown (section 2.4 & B3)
  hookText: z.string().optional(),
  problemStated: z.string().optional(),
  benefitClaimed: z.string().optional(),
  proofMechanism: z.string().optional(),
  offerPresented: z.string().optional(),
  assumedAudience: z.string().optional(),
  researcherNotes: z.string().optional(),
  recordedBy: z.string().optional(),
  evidenceStatus: z.enum([
    EvidenceStatus.UNVERIFIED,
    EvidenceStatus.NEEDS_REVIEW,
    EvidenceStatus.VERIFIED,
    EvidenceStatus.DISPUTED,
  ]).default(EvidenceStatus.UNVERIFIED),
  evidenceUrl: z.string().url().refine(value=>/^https?:\/\//i.test(value),'Chỉ hỗ trợ HTTP/HTTPS').optional().or(z.literal('')),
  verifiedBy: z.string().optional(),
  verifiedAt: z.string().datetime().nullable().optional(),
  activeDays: z.number().int().min(0).nullable().optional(),
  aiAnalysis: z.object({
    angle: z.string().optional(),
    hookScore: z.number().min(0).max(100).optional(),
    emotionalTrigger: z.string().optional(),
    targetPersona: z.string().optional(),
    strengths: z.array(z.string()).default([]),
    weaknesses: z.array(z.string()).default([]),
    counterAngles: z.array(z.string()).default([]),
    analyzedAt: z.string().optional(),
    provider: z.string().optional(),
  }).optional(),
  isDemo: z.boolean().default(false),
  dataMode: z.enum([
    DataMode.DEMO,
    DataMode.USER_ENTERED,
    DataMode.OBSERVED,
    DataMode.ESTIMATED,
    DataMode.AI_INFERRED,
    DataMode.COMPANY_ACCOUNT,
  ]).default(DataMode.USER_ENTERED),
  createdAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
});
export type Ad = z.infer<typeof AdSchema>;

// Opportunity Score Input Schema (0-5 for each criteria)
export const OpportunityScoreInputSchema = z.object({
  productId: EntityIdSchema,
  workspaceId: EntityIdSchema,
  demandScore: z.number().min(0).max(5).nullable(),
  marginScore: z.number().min(0).max(5).nullable(),
  sourcingScore: z.number().min(0).max(5).nullable(),
  differentiationScore: z.number().min(0).max(5).nullable(),
  creativeScore: z.number().min(0).max(5).nullable(),
  riskScore: z.number().min(0).max(5).nullable(),
  customWeights: z.object({
    demand: z.number().finite().min(0).max(1),
    margin: z.number().finite().min(0).max(1),
    sourcing: z.number().finite().min(0).max(1),
    differentiation: z.number().finite().min(0).max(1),
    creative: z.number().finite().min(0).max(1),
    risk: z.number().finite().min(0).max(1),
  }).refine(
    (w) => Math.abs(w.demand + w.margin + w.sourcing + w.differentiation + w.creative + w.risk - 1) <= 0.005,
    'Tổng 6 trọng số phải bằng 100% (1.0)'
  ).optional(),
  evidenceNote: z.string().optional(),
  evidenceUrl: z.string().optional(),
  notes: z.string().optional(),
  assessedBy: z.string().optional(),
  isDemo: z.boolean().optional(),
  dataMode: z.enum([
    DataMode.DEMO,
    DataMode.USER_ENTERED,
    DataMode.OBSERVED,
    DataMode.ESTIMATED,
    DataMode.AI_INFERRED,
    DataMode.COMPANY_ACCOUNT,
  ]).optional(),
});
export type OpportunityScoreInput = z.infer<typeof OpportunityScoreInputSchema>;

export interface ScoreCriteriaInput {
  demand: number | null;
  margin: number | null;
  sourcing: number | null;
  differentiation: number | null;
  creative: number | null;
  risk: number | null;
}

export interface CustomWeights {
  demand?: number;
  margin?: number;
  sourcing?: number;
  differentiation?: number;
  creative?: number;
  risk?: number;
}
export type ScoreWeightsInput = CustomWeights;

// Unit Economics / Profit Calculator Input Schema (section 2.6 & A3/A4)
export const ProfitCalculatorInputSchema = z.preprocess((raw) => {
  if (!raw || typeof raw !== 'object') return raw;
  const value = { ...raw } as Record<string, unknown>;
  const aliases: Record<string, string> = {
    grossProductRevenue: 'sellingPrice', cogsPerUnit: 'productCostCOGS',
    inboundShippingPerUnit: 'inboundFreightPerUnit', fulfillmentFeePerOrder: 'warehouseFulfillmentFee',
    outboundShippingPerOrder: 'outboundShippingCost', packagingCostPerOrder: 'packagingCost',
    paymentFeePercent: 'paymentGatewayFeePercent', paymentFeeFixed: 'paymentGatewayFixedFee',
    targetContributionMarginPercent: 'targetNetProfitMarginPercent',
  };
  for (const [canonical, alias] of Object.entries(aliases)) if (value[canonical] == null && value[alias] != null) value[canonical] = value[alias];
  return value;
}, z.object({
  productId: EntityIdSchema.optional(),
  workspaceId: EntityIdSchema.optional(),
  variantTitle: z.string().optional(),
  scenarioName: z.enum(['conservative', 'base', 'optimistic']).default('base'),
  market: z.string().default('US'),
  currency: z.string().regex(/^[A-Za-z]{3}$/, 'Mã tiền tệ phải gồm 3 ký tự ISO (VD: USD, GBP, EUR, AUD)').default('USD'),
  orderQuantity: z.number().finite().int().min(1).default(1),
  grossProductRevenue: z.number().finite().min(0).optional(),
  sellingPrice: z.number().finite().min(0).optional(),
  shippingChargedToCustomer: z.number().finite().min(0).default(0),
  discounts: z.number().finite().min(0).default(0),
  expectedRefundRatePercent: z.number().finite().min(0).max(100).default(3.0),
  taxRatePercent: z.number().finite().min(0).max(100).default(0),
  taxIncludedInGross: z.boolean().default(false),
  
  // Variable Costs
  cogsPerUnit: z.number().finite().min(0).optional(),
  productCostCOGS: z.number().finite().min(0).optional(),
  inboundShippingPerUnit: z.number().finite().min(0).default(0),
  inboundFreightPerUnit: z.number().finite().min(0).optional(),
  fulfillmentFeePerOrder: z.number().finite().min(0).default(0),
  warehouseFulfillmentFee: z.number().finite().min(0).optional(),
  outboundShippingCost: z.number().finite().min(0).optional(),
  outboundShippingPerOrder: z.number().finite().min(0).default(0),
  packagingCost: z.number().finite().min(0).optional(),
  packagingCostPerOrder: z.number().finite().min(0).default(0),
  paymentFeePercent: z.number().finite().min(0).max(100).default(2.9),
  paymentGatewayFeePercent: z.number().finite().min(0).max(100).optional(),
  paymentFeeFixed: z.number().finite().min(0).default(0.30),
  paymentGatewayFixedFee: z.number().finite().min(0).optional(),
  platformFeePercent: z.number().finite().min(0).max(100).default(0),
  otherVariableCost: z.number().finite().min(0).default(0),

  // Targets (Contribution profit target after ads)
  targetContributionMarginPercent: z.number().finite().min(0).max(99.9).default(20),
  targetNetProfitMarginPercent: z.number().finite().min(0).max(99.9).optional(),
  expectedCPA: z.number().finite().min(0).optional(),

  // Metadata for cost provenance (A4)
  sourceNote: z.string().optional(),
  owner: z.string().optional(),
  isDemoOrTemplate: z.boolean().default(false),
  dataMode: z.enum([
    DataMode.DEMO,
    DataMode.USER_ENTERED,
    DataMode.OBSERVED,
    DataMode.ESTIMATED,
  ]).default(DataMode.USER_ENTERED),
}));
export type ProfitCalculatorInput = z.infer<typeof ProfitCalculatorInputSchema>;

export const ExperimentSchema = z.object({
  id: EntityIdSchema,
  workspaceId: EntityIdSchema,
  productId: EntityIdSchema.optional(),
  productTitle: z.string().optional(),
  campaignName: z.string().optional(),
  externalCampaignId: z.string().optional(),
  externalStatus: z.enum(['ACTIVE', 'PAUSED', 'ARCHIVED', 'UNKNOWN']).optional(),
  linkedAdIds: z.array(EntityIdSchema).optional(),
  creativeAngles: z.array(z.string()).optional(),
  audienceTargeting: z.string().optional(),
  hypothesis: z.string().min(1),
  market: z.string().default('US'),
  landingPageUrl: z.string().url().refine(value=>/^https?:\/\//i.test(value),'Chỉ hỗ trợ HTTP/HTTPS').optional().or(z.literal('')),
  adPlatform: z.enum([AdPlatform.META, AdPlatform.TIKTOK, AdPlatform.GOOGLE]),
  maxBudget: z.number().min(0),
  dailyBudget: z.number().min(0).optional(),
  stopLossCPA: z.number().min(0).optional(),
  currency: z.string().default('USD'),
  // A 0 target makes every real CPA a miss, so a target is required to be positive.
  targetCPA: z.number().finite().positive('CPA mục tiêu phải lớn hơn 0'),
  targetROAS: z.number().finite().positive('ROAS mục tiêu phải lớn hơn 0').default(2.0),
  currentSpend: z.number().finite().min(0).default(0),
  currentOrders: z.number().int().min(0).default(0),
  currentRevenue: z.number().finite().min(0).default(0),
  impressions: z.number().min(0).optional(),
  clicks: z.number().min(0).optional(),
  ctr: z.number().min(0).optional(),
  cpc: z.number().min(0).optional(),
  shopifyVerifiedOrders: z.number().optional(),
  shopifyVerifiedRevenue: z.number().optional(),
  attributionWindow: z.string().default('7-day click / 1-day view'),
  dataSource: z.string().optional(),
  lastSyncedAt: z.string().datetime().optional(),
  owner: z.string().optional(),
  status: z.enum(['draft', 'testing', 'continue', 'paused', 'rejected']).default('draft'),
  decisionNotes: z.string().optional(),
  lessonsLearned: z.string().optional(),
  isDemo: z.boolean().default(false),
  dataMode: z.enum([
    DataMode.DEMO,
    DataMode.USER_ENTERED,
    DataMode.COMPANY_ACCOUNT,
  ]).default(DataMode.USER_ENTERED),
  createdAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
});
export type Experiment = z.infer<typeof ExperimentSchema>;

export const CollectionJobSchema = z.object({
  id: EntityIdSchema,
  workspaceId: EntityIdSchema,
  targetUrl: z.string().url().refine(value=>/^https?:\/\//i.test(value),'Chỉ hỗ trợ HTTP/HTTPS'),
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
  lastAttemptedAt: z.string().datetime().nullable().optional(),
  lastSuccessfulAt: z.string().datetime().nullable().optional(),
  errorCode: z.string().nullable().optional(),
  errorCategory: z.string().nullable().optional(),
  errorMessage: z.string().nullable().optional(),
  /** Product to refresh (price_refresh) or the product a product_scrape job created/updated. */
  productId: EntityIdSchema.optional(),
  storeId: EntityIdSchema.optional(),
  resultSummary: z.string().nullable().optional(),
  isDemo: z.boolean().default(false),
  createdAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
});
export type CollectionJob = z.infer<typeof CollectionJobSchema>;
