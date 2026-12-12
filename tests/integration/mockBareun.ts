import * as http from 'http';
import { AddressInfo } from 'net';

export interface RecordedRequest {
  path: string;
  apiKey: string | undefined;
  body: any;
}

/**
 * A stand-in for api.bareun.ai: flags every '되요' as SPACING/GRAMMER with
 * UTF-32 offsets, exactly like the real CorrectError endpoint.
 */
export function startMockBareun(): Promise<{ port: number; requests: RecordedRequest[]; close: () => void }> {
  const requests: RecordedRequest[] = [];
  let inflight = 0;
  let peak = 0;
  const server = http.createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/__peak') {
      res.end(String(peak));
      return;
    }
    if (req.method === 'GET' && req.url === '/__requests') {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(requests));
      return;
    }
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', async () => {
      const body = raw ? JSON.parse(raw) : {};
      // '느린' makes the answer take 300ms, to see requests overlap.
      if (String(body.document?.content ?? '').includes('느린')) {
        inflight++;
        peak = Math.max(peak, inflight);
        await new Promise((r) => setTimeout(r, 300));
        inflight--;
      }
      requests.push({ path: req.url ?? '', apiKey: req.headers['api-key'] as string | undefined, body });
      res.setHeader('Content-Type', 'application/json');
      if (req.url?.includes('CustomDictionary')) {
        res.end(JSON.stringify({ updatedDomainName: body.domain_name }));
        return;
      }
      const content: string = body.document?.content ?? '';
      const cps = [...content];
      const blocks = [];
      for (let i = 0; i + 1 < cps.length; i++) {
        if (cps[i] === '되' && cps[i + 1] === '요') {
          blocks.push({
            origin: { content: '되요', beginOffset: i, length: 2 },
            revised: '돼요',
            revisions: [{ revised: '돼요', category: 'GRAMMER', helpId: 'h1', score: 1 }],
          });
        }
      }
      const noun = content.indexOf('글다듬이로');
      if (noun !== -1) {
        const begin = [...content.slice(0, noun)].length;
        blocks.push({
          origin: { content: '글다듬이로', beginOffset: begin, length: 5 },
          revised: '글다듬기로',
          revisions: [{ revised: '글다듬기로', category: 'TYPO', helpId: 'h2' }],
          lemma: '글다듬이',
          pos: 'POS_NNG',
        });
      }
      res.end(
        JSON.stringify({
          origin: content,
          revisedBlocks: blocks,
          helps: { h1: { id: 'h1', category: 'GRAMMER', comment: "'되어요'의 준말은 '돼요'입니다.", ruleArticle: '한글 맞춤법 제35항' } },
        })
      );
    });
  });
  return new Promise((resolve) =>
    server.listen(0, '127.0.0.1', () =>
      resolve({ port: (server.address() as AddressInfo).port, requests, close: () => server.close() })
    )
  );
}
