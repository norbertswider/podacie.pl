/**
 * @file normalizer.js
 * W 100% deterministyczny polski silnik normalizacji nazw produktów spożywczych (Zero-AI).
 * Warstwy:
 * 0. Ochrona jednostek/liczb (3,2%, 1.5l, 500g) i akronimów (UHT, BIO, XXL).
 * 1. Ochrona i kanonizacja fraz wielowyrazowych (serek wiejski vs serek zolty -> ser żółty).
 * 2. Kontekst przyimkowy (pierś z kurczaka, chleb z masłem) + stoplista wyjątków (ogórek, sernik, maślanka, wódka).
 * 3. Słownik zdrobnień, fleksji i przywracania polskich znaków diakrytycznych.
 * 4. Bezpieczny lematyzer sufiksowy fallback dla nieznanych słów spoza słownika.
 */

/**
 * Składa polskie znaki diakrytyczne 1:1 bez utraty długości ciągu.
 * @param {string} text
 * @returns {string}
 */
export function foldPolish(text) {
  let out = '';
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const lower = ch.toLowerCase();
    const mapped =
      lower === 'ą' ? 'a' :
      lower === 'ć' ? 'c' :
      lower === 'ę' ? 'e' :
      lower === 'ł' ? 'l' :
      lower === 'ń' ? 'n' :
      lower === 'ó' ? 'o' :
      lower === 'ś' ? 's' :
      lower === 'ź' || lower === 'ż' ? 'z' :
      lower;
    out += mapped.length === 1 ? mapped : ' ';
  }
  return out;
}

const PREPOSITIONS = new Set([
  'z', 'ze', 'do', 'na', 'bez', 'od', 'dla', 'po', 'w', 'we', 'o', 'pod', 'nad', 'przed', 'przy', 'za', 'u',
]);

// Słowa, których nie wolno redukować regułami sufiksowymi (historyczne zdrobnienia, naczynia, inne znaczenia)
const PROTECTED_WORDS = new Set([
  'ogorek', 'ogorki', 'bulka', 'bulki', 'marchewka', 'marchewki',
  'parowka', 'parowki', 'boczek', 'czosnek', 'koperek', 'szczypiorek',
  'groszek', 'fasolka', 'rzodkiewka', 'rzodkiewki', 'pietruszka',
  'brukselka', 'truskawka', 'truskawki', 'borowka', 'borowki',
  'porzeczka', 'porzeczki', 'gruszka', 'gruszki', 'sliwka', 'sliwki',
  'oliwka', 'oliwki', 'krewetka', 'krewetki', 'szprotka', 'szprotki',
  'rogalik', 'rogaliki', 'paczek', 'paczki', 'placek', 'placki',
  'rozek', 'rozki', 'ciastko', 'ciastka', 'jajko', 'jajka',
  'maslo', 'mleko', 'sernik', 'serniki', 'twaroznik', 'piernik',
  'maslanka', 'serwatka', 'jajecznica', 'szynkowar', 'chlebownik',
  'maselniczka', 'mlecznik', 'pomidorowka', 'ogorkowa', 'kartoflanka',
  'grochowka', 'kaszanka', 'pasztetowka', 'czekoladka', 'czekoladki',
  'makaronik', 'makaroniki', 'krowka', 'krowki', 'paluszek', 'paluszki',
  'babeczka', 'babeczki', 'pasztecik', 'paszteciki', 'wodka', 'wodki',
  'mascarpone', 'guacamole', 'brie', 'latte', 'puree', 'cheesecake',
  'olej', 'klej', 'tofu', 'tiramisu', 'ricotta', 'mozzarella', 'feta', 'gouda',
  'camembert', 'cheddar', 'parmezan', 'hummus', 'ketchup', 'majonez',
]);

