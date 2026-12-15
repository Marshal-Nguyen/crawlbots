import { ResearchWorkflowState } from './enums';
import type { Experiment } from './schemas';

/**
 * Canonical product URL key used to link Ads, Crawl results, and Radar entries
 * across query strings (UTM params), trailing slashes, and www prefixes.
 */
export function canonicalProductUrlKey(url?: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url.trim());
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    if (!host) return null;
    const prodMatch = u.pathname.toLowerCase().match(/\/products\/([^/?#]+)/);
    if (prodMatch) return `${host}/products/${decodeURIComponent(prodMatch[1]).replace(/\/+$/, '')}`;
    const cleanPath = u.pathname.toLowerCase().replace(/\/+$/, '');
    if (!cleanPath || cleanPath === '/') return null;
    return `${host}${cleanPath}`;
  } catch {
    return null;
  }
}

export function extractNormalizedHost(url?: string | null): string | null {
  if (!url) return null;
  try {
    const host = new URL(url.trim()).hostname.toLowerCase().replace(/^www\./, '');
    return host || null;
  } catch {
    return null;
  }
}

const PRE_PROPOSED_STATES = new Set<ResearchWorkflowState>([
  ResearchWorkflowState.DISCOVERED,
  ResearchWorkflowState.RESEARCHING,
  ResearchWorkflowState.SOURCING,
]);

/**
 * Maps an Experiment status onto the linked Product's ResearchWorkflowState.
 * Draft experiments only advance products that are still in discovery/research/sourcing;
 * they never downgrade a product already in testing or continue.
 */
export function experimentStatusToWorkflowState(
  status: Experiment['status'],
  currentState?: ResearchWorkflowState | null
): ResearchWorkflowState | null {
  switch (status) {
    case 'testing':
      return ResearchWorkflowState.TESTING;
    case 'continue':
      return ResearchWorkflowState.CONTINUE;
    case 'paused':
      return ResearchWorkflowState.PAUSE;
    case 'rejected':
      return ResearchWorkflowState.REJECT;
    case 'draft':
      if (!currentState || PRE_PROPOSED_STATES.has(currentState)) {
        return ResearchWorkflowState.PROPOSED;
      }
      return null;
    default:
      return null;
  }
}
