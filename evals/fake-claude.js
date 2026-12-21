import { once } from 'node:events';
import { createServer } from 'node:http';

/**
 * Local stand-in for the Claude Messages API: point `ANTHROPIC_BASE_URL` at `url`.
 * Set `reply` (the JSON the model writes) `stopReason` or `status` (an HTTP error) before a call; `requests` keeps what was sent.
 */
export async function startFakeClaude() {
  const fake = {
    url: '',
    /** @type {unknown} */
    reply: { items: [] },
    status: 200,
    stopReason: 'end_turn',
    /** @type {{ path: string, body: any }[]} */
    requests: [],
    close: async () => {
      server.closeAllConnections();
      server.close();
      await once(server, 'close');
    },
  };
  const server = createServer(async (request, response) => {
    let body = '';
    for await (const chunk of request) body += chunk;
    fake.requests.push({ path: request.url ?? '', body: JSON.parse(body) });
    response.writeHead(fake.status, { 'content-type': 'application/json' });
    response.end(JSON.stringify(fake.status === 200 ? message(fake.reply, fake.stopReason) : failure(fake.status)));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = /** @type {import('node:net').AddressInfo} */ (server.address());
  fake.url = `http://127.0.0.1:${address.port}`;
  return fake;
}

/** @param {unknown} reply @param {string} stopReason */
function message(reply, stopReason) {
  return {
    id: 'msg_fake',
    type: 'message',
    role: 'assistant',
    model: 'fake',
    content: [{ type: 'text', text: JSON.stringify(reply) }],
    stop_reason: stopReason,
    stop_sequence: null,
    usage: { input_tokens: 3500, output_tokens: 1000 },
  };
}

/** @param {number} status */
function failure(status) {
  return { type: 'error', error: { type: 'api_error', message: `fake error ${status}` } };
}