// Frazy wielowyrazowe dopasowywane przed analizą pojedynczych wyrazów (3-gramy i 2-gramy)
const PHRASE_GROUPS = [
  // Chronione nazwy serków i nabiału
  ['serek wiejski', 'serek wiejski', 'serka wiejskiego', 'serkiem wiejskim'],
  ['serek homogenizowany', 'serek homogenizowany', 'serka homogenizowanego'],
  ['serek topiony', 'serek topiony', 'serka topionego'],
  ['serek kanapkowy', 'serek kanapkowy', 'serka kanapkowego'],
  ['serek śmietankowy', 'serek smietankowy', 'serka smietankowego'],
  ['serek twarogowy', 'serek twarogowy', 'serka twarogowego'],
  ['serek waniliowy', 'serek waniliowy', 'serka waniliowego'],

  // Kanonizacja serków / serów na właściwą nazwę z polskimi znakami
  ['ser żółty', 'ser zolty', 'sera zoltego', 'serek zolty', 'serka zoltego', 'serkiem zoltym'],
  ['ser biały', 'ser bialy', 'sera bialego', 'serek bialy', 'serka bialego'],
  ['ser pleśniowy', 'ser plesniowy', 'sera plesniowego', 'serek plesniowy'],

  // Mleczka o odrębnym znaczeniu kulinarnym
  ['mleczko kokosowe', 'mleczko kokosowe', 'mleczka kokosowego'],
  ['mleczko skondensowane', 'mleczko skondensowane', 'mleczka skondensowanego'],
  ['mleczko zagęszczone', 'mleczko zageszczone', 'mleczka zageszczonego'],
  ['ptasie mleczko', 'ptasie mleczko', 'ptasiego mleczka'],

  // Śmietanka 30%/36%/do kawy vs zwykła śmietana
  ['śmietanka kremówka', 'smietanka kremowka', 'smietanke kremowke', 'smietanka 30%', 'smietanka 36%', 'smietanka do ubijania', 'smietanka slodka'],
  ['śmietanka do kawy', 'smietanka do kawy', 'smietanke do kawy'],

  // Popularne kolokacje kuchenne
  ['pomidorki koktajlowe', 'pomidorki koktajlowe', 'pomidorkow koktajlowych'],
  ['pomidorki cherry', 'pomidorki cherry', 'pomidorkow cherry'],
  ['masło klarowane', 'maslo klarowane', 'masla klarowanego', 'maselko klarowane', 'maselka klarowanego'],
  ['zupka chińska', 'zupka chinska', 'zupke chinska', 'zupki chinskiej'],
  ['kiełbasa biała', 'kielbasa biala', 'kielbase biala', 'kielbaska biala'],
  ['fasolka szparagowa', 'fasolka szparagowa', 'fasolke szparagowa', 'fasolki szparagowej'],
  ['fasolka po bretońsku', 'fasolka po bretonsku', 'fasolke po bretonsku'],
  ['płatki owsiane', 'platki owsiane', 'platkow owsianych'],
  ['płatki kukurydziane', 'platki kukurydziane', 'platkow kukurydzianych'],
  ['pierś z kurczaka', 'piers z kurczaka', 'piersi z kurczaka'],
  ['pierś z indyka', 'piers z indyka', 'piersi z indyka'],
  ['oliwa z oliwek', 'oliwa z oliwek', 'oliwe z oliwek'],
  ['jogurt naturalny', 'jogurt naturalny', 'jogurtu naturalnego', 'jogurtem naturalnym'],
  ['jogurt grecki', 'jogurt grecki', 'jogurtu greckiego', 'jogurtem greckim'],
  ['szynka parmeńska', 'szynka parmenska', 'szynke parmenska', 'szynki parmenskiej'],
  ['szynka konserwowa', 'szynka konserwowa', 'szynke konserwowa', 'szynki konserwowej'],
  ['chleb żytni', 'chleb zytni', 'chleba zytnego', 'chlebek zytni', 'chlebka zytnego'],
  ['masło roślinne', 'maslo roslinne', 'masla roslinnego'],
  ['mleko kokosowe', 'mleko kokosowe', 'mleka kokosowego'],
];

