# Akademie práce — připravená bezpečná oprava

Náborový web se samostatnou kontaktní funkcí. Oprava není nasazená.
- Původní telefon +420 722 466 877, správný odkaz tel.
- Formulář vypnutý při neověřeném nastavení; telefon funguje bez JavaScriptu.
- Pouze textový první kontakt; žádné CV ani jiné přílohy, žádný klientem určený příjemce.
- Node 22+, npm ci, npm test, npm run build. Výstup `dist` obsahuje jen veřejné HTML; funkce je mimo publish adresář.
- Netlify nastavuje rychlost volání funkce na IP/doménu; ověřit v nasazení.
- Proměnné pouze na serveru: SMTP_HOST, SMTP_PORT (465/587), SMTP_USER, SMTP_PASS, FROM_EMAIL (volitelně), TO_EMAIL (povinný jeden konkrétní příjemce).
- Aktivace příjmu: až po schválení správce, schránky a zásad, nahrazení dočasné stránky skutečným oznámením podle čl. 13 GDPR, změně `scripts/privacy-status.mjs` na true, Netlify runtime `RECRUITMENT_FORM_ENABLED=true`. Jinak formulář zůstane zavřený.
- Nezveřejňovat neautorizované fotografie či údaje; před návratem CV řešit bezpečné uložení a skutečnou kontrolu příloh. Žádné skutečné SMTP testy bez souhlasu.
