import Fastify from 'fastify';

const HOST = '127.0.0.1';
const PORT = 3000;

const app = Fastify();

app.get('/healthz', (_request, reply) => reply.code(200).send());

await app.listen({ host: HOST, port: PORT });
console.log(`kcalshot: http://${HOST}:${PORT}`);