// Słownik jednowyrazowy: [kanon, ...formy_bez_ogonkow]
const WORD_GROUPS = [
  // Pieczywo
  ['chleb', 'chleb', 'chleba', 'chlebie', 'chlebem', 'chlebowi', 'chlebek', 'chlebka', 'chlebku', 'chlebkiem', 'chlebik', 'chlebus', 'chlebusia'],
  ['bułka', 'bulka', 'bulke', 'bulce', 'buleczka', 'buleczke', 'buleczce'],
  ['bułki', 'bulki', 'bulek', 'buleczki', 'buleczek', 'buleczkami'],
  ['bagietka', 'bagietka', 'bagietke', 'bagietki', 'bagieteczka', 'bagieteczke'],
  ['chałka', 'chalka', 'chalke', 'chalki', 'chaleczka', 'chaleczke'],
  ['rogalik', 'rogalik', 'rogalika', 'rogalek', 'rogalka'],
  ['rogaliki', 'rogaliki', 'rogalikow', 'rogalki'],
  ['drożdżówka', 'drozdzowka', 'drozdzowke', 'drozdzowki'],

  // Nabiał i tłuszcze
  ['ser', 'ser', 'sera', 'serem', 'serze'],
  ['serek', 'serek', 'serka', 'serku', 'serkiem'],
  ['mleko', 'mleko', 'mleka', 'mlekiem', 'mleku', 'mleczko', 'mleczka', 'mleczku', 'mleczkiem'],
  ['masło', 'maslo', 'masla', 'maslem', 'masle', 'maselko', 'maselka', 'maselku', 'maselkiem'],
  ['twaróg', 'twarog', 'twarogu', 'twarogiem', 'twarozek', 'twarozku', 'twarozkiem'],
  ['śmietana', 'smietana', 'smietane', 'smietany', 'smietanie', 'smietanka', 'smietanke', 'smietanki'],
  ['kefir', 'kefir', 'kefiru', 'kefirem', 'kefirze', 'kefirek', 'kefirka', 'kefirku', 'kefirkiem'],
  ['jogurt', 'jogurt', 'jogurtu', 'jogurtem', 'jogurcie', 'jogurcik', 'jogurcika', 'jogurciku', 'jogurcikiem'],
  ['maślanka', 'maslanka', 'maslanke', 'maslanki', 'maslaneczka', 'maslaneczke'],
  ['margaryna', 'margaryna', 'margaryne', 'margaryny', 'margarynka', 'margarynke'],

  // Jaja (z zachowaniem liczby gramatycznej)
  ['jajko', 'jajko', 'jajo', 'jajkiem', 'jajeczko', 'jajeczkiem'],
  ['jajka', 'jajka', 'jaja', 'jajek', 'jajeczka', 'jajeczek', 'jajeczkami'],

  // Mięso, wędliny, ryby
  ['szynka', 'szynka', 'szynke', 'szynki', 'szynce', 'szyneczka', 'szyneczke', 'szyneczki', 'szyneczce', 'szynusia'],
  ['kiełbasa', 'kielbasa', 'kielbase', 'kielbasy', 'kielbasie', 'kielbaska', 'kielbaske'],
  ['kiełbaski', 'kielbaski', 'kielbasek'],
  ['parówka', 'parowka', 'parowke', 'parowce', 'paroweczka', 'paroweczke'],
  ['parówki', 'parowki', 'parowek', 'paroweczki', 'paroweczek'],
  ['wędlina', 'wedlina', 'wedline', 'wedliny', 'wedlinka', 'wedlinke'],
  ['boczek', 'boczek', 'boczku', 'boczkiem', 'boczuniek', 'boczus', 'boczusia'],
  ['kabanos', 'kabanos', 'kabanosa', 'kabanosem', 'kabanosek', 'kabanoska'],
  ['kabanosy', 'kabanosy', 'kabanosow', 'kabanoski', 'kabanoskow'],
  ['kurczak', 'kurczak', 'kurczaka', 'kurczakiem', 'kurczaczek', 'kurczaczka'],
  ['indyk', 'indyk', 'indyka', 'indykiem', 'indyczek', 'indyczka'],
  ['pierś', 'piers', 'piersi'],
  ['schab', 'schab', 'schabu', 'schabem', 'schabik', 'schabika'],
  ['polędwica', 'poledwica', 'poledwice', 'poledwicy', 'poledwiczka', 'poledwiczke'],
  ['pasztet', 'pasztet', 'pasztetu', 'pasztetem'],
  ['łosoś', 'losos', 'lososia', 'lososiem', 'lososik', 'lososika'],
  ['śledź', 'sledz', 'sledzia', 'sledziem', 'sledzik', 'sledzika'],
  ['śledzie', 'sledzie', 'sledzi', 'sledziki', 'sledzikow'],
  ['tuńczyk', 'tunczyk', 'tunczyka', 'tunczykiem', 'tunczyczek', 'tunczyczka'],
  ['dorsz', 'dorsz', 'dorsza', 'dorszem', 'dorszyk', 'dorszyka'],
  ['ryba', 'ryba', 'rybe', 'ryby', 'rybie', 'rybka', 'rybke'],
  ['ryby', 'ryby', 'ryb', 'rybki', 'rybek'],

  // Warzywa
  ['pomidor', 'pomidor', 'pomidora', 'pomidorem', 'pomidorek', 'pomidorka', 'pomidorkiem'],
  ['pomidory', 'pomidory', 'pomidorow', 'pomidorki', 'pomidorkow'],
  ['ogórek', 'ogorek', 'ogorka', 'ogorkiem', 'ogoreczek', 'ogoreczka', 'ogoreczkiem'],
  ['ogórki', 'ogorki', 'ogorkow', 'ogoreczki', 'ogoreczkow'],
  ['marchewka', 'marchewka', 'marchewke', 'marchewce', 'marcheweczka', 'marcheweczke', 'marchew', 'marchwi'],
  ['marchewki', 'marchewki', 'marchewek', 'marcheweczki', 'marcheweczek'],
  ['ziemniak', 'ziemniak', 'ziemniaka', 'ziemniakiem', 'ziemniaczek', 'ziemniaczka', 'ziemniaczkiem'],
  ['ziemniaki', 'ziemniaki', 'ziemniakow', 'ziemniaczki', 'ziemniaczkow'],
  ['cebula', 'cebula', 'cebule', 'cebuli', 'cebulka', 'cebulke', 'cebuleczka', 'cebuleczke'],
  ['czosnek', 'czosnek', 'czosnku', 'czosnkiem', 'czosneczek', 'czosneczku'],
  ['papryka', 'papryka', 'papryke', 'papryki', 'papryczka', 'papryczke'],
  ['sałata', 'salata', 'salate', 'salaty', 'salacie'],
  ['sałatka', 'salatka', 'salatke', 'salatki'],
  ['kapusta', 'kapusta', 'kapuste', 'kapusty', 'kapuscie', 'kapustka', 'kapustke'],
  ['kalafior', 'kalafior', 'kalafiora', 'kalafiorem', 'kalafiorek', 'kalafiorka'],
  ['brokuł', 'brokul', 'brokula', 'brokulem', 'brokulek', 'brokulka'],
  ['brokuły', 'brokuly', 'brokulow', 'brokulki'],
  ['cukinia', 'cukinia', 'cukinie', 'cukinii', 'cukinka', 'cukinke'],
  ['rzodkiewka', 'rzodkiewka', 'rzodkiewke', 'rzodkieweczka', 'rzodkieweczke'],
  ['rzodkiewki', 'rzodkiewki', 'rzodkiewek', 'rzodkieweczki'],
  ['pieczarka', 'pieczarka', 'pieczarke', 'pieczareczka'],
  ['pieczarki', 'pieczarki', 'pieczarek', 'pieczareczki'],
  ['koperek', 'koperek', 'koperku', 'koperkiem', 'kopereczek', 'kopereczku'],
  ['szczypiorek', 'szczypiorek', 'szczypiorku', 'szczypiorkiem', 'szczypioreczek'],

  // Owoce
  ['jabłko', 'jablko', 'jablkiem', 'jabluszko', 'jabluszkiem'],
  ['jabłka', 'jablka', 'jablek', 'jabluszka', 'jabluszek'],
  ['banan', 'banan', 'banana', 'bananem', 'bananek', 'bananka'],
  ['banany', 'banany', 'bananow', 'bananki', 'banankow'],
  ['cytryna', 'cytryna', 'cytryne', 'cytryny', 'cytrynka', 'cytrynke'],
  ['pomarańcza', 'pomarancza', 'pomarancze', 'pomaranczy', 'pomaranczka', 'pomaranczke'],
  ['truskawka', 'truskawka', 'truskawke', 'truskaweczka', 'truskaweczke'],
  ['truskawki', 'truskawki', 'truskawek', 'truskaweczki', 'truskaweczek'],
  ['maliny', 'maliny', 'malin', 'malinki', 'malinek'],
  ['borówki', 'borowki', 'borowek', 'boroweczki', 'boroweczek'],
  ['gruszka', 'gruszka', 'gruszke', 'gruszeczka', 'gruszeczke'],
  ['gruszki', 'gruszki', 'gruszek', 'gruszeczki'],
  ['śliwki', 'sliwki', 'sliwek', 'sliweczki', 'sliweczek'],

  // Słodycze, dodatki, napoje, dania
  ['sernik', 'sernik', 'sernika', 'sernikiem', 'serniczek', 'serniczka'],
  ['piernik', 'piernik', 'piernika', 'piernikiem', 'pierniczek', 'pierniczka'],
  ['pierniczki', 'pierniki', 'piernikow', 'pierniczki', 'pierniczkow'],
  ['ciasto', 'ciasto', 'ciasta', 'ciastem'],
  ['ciastko', 'ciastko', 'ciasteczko'],
  ['ciastka', 'ciastka', 'ciastek', 'ciasteczka', 'ciasteczek'],
  ['czekolada', 'czekolada', 'czekolade', 'czekolady'],
  ['czekoladka', 'czekoladka', 'czekoladke'],
  ['czekoladki', 'czekoladki', 'czekoladek'],
  ['miód', 'miod', 'miodu', 'miodem', 'miodek', 'miodku'],
  ['dżem', 'dzem', 'dzemu', 'dzemem', 'dzemik', 'dzemiku'],
  ['majonez', 'majonez', 'majonezu', 'majonezem', 'majonezik', 'majoneziku'],
  ['ketchup', 'ketchup', 'ketchupu', 'keczup', 'keczupu', 'ketchupik', 'keczupik'],
  ['musztarda', 'musztarda', 'musztarde', 'musztardy', 'musztardka'],
  ['sos', 'sos', 'sosu', 'sosem', 'sosik', 'sosiku'],
  ['zupa', 'zupa', 'zupe', 'zupy', 'zupie', 'zupka', 'zupke'],
  ['kotlet', 'kotlet', 'kotleta', 'kotletem', 'kotlecik', 'kotlecika'],
  ['kotlety', 'kotlety', 'kotletow', 'kotleciki', 'kotlecikow'],
  ['pierogi', 'pierogi', 'pierogow', 'pierozki', 'pierozkow'],
  ['sok', 'sok', 'soku', 'sokiem', 'soczek', 'soczku'],
  ['woda', 'woda', 'wode', 'wody'],
  ['wódka', 'wodka', 'wodke', 'wodki'],

  // Przymiotniki kuchenne (odmiana + ogonki)
  ['żółty', 'zolty', 'zoltego', 'zoltem'],
  ['żółta', 'zolta', 'zoltej'],
  ['żółte', 'zolte'],
  ['biały', 'bialy', 'bialego'],
  ['świeży', 'swiezy', 'swiezego'],
  ['wędzony', 'wedzony', 'wedzonego'],
  ['wędzona', 'wedzona', 'wedzonej'],
  ['wędzone', 'wedzone'],
  ['żytni', 'zytni', 'zytniego'],
  ['pszenny', 'pszenny', 'pszennego'],
  ['półtłusty', 'poltlusty', 'poltlustego'],
  ['odtłuszczony', 'odtluszczony', 'odtluszczonego'],
];

