import { mkdir, copyFile, rm, readFile } from 'node:fs/promises';
import { privacyNoticeApproved } from './privacy-status.mjs';
const output = new URL('../dist/', import.meta.url);
if (privacyNoticeApproved) {
  const notice = await readFile(new URL('../ochrana-osobnich-udaju.html', import.meta.url), 'utf8');
  if (/DOPLNIT|NEPUBLIKOVAT|DRAFT_SECURITY_GATE/.test(notice)) throw Error('Privacy notice is not final.');
}
await rm(output, { recursive:true, force:true });
await mkdir(output, {recursive:true});
for (const name of ['index.html','naborovy-web.html','ochrana-osobnich-udaju.html']) {
  await copyFile(new URL('../'+name, import.meta.url), new URL(name, output));
}
