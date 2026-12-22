# Project Two — CRM

Interní týmové CRM studia Project Two: dashboard s finančními metrikami, LinkedIn sales pipeline (Kanban / seznam) a ochrana proti duplicitnímu oslovení klientů.

Vše běží jen na GitHubu a jen v tomto jednom repozitáři — žádná další služba. Web hostuje GitHub Pages, data jsou zašifrovaná v souboru `crm.json` na větvi `crm-data` a tým se přihlašuje jménem a heslem.

React 18 · Vite · Tailwind CSS · Framer Motion · GitHub Pages + GitHub API

## Dva režimy

- **Demo** — lokální vývoj bez nastavení. Ukázková data, uložená jen v prohlížeči, bez přihlášení.
- **Týmový** — nasazená verze. Přihlášení jménem a heslem, sdílená data, synchronizace každých 20 s.

## Zprovoznění pro tým (dělá jen vlastník, jednou)

1. **GitHub Pages** — v *Settings → Pages* zvolte *Source: GitHub Actions*. Web běží na `https://ggbosky.github.io/projectwodashboard/`.
2. **Token** — na [github.com/settings/personal-access-tokens/new](https://github.com/settings/personal-access-tokens/new) vytvořte *fine-grained token*:
   - *Repository access* → *Only select repositories* → `projectwodashboard`
   - *Permissions* → *Repository permissions* → *Contents* → *Read and write*
   - platnost co nejdelší — po vypršení je potřeba nastavení zopakovat
3. **První nastavení** — otevřete web, vložte token a založte svůj účet (jméno + heslo).

## Účty, admin a bezpečnost

- **Účty zakládá jen admin** (Správa týmu → Přidat člena). Registrace ani kód týmu nejsou. Heslo jde vygenerovat tlačítkem vedle pole.
- **Hesla**: min. 12 znaků, nesmí obsahovat jméno ani běžná slova, kratší než 16 znaků musí kombinovat typy znaků. Klíč z hesla se odvozuje PBKDF2-SHA256 s 1 000 000 iteracemi.
- **Přihlášení** platí do zavření okna. Volba „Zapamatovat na tomto zařízení“ ho podrží 30 dní, uložené zašifrované klíčem zařízení, který nejde z prohlížeče vyexportovat.
- **Po 5 chybných pokusech** se přihlášení na zařízení na chvíli zablokuje.
- **Content Security Policy**: stránka smí spouštět jen vlastní skripty a posílat data jen na `api.github.com`.
- **Bezpečnostní reset** (Správa týmu, dole): nový GitHub token, nový klíč dat, nová hesla, jen vybraní členové. Historie dat na větvi `crm-data` se smaže, klienti odebraných členů se uvolní. Po resetu je potřeba na GitHubu **smazat starý token** — až pak je odebraný člen odříznutý úplně.
- **Můj profil** (ikona palety) — zobrazované jméno, role, barva, avatar, rozložení dashboardu, změna hesla.

## Cold calleři

Caller se přihlašuje na stejné adrese jako tým, ale vidí jen vlastní klienty ve fázích „Chtějí návrh“ a „Jdou na schůzku“ a svůj profil (jméno, příjmení, věk, kraj a město, telefon, číslo účtu pro výplaty, fotka).

- **Oddělená data:** každý caller má vlastní šifrovací klíč a soubor `callers/<id>.json` v soukromém repozitáři `projectwo-callers`. Data týmu ani ostatních callerů rozšifrovat nemůže.
- **Oddělený token:** calleři zapisují tokenem, který vidí jen repozitář callerů — k webu ani k datům týmu se nedostanou.
- **Admin** (tlačítko „Calleři“) zakládá účty, vidí profily a čísla účtů, nastavuje hesla a přebírá klienty callerů do CRM (karta pak nese štítek „Caller: …“).
- **Nastavení (jednou):** založit soukromý repozitář `projectwo-callers`, přidat ho do tokenu týmu a vytvořit druhý token jen pro tento repozitář (Contents: Read and write), který se vloží v „Calleři“.
- Po odebrání callera vyměňte token callerů („Vyměnit token callerů“), jinak by mohl dál zapisovat (ne číst) do repozitáře callerů.

## Jak přihlášení a šifrování funguje

Bez serveru není kde heslo ověřit, proto heslo slouží jako šifrovací klíč:

- `users.json` na větvi `crm-data` obsahuje pro každého člena GitHub token a datový klíč, zamčené jeho heslem (PBKDF2 + AES-GCM). Správné heslo je odemkne, špatné ne.
- `crm.json` na větvi `crm-data` je celý zašifrovaný datovým klíčem (AES-256-GCM).

Omezení bez serveru: `users.json` je veřejně čitelný a hesla z něj jde zkoušet offline, takže síla hesel je hlavní ochrana. Admin práva hlídá aplikace, ne server — všichni členové sdílejí stejný přístup k datům.

## Bezpečnostní kontrola (prosinec 2026)

| Oblast | Stav |
|---|---|
| Tokeny / klíče v kódu a historii Gitu | žádné |
| Databáze | data i účty šifrované (AES-256-GCM, PBKDF2); veřejný je jen zašifrovaný obsah |
| Debug režim, source mapy, `console.log` v sestavení | žádné |
| Zranitelné závislosti (`npm audit`) | 0 |
| XSS | React escapuje výstup; žádné `innerHTML`; CSP povoluje jen vlastní skripty a GitHub API |
| Clickjacking | aplikace se v cizím `<iframe>` nespustí |
| Odkazy a fotky z dat | jen ověřené `https://` odkazy a vložené obrázky `data:image/…` |
| Přihlášení | silná hesla, zámek po 5 pokusech, odhlášení po 8 h nečinnosti (bez „zapamatovat“) |
| GitHub Actions | akce připnuté na přesné commity, minimální oprávnění pro každý krok |
| Desktopová aplikace | izolovaný kontext, sandbox, žádná oprávnění zařízení, žádná navigace mimo CRM |

Co aplikace bez serveru vyřešit nemůže: `users.json` je veřejně čitelný (hesla jde zkoušet offline — proto přísná pravidla na hesla) a admin práva hlídá klient. Po odchodu člena je nutný bezpečnostní reset s novým tokenem.

## Jak ukládání funguje

- Každé uložení je commit na větvi `crm-data`, takže historie změn je v Gitu.
- Když dva lidé uloží současně, aplikace načte verzi kolegy a vlastní změny přehraje nad ní — nic se nepřepíše.
- Člen týmu se do přehledu zapíše sám při prvním přihlášení.

## Lokální vývoj

```bash
npm install
npm run dev
```

Pro týmový režim lokálně zkopírujte `.env.example` jako `.env.local`.

## Kde co je

- `src/data.js` — fáze, balíčky, kurzy a demo data
- `src/store.js` — přihlášení, načítání, ukládání a synchronizace přes GitHub API
- `src/auth.js` — šifrování tokenu a dat
- `src/components/ui.jsx` — logo (`LogoMark`); originál je v `public/logo-mark.png`