const PHRASE_CANONICAL_MAP = new Map();
for (const [canonical, ...variants] of PHRASE_GROUPS) {
  for (const v of variants) {
    PHRASE_CANONICAL_MAP.set(v, canonical);
  }
}

const WORD_CANONICAL_MAP = new Map();
for (const [canonical, ...forms] of WORD_GROUPS) {
  for (const f of forms) {
    if (!WORD_CANONICAL_MAP.has(f)) {
      WORD_CANONICAL_MAP.set(f, canonical);
    }
  }
}

const SAFE_DIMINUTIVE_SUFFIX_GUARD = /(?:nik|czyk|wik|arek|onek|inek|anek|aszek|uszek)$/;

/**
 * Fallbackowa lematyzacja sufiksowa dla pojedynczego słowa spoza słownika.
 * Działa wyłącznie na nieskonfigurowanych w słowniku tokenach (>= 5 znaków) poza kontekstem przyimkowym.
 * @param {string} orig
 * @param {string} fold
 * @returns {string}
 */
function applySuffixFallback(orig, fold) {
  if (orig.length < 5 || PROTECTED_WORDS.has(fold)) return orig;

  // 1. Zdrobnienia na -eczka -> -ka, -eczki -> -ki, -eczek -> -ek
  if (/^[a-z]{3,}eczka$/.test(fold)) {
    return `${orig.slice(0, -5)}ka`;
  }
  if (/^[a-z]{3,}eczki$/.test(fold)) {
    return `${orig.slice(0, -5)}ki`;
  }
  if (/^[a-z]{3,}eczek$/.test(fold)) {
    return `${orig.slice(0, -5)}ek`;
  }

  // 2. Biernik r.ż. "-kę" / "-ke" po spółgłosce ("bagietke" -> "bagietka", "kalarepke" -> "kalarepka")
  if (/^[a-z]+[bcdfghjklmnprstwz]k[eę]$/.test(fold)) {
    return `${orig.slice(0, -1)}a`;
  }

  // 3. Zdrobnienia na -czka / -czek po samogłosce ("buraczek" -> "burak")
  if (/^[a-z]{2,}[aeiouy]czek$/.test(fold) && !SAFE_DIMINUTIVE_SUFFIX_GUARD.test(fold)) {
    return `${orig.slice(0, -4)}k`;
  }
  if (/^[a-z]{2,}[aeiouy]czki$/.test(fold)) {
    return `${orig.slice(0, -4)}ki`;
  }

  // 4. Twarde zdrobnienie na -ek po twardej spółgłosce (np. "bananek" -> "banan", "kalafiorek" -> "kalafior")
  if (/^[a-z]{3,}[bpfwmdtrl]ek$/.test(fold) && !SAFE_DIMINUTIVE_SUFFIX_GUARD.test(fold)) {
    return orig.slice(0, -2);
  }

  // 5. Biernik r.ż. na "-ę" ("cukinię" -> "cukinia", "kapustę" -> "kapusta")
  if (/ę$/i.test(orig)) {
    return `${orig.slice(0, -1)}a`;
  }

  // 6. Przymiotniki odmienione: -ą -> -a, -(k|g)iego -> -i, -ego -> -y, -(k|g)iej -> -a, -ej -> -a
  if (/ą$/i.test(orig) && orig.length >= 4) {
    return `${orig.slice(0, -1)}a`;
  }
  if (/(k|g)iego$/i.test(orig) && orig.length >= 7) {
    return `${orig.slice(0, -4)}i`;
  }
  if (/ego$/i.test(orig) && orig.length >= 6) {
    return `${orig.slice(0, -3)}y`;
  }
  if (/(k|g)iej$/i.test(orig) && orig.length >= 6) {
    return `${orig.slice(0, -3)}a`;
  }
  if (/(?:n|w|z|r|l|t|d|s)ej$/i.test(orig) && orig.length >= 6) {
    return `${orig.slice(0, -2)}a`;
  }

  return orig;
}

