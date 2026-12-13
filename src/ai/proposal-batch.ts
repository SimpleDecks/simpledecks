import type { AIProposal } from './proposal-parser.js';

export type ProposalDecision = 'pending' | 'applied' | 'dismissed';

export type ProposalDecisionMap = Readonly<Record<string, ProposalDecision>>;

/**
 * Gera uma chave estável para rastrear a decisão do usuário sobre uma proposta
 * específica dentro de uma conversa (resiste à recarga do histórico SQLite).
 */
export function buildProposalDecisionKey(
  conversationId: string | null,
  messageIndex: number,
  proposalIndex: number,
  proposal: Pick<AIProposal, 'action' | 'targetName' | 'content'>,
): string {
  const conv = conversationId ?? 'offline';
  const target = proposal.targetName ?? '';
  return `${conv}:${messageIndex}:${proposalIndex}:${proposal.action}:${target}:${proposal.content.length}`;
}

export function getProposalDecision(
  decisions: ProposalDecisionMap,
  key: string,
): ProposalDecision {
  return decisions[key] ?? 'pending';
}

export interface IndexedProposal {
  readonly key: string;
  readonly proposal: AIProposal;
}

/**
 * Ordena propostas para aplicação em lote segura:
 * 1. `propose_layout` primeiro (para que novos `.mdl` existam antes do `.mdx`),
 * 2. `create_deck` / `replace_deck`,
 * 3. `update_slide` por último.
 */
export function sortProposalsForBatchApply(
  items: readonly IndexedProposal[],
): readonly IndexedProposal[] {
  const priority = (action: AIProposal['action']): number => {
    if (action === 'propose_layout') {
      return 0;
    }
    if (action === 'create_deck' || action === 'replace_deck') {
      return 1;
    }
    return 2;
  };

  return [...items].sort((a, b) => priority(a.proposal.action) - priority(b.proposal.action));
}

export function countPendingProposals(
  items: readonly IndexedProposal[],
  decisions: ProposalDecisionMap,
): number {
  let count = 0;
  for (const item of items) {
    if (!item.proposal.hasErrors && getProposalDecision(decisions, item.key) === 'pending') {
      count += 1;
    }
  }
  return count;
}
