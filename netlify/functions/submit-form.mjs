import { privacyNoticeApproved } from '../../scripts/privacy-status.mjs';

export const config = {
  path: '/.netlify/functions/submit-form',
  rateLimit: { windowLimit: 5, windowSize: 60, aggregateBy: ['ip', 'domain'] }
};

const MAX = 8192;
const professions = new Set(['pokryvac','fasadnik','tesar','sadrokartonar','svarec','zamecnik','potrubar','monter','zednik','jine']);
const fields = new Set(['name','phone','profession','message','website']);
const response = (status, data, extra = {}) => new Response(JSON.stringify(data), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extra }
});
const fail = (status, message) => response(status, { ok: false, message });
class InputError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const email = v => typeof v === 'string' && v.length <= 254 &&
  /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(v);
function settings(env) {
  const port = Number(env.SMTP_PORT || 587);
  const from = env.FROM_EMAIL || env.SMTP_USER;
  if (!email(env.TO_EMAIL) || !email(from) || !env.SMTP_USER || !env.SMTP_PASS ||
      typeof env.SMTP_HOST !== 'string' || !/^[A-Za-z0-9.-]+$/.test(env.SMTP_HOST) ||
      ![465,587].includes(port)) return null;
  return { to: env.TO_EMAIL, from, port, host: env.SMTP_HOST, user: env.SMTP_USER, pass: env.SMTP_PASS };
}
async function boundedJSON(req) {
  if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers.get('content-type') || ''))
    throw new InputError(415, 'Neplatný formát. Přílohy nyní nepřijímáme.');
  const declared = req.headers.get('content-length');
  if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > MAX))
    throw new InputError(413, 'Zpráva je příliš dlouhá.');
  const reader = req.body?.getReader();
  if (!reader) throw new InputError(400, 'Prázdná zpráva.');
  let total = 0, parts = [];
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX) { await reader.cancel(); throw new InputError(413, 'Zpráva je příliš dlouhá.'); }
      parts.push(Buffer.from(value));
    }
  } finally { reader.releaseLock(); }
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(parts)));
  } catch { throw new InputError(400, 'Neplatná zpráva.'); }
}
function validate(data) {
  if (!data || Array.isArray(data) || typeof data !== 'object' ||
      Object.keys(data).some(k => !fields.has(k)) ||
      Object.values(data).some(v => typeof v !== 'string'))
    throw new InputError(400, 'Neplatná pole formuláře.');
  if (data.website) throw new InputError(400, 'Žádost se nepodařilo ověřit.');
  const name = (data.name || '').trim(), phone = (data.phone || '').trim();
  const profession = data.profession || '', message = (data.message || '').trim();
  const digits = phone.replace(/\D/g,'');
  if (name.length < 2 || name.length > 100 || /[\x00-\x1f\x7f]/.test(name) ||
      phone.length > 30 || !/^\+?[0-9 ()-]+$/.test(phone) || digits.length < 9 || digits.length > 15 ||
      !professions.has(profession) || message.length > 1000 ||
      /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(message))
    throw new InputError(400, 'Zkontrolujte jméno, telefon, profesi a délku zprávy.');
  return { name, phone, profession, message };
}
export async function sendRecruitmentMail(config, data) {
  const {default: nodemailer} = await import('nodemailer');
  const transport = nodemailer.createTransport({
    host: config.host, port: config.port, secure: config.port === 465,
    requireTLS: config.port === 587, auth: { user: config.user, pass: config.pass },
    connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 15000,
    disableFileAccess: true, disableUrlAccess: true
  });
  const result = await transport.sendMail({
    from: { name: 'Akademie práce – nábor', address: config.from },
    to: config.to,
    subject: 'Nový zájem o spolupráci z webu',
    text: ['Jméno: '+data.name, 'Telefon: '+data.phone, 'Profese: '+data.profession, 'Zpráva: '+data.message].join('\n'),
    disableFileAccess: true, disableUrlAccess: true
  });
  if (!Array.isArray(result.accepted) || !result.accepted.some(x => String(x).toLowerCase() === config.to.toLowerCase()))
    throw new Error('recipient_not_accepted');
}
export function makeHandler({env=process.env, mail=sendRecruitmentMail, approved=privacyNoticeApproved} = {}) {
  return async request => {
    const url = new URL(request.url);
    // Only the production hostname and known Netlify project hostname. No external
    // preview origins unless separately designed with fake mail settings.
    const hosts = new Set(['https://akademieprace.cz', 'https://www.akademieprace.cz', 'https://naborovy-web-remeslnici.netlify.app']);
    const cfg = settings(env);
    const enabled = approved === true && env.RECRUITMENT_FORM_ENABLED === 'true' && Boolean(cfg);
    if (!hosts.has(url.origin)) return fail(403, 'Tato adresa není určena pro nábor.');
    if (request.method === 'GET') return response(200, { enabled });
    if (request.method !== 'POST') return response(405, {ok:false, message:'Nepovolená metoda.'}, {Allow:'GET, POST'});
    if (request.headers.get('origin') !== url.origin) return fail(403, 'Nepovolený původ žádosti.');
    if (!enabled) return fail(503, 'Formulář je dočasně vypnutý. Zavolejte nám, prosím.');
    try {
      const data = validate(await boundedJSON(request));
      await mail(cfg, data);
      return response(200, {ok:true, message:'Děkujeme, žádost byla odeslána.'});
    } catch (error) {
      if (error instanceof InputError) return fail(error.status, error.message);
      // Do not log request data, SMTP server errors, recipient or credentials.
      console.warn('Recruitment form delivery failed');
      return fail(502, 'Odeslání nepotvrzeno. Zavolejte nám nebo to zkuste později.');
    }
  };
}
export default makeHandler();