/**
 * Normalizuje wyczyszczoną z fillerów nazwę produktu (zdrobnienia, przypadki, ogonki).
 * Zachowuje nazwy własne, akronimy (UHT/BIO), jednostki (3,2%, 1.5l) i frazy po przyimkach.
 * @param {string} rawText
 * @returns {string}
 */
export function normalizeProductName(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) return '';
  const words = rawText.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';

  const tokens = words.map((orig) => ({
    orig,
    fold: foldPolish(orig),
  }));

  const out = [];
  let inPrepositionalTail = false;
  let i = 0;

  while (i < tokens.length) {
    // Warstwa 1: dopasowanie fraz 3-wyrazowych i 2-wyrazowych
    if (!inPrepositionalTail && i + 2 < tokens.length) {
      const tri = `${tokens[i].fold} ${tokens[i + 1].fold} ${tokens[i + 2].fold}`;
      if (PHRASE_CANONICAL_MAP.has(tri)) {
        out.push(PHRASE_CANONICAL_MAP.get(tri));
        i += 3;
        continue;
      }
    }
    if (!inPrepositionalTail && i + 1 < tokens.length) {
      const bi = `${tokens[i].fold} ${tokens[i + 1].fold}`;
      if (PHRASE_CANONICAL_MAP.has(bi)) {
        out.push(PHRASE_CANONICAL_MAP.get(bi));
        i += 2;
        continue;
      }
    }

    const { orig, fold } = tokens[i];

    // Wykrycie przyimka w środku nazwy ("Pierś z kurczaka", "Chleb z masłem")
    if (i > 0 && PREPOSITIONS.has(fold)) {
      inPrepositionalTail = true;
      out.push(orig);
      i += 1;
      continue;
    }

    // Warstwa 0: liczby/jednostki i krótkie akronimy (UHT, BIO, XXL)
    if (/\d/.test(orig) || /^[A-ZĄĆĘŁŃÓŚŹŻ]{2,5}$/.test(orig)) {
      out.push(orig);
      i += 1;
      continue;
    }

    // Po przyimku nie sprowadzamy kolejnego wyrazu do mianownika
    if (inPrepositionalTail) {
      out.push(orig);
      i += 1;
      continue;
    }

    // Warstwa 2: słownik tematyczny + odtwarzanie polskich znaków
    if (WORD_CANONICAL_MAP.has(fold)) {
      out.push(WORD_CANONICAL_MAP.get(fold));
      i += 1;
      continue;
    }

    // Warstwa 3: bezpieczny stemmer fallback dla wyrazów spoza słownika
    out.push(applySuffixFallback(orig, fold));
    i += 1;
  }

  return out.join(' ');
}
