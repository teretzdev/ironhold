import fs from 'node:fs';
import validator from 'gltf-validator';

const file = process.argv[2];
const report = await validator.validateBytes(new Uint8Array(fs.readFileSync(file)), { uri: file, maxIssues: 20 });
const { numErrors, numWarnings } = report.issues;
console.log(`${file}  errors ${numErrors} · warnings ${numWarnings}`);
for (const m of report.issues.messages.slice(0, 10)) console.log(`  [${m.severity}] ${m.code} ${m.pointer || ''} :: ${m.message}`);
if (numErrors > 0) process.exit(1);
