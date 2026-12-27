import { NextRequest } from 'next/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { POST } from './route';

vi.mock('@/lib/server/auth', () => ({
  getAuthenticatedRouteContext: async () => ({ user: { id: 'ana' } }),
  isRouteError: () => false,
}));

const DRAFT = '### Japan Journal Draft\n\nFirst  day , i walked.\n\nSecond day.';

const polish = async (draft: string) => {
  const request = new NextRequest('http://localhost/api/ai/polish', { method: 'POST', body: JSON.stringify({ draft }) });
  return (await POST(request)).json();
};

beforeEach(() => vi.stubEnv('OPENAI_API_KEY', ''));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it.each([DRAFT, DRAFT.replaceAll('\n', '\r\n')])('keeps the heading and paragraphs without OpenAI', async (draft) => {
  expect(await polish(draft)).toEqual({
    success: true,
    method: 'fallback',
    polishedDraft: '### Japan Journal Draft\n\nFirst day, I walked.\n\nSecond day.',
  });
});

it('puts the heading back on an OpenAI result', async () => {
  vi.stubEnv('OPENAI_API_KEY', 'test');
  const fetchMock = vi.fn<typeof fetch>(async () => Response.json({ output_text: 'First day.\n\nSecond day.' }));
  vi.stubGlobal('fetch', fetchMock);

  const result = await polish(DRAFT);

  expect(result.method).toBe('openai-dual');
  expect(result.polishedDraft).toBe('### Japan Journal Draft\n\nFirst day.\n\nSecond day.');
  const prompt = JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).input[1].content;
  expect(prompt).toContain('i walked.\n\nSecond day.');
  expect(prompt).not.toContain('###');
});
