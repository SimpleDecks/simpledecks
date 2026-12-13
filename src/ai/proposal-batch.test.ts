import { describe, expect, it } from 'vitest';
import {
  buildProposalDecisionKey,
  countPendingProposals,
  getProposalDecision,
  sortProposalsForBatchApply,
  type IndexedProposal,
  type ProposalDecisionMap,
} from './proposal-batch.js';
import type { AIProposal } from './proposal-parser.js';

function makeProposal(
  action: AIProposal['action'],
  targetName: string | undefined,
  content: string,
  hasErrors = false,
): AIProposal {
  return {
    action,
    ...(targetName ? { targetName } : {}),
    content,
    diagnostics: [],
    hasErrors,
  };
}

describe('proposal-batch — Ordenação em lote e rastreamento de pendências', () => {
  it('ordena propose_layout antes de replace_deck/create_deck e update_slide por último', () => {
    const deckProp = makeProposal('replace_deck', undefined, '---\ntitle: Azul\n---');
    const slideProp = makeProposal('update_slide', undefined, ':: t\n# Slide 2');
    const layoutA = makeProposal('propose_layout', 'azul_capa.mdl', '[ t ]\n[ s ]');
    const layoutB = makeProposal('propose_layout', 'azul_painel.mdl', '[ t | t ]\n[ a | b ]');

    const items: IndexedProposal[] = [
      { key: 'k-slide', proposal: slideProp },
      { key: 'k-deck', proposal: deckProp },
      { key: 'k-layout-a', proposal: layoutA },
      { key: 'k-layout-b', proposal: layoutB },
    ];

    const sorted = sortProposalsForBatchApply(items);
    expect(sorted.map((x) => x.key)).toEqual(['k-layout-a', 'k-layout-b', 'k-deck', 'k-slide']);
  });

  it('gera chaves estáveis e contabiliza apenas propostas pendentes sem erros', () => {
    const p1 = makeProposal('propose_layout', 'azul_capa.mdl', '[ t ]\n[ s ]');
    const p2 = makeProposal('propose_layout', 'azul_painel.mdl', '[ t | t ]\n[ a | b ]');
    const p3 = makeProposal('replace_deck', undefined, '---\ntitle: Deck\n---');
    const p4Err = makeProposal('propose_layout', 'quebrado.mdl', '[ a | b ]', true);

    const k1 = buildProposalDecisionKey('conv-1', 1, 0, p1);
    const k2 = buildProposalDecisionKey('conv-1', 1, 1, p2);
    const k3 = buildProposalDecisionKey('conv-1', 1, 2, p3);
    const k4 = buildProposalDecisionKey('conv-1', 1, 3, p4Err);

    const items: IndexedProposal[] = [
      { key: k1, proposal: p1 },
      { key: k2, proposal: p2 },
      { key: k3, proposal: p3 },
      { key: k4, proposal: p4Err },
    ];

    const empty: ProposalDecisionMap = {};
    expect(getProposalDecision(empty, k1)).toBe('pending');
    expect(countPendingProposals(items, empty)).toBe(3);

    const partial: ProposalDecisionMap = {
      [k1]: 'applied',
      [k2]: 'dismissed',
    };
    expect(countPendingProposals(items, partial)).toBe(1);
  });
});
