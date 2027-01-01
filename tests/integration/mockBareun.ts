import * as http from 'http';
import { AddressInfo } from 'net';

export interface RecordedRequest {
  path: string;
  apiKey: string | undefined;
  appId: string | undefined;
  body: any;
  /** Answered with a 429. */
  refused: boolean;
}

/**
 * A stand-in for api.bareun.ai: flags every '되요' with UTF-32 offsets, exactly
 * like the real CorrectError endpoint. Words in the text ask for trouble:
 * '느린' answers after 300ms, '서버오류' gets a 500 every time, '한도초과' a 429
 * the first time. After GET /__limit?1000 only one request a second gets
 * through, as on Bareun's free plan. After GET /__cut?50 only the first 50
 * characters of a text are read, as Bareun does from 5,000 on. After GET
 * /__hold no answer leaves until GET /__release. A mistake across a line end
 * ('끊긴' and '낱말') is answered with \n, whatever the text has. '군말군말' is to go.
 */
export function startMockBareun(): Promise<{ port: number; requests: RecordedRequest[]; close: () => void }> {
  const requests: RecordedRequest[] = [];
  let inflight = 0;
  let peak = 0;
  let refusedOnce = false;
  let everyMs = 0;
  let takenAt = 0;
  let cutAt = Infinity;
  let held: Promise<void> | undefined;
  let release = () => {};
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
    if (req.method === 'GET' && req.url?.startsWith('/__limit?')) {
      everyMs = Number(req.url.split('?')[1]);
      res.end();
      return;
    }
    if (req.method === 'GET' && req.url?.startsWith('/__cut?')) {
      cutAt = Number(req.url.split('?')[1]) || Infinity;
      res.end();
      return;
    }
    if (req.method === 'GET' && req.url === '/__hold') {
      held = new Promise((resolve) => (release = resolve));
      res.end();
      return;
    }
    if (req.method === 'GET' && req.url === '/__release') {
      release();
      held = undefined;
      res.end();
      return;
    }
    const tooSoon = Date.now() - takenAt < everyMs;
    if (!tooSoon) {
      takenAt = Date.now();
    }
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', async () => {
      const body = raw ? JSON.parse(raw) : {};
      const asked = String(body.document?.content ?? '');
      const firstOver = asked.includes('한도초과') && !refusedOnce;
      requests.push({
        path: req.url ?? '',
        apiKey: req.headers['api-key'] as string | undefined,
        appId: req.headers['x-bareun-app-id'] as string | undefined,
        body,
        refused: tooSoon || firstOver,
      });
      if (asked.includes('느린')) {
        inflight++;
        peak = Math.max(peak, inflight);
        await new Promise((r) => setTimeout(r, 300));
        inflight--;
      }
      await held;
      if (asked.includes('서버오류')) {
        res.statusCode = 500;
        res.end('internal error');
        return;
      }
      if (tooSoon || firstOver) {
        res.statusCode = 429;
        if (firstOver) {
          refusedOnce = true;
          res.setHeader('Retry-After', '1');
        }
        res.end();
        return;
      }
      res.setHeader('Content-Type', 'application/json');
      if (req.url?.includes('CustomDictionary')) {
        res.end(JSON.stringify({ updatedDomainName: body.domain_name }));
        return;
      }
      const all = [...String(body.document?.content ?? '')];
      const cps = all.slice(0, cutAt);
      const content = cps.join('');
      const left = all.length - cps.length;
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
      const broken = /끊긴\r?\n낱말/.exec(content);
      if (broken) {
        blocks.push({
          origin: { beginOffset: [...content.slice(0, broken.index)].length, length: broken[0].length },
          revised: '끊긴\n말',
          revisions: [{ revised: '끊긴\n말', category: 'TYPO' }],
        });
      }
      const surplus = content.indexOf('군말군말');
      if (surplus !== -1) {
        blocks.push({
          origin: { beginOffset: [...content.slice(0, surplus)].length, length: 4 },
          revised: '',
          revisions: [{ revised: '', category: 'TYPO' }],
        });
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
          ...(left > 0 && {
            truncation: {
              originalChars: all.length,
              processedChars: cps.length,
              droppedChars: left,
              droppedBeginOffset: cps.length,
              message: '앞부분만 처리했습니다.',
            },
          }),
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
