import { resolve } from 'node:path';
import { openDatabase, createStudioServer } from './app.ts';
import { createPolicyImporter, readPolicySources } from './policyImport.ts';
import { credentialStore } from './credentials.ts';
import { credentialProfiles } from './policyConnections.ts';
import { connectionStore } from './policyConnections.ts';

const port = Number(process.env.STUDIO_API_PORT ?? 8787);
const db = openDatabase(resolve(process.env.STUDIO_DATA_DIR ?? '.studio-data', 'studio.sqlite'));
const credentials = credentialStore(db, resolve(process.env.STUDIO_DATA_DIR ?? '.studio-data'), credentialProfiles);
const connections = connectionStore(db, readPolicySources(resolve(process.env.STUDIO_POLICY_SOURCES ?? '.studio-data/policy-sources.json')), () => [...credentialProfiles(), ...credentials.list()]);
const host = process.env.STUDIO_API_HOST ?? '127.0.0.1';
const server = createStudioServer({ db, credentials, connections, policyImporter: createPolicyImporter(connections.list, undefined, credentials.prepare), allowLocalSetup: process.env.STUDIO_LOCAL_SETUP === '1' && ['127.0.0.1', '::1', 'localhost'].includes(host), dist: resolve('dist'), secureCookies: process.env.STUDIO_SECURE_COOKIES === '1' });
server.listen(port, host, () => console.info(`Studio server listening on port ${port}.`));
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => server.close(() => { db.close(); process.exit(0); }));
