import { describe, expect, it } from 'vitest';
import { formatAIStreamTransportError, streamAIChat } from './ai-client.js';

describe('ai-client — resiliência de stream SSE', () => {
  it('traduz Error in input stream do Firefox e falhas de rede em mensagem clara ao usuário', () => {
    const msg = formatAIStreamTransportError(new TypeError('Error in input stream'));
    expect(msg).not.toContain('Error in input stream');
    expect(msg).toContain('conexão de streaming');
    expect(msg).toContain('tente novamente');
  });

  it('aciona onError com mensagem amigável quando o ReadableStream falha no meio da leitura', async () => {
    const brokenStream = new ReadableStream<Uint8Array>({
      pull() {
        throw new TypeError('Error in input stream');
      },
    });

    const mockFetch: typeof fetch = async () =>
      new Response(brokenStream, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      });

    let capturedError = '';
    let capturedCode: string | undefined;

    await streamAIChat(
      {
        messages: [{ role: 'user', content: 'Crie uma apresentação' }],
        currentDeckMdx: '',
        activeSlideIndex: 0,
        availableLayouts: ['capa.mdl'],
      },
      {
        onToken: () => undefined,
        onDone: () => undefined,
        onError: (msg, code) => {
          capturedError = msg;
          capturedCode = code;
        },
      },
      undefined,
      mockFetch,
    );

    expect(capturedCode).toBe('STREAM_INTERRUPTED');
    expect(capturedError).toContain('conexão de streaming');
    expect(capturedError).not.toContain('Error in input stream');
  });
});
