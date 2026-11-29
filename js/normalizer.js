/**
 * @file normalizer.js
 * W 100% deterministyczny polski silnik normalizacji nazw produktów spożywczych (Zero-AI).
 * Warstwy:
 * 0. Ochrona jednostek/liczb (3,2%, 1.5l, 500g) i akronimów (UHT, BIO, XXL).
 * 1. Ochrona i kanonizacja fraz wielowyrazowych (serek wiejski vs serek żółty -> ser żółty).
 * 2. Kontekst przyimkowy (pierś z kurczaka, chleb z masłem) + stoplista wyjątków (ogórek, sernik, maślanka, wódka).
 * 3. Rozbudowany słownik zdrobnień, fleksji, aliasów potocznych (np. samodzielny "serek" -> "ser żółty")
 *    oraz przywracania polskich znaków diakrytycznych.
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
  'burrata', 'halloumi', 'oscypek', 'karkowka', 'lopatka', 'watrobka',
  'golonka', 'kajzerka', 'grahamka', 'zapiekanka', 'owsianka',
  'korniszon', 'korniszony', 'wloszczyzna', 'passata', 'pesto', 'skyr',
  'kopytka', 'kluseczki', 'zurek', 'bigos', 'leczo', 'gulasz', 'smalec',
  'batat', 'bataty', 'awokado', 'mango', 'kiwi', 'granat', 'limonka',
  'mandarynka', 'nektarynka', 'brzoskwinia', 'morela', 'czeresnia', 'wisnia',
]);

// Frazy wielowyrazowe dopasowywane przed analizą pojedynczych wyrazów (3-gramy i 2-gramy)
const PHRASE_GROUPS = [
  // Chronione nazwy serków i nabiału (muszą wejść PRZED mapowaniem samego "serek" -> "ser żółty")
  ['serek wiejski', 'serek wiejski', 'serka wiejskiego', 'serkiem wiejskim', 'serku wiejskim', 'serki wiejskie', 'serkow wiejskich'],
  ['serek homogenizowany', 'serek homogenizowany', 'serka homogenizowanego', 'serek homo', 'serka homo'],
  ['serek topiony', 'serek topiony', 'serka topionego', 'serki topione', 'serkow topionych'],
  ['serek kanapkowy', 'serek kanapkowy', 'serka kanapkowego', 'serek do smarowania'],
  ['serek śmietankowy', 'serek smietankowy', 'serka smietankowego', 'serek kremowy', 'serka kremowego'],
  ['serek twarogowy', 'serek twarogowy', 'serka twarogowego'],
  ['serek waniliowy', 'serek waniliowy', 'serka waniliowego'],
  ['serek truskawkowy', 'serek truskawkowy', 'serka truskawkowego'],
  ['serek czekoladowy', 'serek czekoladowy', 'serka czekoladowego'],
  ['serek ziołowy', 'serek ziolowy', 'serka ziolowego'],
  ['serek czosnkowy', 'serek czosnkowy', 'serka czosnkowego'],
  ['serek Almette', 'serek almette', 'serka almette'],
  ['serek Philadelphia', 'serek philadelphia', 'serka philadelphia'],

  // Kanonizacja serów (w tym odwrócona kolejność "żółty ser" / "biały ser")
  ['ser żółty', 'ser zolty', 'sera zoltego', 'serem zoltym', 'serek zolty', 'serka zoltego', 'serkiem zoltym', 'zolty ser', 'zoltego sera', 'zolty serek'],
  ['ser biały', 'ser bialy', 'sera bialego', 'serek bialy', 'serka bialego', 'bialy ser', 'bialego sera'],
  ['ser pleśniowy', 'ser plesniowy', 'sera plesniowego', 'serek plesniowy', 'serki plesniowe'],
  ['ser kozi', 'ser kozi', 'sera koziego', 'serek kozi', 'serka koziego'],
  ['ser feta', 'ser feta', 'sera feta', 'sera fety', 'ser fety'],
  ['ser edamski', 'ser edamski', 'sera edamskiego', 'serek edamski'],
  ['ser gouda', 'ser gouda', 'sera gouda', 'ser goudy'],
  ['ser cheddar', 'ser cheddar', 'sera cheddar', 'sera cheddara'],
  ['ser parmezan', 'ser parmezan', 'sera parmezanu'],
  ['ser mozzarella', 'ser mozzarella', 'sera mozzarella', 'sera mozzarelli'],
  ['ser halloumi', 'ser halloumi', 'sera halloumi'],
  ['ser koryciński', 'ser korycinski', 'sera korycinskiego'],
  ['ser w plastrach', 'ser w plastrach', 'sera w plastrach', 'serek w plastrach'],

  // Mleka, mleczka, jogurty, śmietany, masła
  ['mleko bez laktozy', 'mleko bez laktozy', 'mleka bez laktozy'],
  ['mleko owsiane', 'mleko owsiane', 'mleka owsianego', 'napoj owsiany', 'napoju owsianego'],
  ['mleko migdałowe', 'mleko migdalowe', 'mleka migdalowego', 'napoj migdalowy'],
  ['mleko sojowe', 'mleko sojowe', 'mleka sojowego', 'napoj sojowy'],
  ['mleko kokosowe', 'mleko kokosowe', 'mleka kokosowego'],
  ['mleczko kokosowe', 'mleczko kokosowe', 'mleczka kokosowego'],
  ['mleczko skondensowane', 'mleczko skondensowane', 'mleczka skondensowanego', 'mleko skondensowane', 'mleka skondensowanego'],
  ['mleczko zagęszczone', 'mleczko zageszczone', 'mleczka zageszczonego', 'mleko zageszczone'],
  ['ptasie mleczko', 'ptasie mleczko', 'ptasiego mleczka'],
  ['śmietanka kremówka', 'smietanka kremowka', 'smietanke kremowke', 'smietanka 30%', 'smietanka 36%', 'smietanka do ubijania', 'smietanka slodka', 'smietana kremowka'],
  ['śmietanka do kawy', 'smietanka do kawy', 'smietanke do kawy'],
  ['kwaśna śmietana', 'kwasna smietana', 'kwasnej smietany', 'kwasna smietane'],
  ['jogurt naturalny', 'jogurt naturalny', 'jogurtu naturalnego', 'jogurtem naturalnym', 'jogurcik naturalny'],
  ['jogurt grecki', 'jogurt grecki', 'jogurtu greckiego', 'jogurtem greckim'],
  ['jogurt pitny', 'jogurt pitny', 'jogurtu pitnego'],
  ['jogurt owocowy', 'jogurt owocowy', 'jogurtu owocowego'],
  ['masło klarowane', 'maslo klarowane', 'masla klarowanego', 'maselko klarowane', 'maselka klarowanego'],
  ['masło roślinne', 'maslo roslinne', 'masla roslinnego'],
  ['masło orzechowe', 'maslo orzechowe', 'masla orzechowego', 'maselko orzechowe'],
  ['masło ekstra', 'maslo ekstra', 'masla ekstra', 'maslo extra'],

  // Mięso, drób, wędliny i ryby
  ['mięso mielone', 'mieso mielone', 'miesa mielonego', 'miesem mielonym', 'mielone mieso', 'mielonego miesa'],
  ['mięso wołowe', 'mieso wolowe', 'miesa wolowego'],
  ['mięso wieprzowe', 'mieso wieprzowe', 'miesa wieprzowego'],
  ['mięso drobiowe', 'mieso drobiowe', 'miesa drobiowego'],
  ['pierś z kurczaka', 'piers z kurczaka', 'piersi z kurczaka', 'piersi kurczaka', 'piers kurczaka'],
  ['filet z kurczaka', 'filet z kurczaka', 'filety z kurczaka', 'fileta z kurczaka', 'filetow z kurczaka'],
  ['udko z kurczaka', 'udko z kurczaka', 'udka z kurczaka', 'udek z kurczaka'],
  ['skrzydełka z kurczaka', 'skrzydelka z kurczaka', 'skrzydel z kurczaka'],
  ['pierś z indyka', 'piers z indyka', 'piersi z indyka', 'piers indyka'],
  ['filet z indyka', 'filet z indyka', 'filety z indyka', 'fileta z indyka'],
  ['schab bez kości', 'schab bez kosci', 'schabu bez kosci'],
  ['karkówka bez kości', 'karkowka bez kosci', 'karkowki bez kosci', 'karkowke bez kosci'],
  ['szynka bez kości', 'szynka bez kosci', 'szynki bez kosci', 'szynke bez kosci'],
  ['łopatka wieprzowa', 'lopatka wieprzowa', 'lopatki wieprzowej', 'lopatke wieprzowa'],
  ['szynka parmeńska', 'szynka parmenska', 'szynke parmenska', 'szynki parmenskiej'],
  ['szynka konserwowa', 'szynka konserwowa', 'szynke konserwowa', 'szynki konserwowej'],
  ['szynka drobiowa', 'szynka drobiowa', 'szynke drobiowa', 'szynki drobiowej'],
  ['szynka z indyka', 'szynka z indyka', 'szynke z indyka', 'szynki z indyka'],
  ['szynka z kurczaka', 'szynka z kurczaka', 'szynke z kurczaka', 'szynki z kurczaka'],
  ['szynka wędzona', 'szynka wedzona', 'szynke wedzona', 'szynki wedzonej'],
  ['boczek wędzony', 'boczek wedzony', 'boczku wedzonego', 'boczkiem wedzonym'],
  ['boczek surowy', 'boczek surowy', 'boczku surowego'],
  ['kiełbasa biała', 'kielbasa biala', 'kielbase biala', 'kielbaska biala', 'biala kielbasa'],
  ['kiełbasa śląska', 'kielbasa slaska', 'kielbase slaska', 'kielbasy slaskiej'],
  ['kiełbasa podwawelska', 'kielbasa podwawelska', 'kielbase podwawelska', 'kielbasy podwawelskiej'],
  ['kiełbasa krakowska', 'kielbasa krakowska', 'kielbase krakowska', 'kielbasy krakowskiej'],
  ['kiełbasa wiejska', 'kielbasa wiejska', 'kielbase wiejska', 'kielbasy wiejskiej'],
  ['kiełbasa żywiecka', 'kielbasa zywiecka', 'kielbase zywiecka', 'kielbasy zywieckiej'],
  ['kiełbasa myśliwska', 'kielbasa mysliwska', 'kielbase mysliwska'],
  ['łosoś wędzony', 'losos wedzony', 'lososia wedzonego', 'wedzony losos'],
  ['łosoś świeży', 'losos swiezy', 'lososia swiezego'],
  ['makrela wędzona', 'makrela wedzona', 'makrele wedzona', 'makreli wedzonej', 'wedzona makrela'],
  ['śledzie wiejskie', 'sledzie wiejskie', 'sledzi wiejskich'],
  ['śledzie w oleju', 'sledzie w oleju', 'sledzi w oleju'],
  ['śledzie w śmietanie', 'sledzie w smietanie', 'sledzi w smietanie'],
  ['paluszki rybne', 'paluszki rybne', 'paluszkow rybnych'],

  // Pieczywo, wypieki, dania gotowe
  ['chleb tostowy', 'chleb tostowy', 'chleba tostowego', 'chlebek tostowy', 'chlebka tostowego'],
  ['chleb żytni', 'chleb zytni', 'chleba zytnego', 'chlebek zytni', 'chlebka zytnego'],
  ['chleb razowy', 'chleb razowy', 'chleba razowego', 'chlebek razowy'],
  ['chleb pszenny', 'chleb pszenny', 'chleba pszennego'],
  ['chleb na zakwasie', 'chleb na zakwasie', 'chleba na zakwasie'],
  ['bułka tarta', 'bulka tarta', 'bulke tarta', 'bulki tartej'],
  ['ciasto francuskie', 'ciasto francuskie', 'ciasta francuskiego'],
  ['ciasto na pizzę', 'ciasto na pizze', 'ciasta na pizze'],
  ['placki pita', 'placki pita', 'plackow pita', 'chlebki pita'],
  ['placki tortilla', 'placki tortilla', 'plackow tortilla'],
  ['drożdże świeże', 'drozdze swieze', 'drozdzy swiezych', 'swieze drozdze'],
  ['drożdże suche', 'drozdze suche', 'drozdzy suchych', 'suche drozdze'],
  ['zupka chińska', 'zupka chinska', 'zupke chinska', 'zupki chinskiej'],
  ['fasolka po bretońsku', 'fasolka po bretonsku', 'fasolke po bretonsku'],
  ['pierogi ruskie', 'pierogi ruskie', 'pierogow ruskich'],
  ['pierogi z mięsem', 'pierogi z miesem', 'pierogow z miesem'],
  ['pyzy z mięsem', 'pyzy z miesem', 'pyz z miesem'],
  ['kluski śląskie', 'kluski slaskie', 'klusek slaskich'],

  // Warzywa, przetwory, sosy, dodatki
  ['pomidorki koktajlowe', 'pomidorki koktajlowe', 'pomidorkow koktajlowych'],
  ['pomidorki cherry', 'pomidorki cherry', 'pomidorkow cherry'],
  ['pomidory malinowe', 'pomidory malinowe', 'pomidorow malinowych'],
  ['pomidory suszone', 'pomidory suszone', 'pomidorow suszonych'],
  ['pomidory krojone', 'pomidory krojone', 'pomidorow krojonych'],
  ['pomidory w puszce', 'pomidory w puszce', 'pomidorow w puszce'],
  ['passata pomidorowa', 'passata pomidorowa', 'passate pomidorowa', 'passaty pomidorowej'],
  ['przecier pomidorowy', 'przecier pomidorowy', 'przecieru pomidorowego'],
  ['koncentrat pomidorowy', 'koncentrat pomidorowy', 'koncentratu pomidorowego'],
  ['ogórki kiszone', 'ogorki kiszone', 'ogorkow kiszonych', 'ogorek kiszony', 'ogorka kiszonego'],
  ['ogórki konserwowe', 'ogorki konserwowe', 'ogorkow konserwowych', 'ogorek konserwowy'],
  ['ogórki małosolne', 'ogorki malosolne', 'ogorkow malosolnych'],
  ['ogórek zielony', 'ogorek zielony', 'ogorka zielonego', 'ogorek szklarniowy'],
  ['ogórek gruntowy', 'ogorek gruntowy', 'ogorka gruntowego'],
  ['kapusta kiszona', 'kapusta kiszona', 'kapuste kiszona', 'kapusty kiszonej'],
  ['kapusta pekińska', 'kapusta pekinska', 'kapuste pekinska', 'kapusty pekinskiej'],
  ['fasolka szparagowa', 'fasolka szparagowa', 'fasolke szparagowa', 'fasolki szparagowej'],
  ['sałata lodowa', 'salata lodowa', 'salate lodowa', 'salaty lodowej'],
  ['sałata masłowa', 'salata maslowa', 'salate maslowa', 'salaty maslowej'],
  ['sałata rzymska', 'salata rzymska', 'salate rzymska', 'salaty rzymskiej'],
  ['mix sałat', 'mix salat', 'miks salat'],
  ['warzywa na patelnię', 'warzywa na patelnie', 'warzyw na patelnie'],
  ['mrożona włoszczyzna', 'mrozona wloszczyzna', 'mrozonej wloszczyzny', 'wloszczyzna mrozona'],
  ['płatki owsiane', 'platki owsiane', 'platkow owsianych'],
  ['płatki kukurydziane', 'platki kukurydziane', 'platkow kukurydzianych'],
  ['oliwa z oliwek', 'oliwa z oliwek', 'oliwe z oliwek', 'oliwy z oliwek'],
  ['sos sojowy', 'sos sojowy', 'sosu sojowego'],
  ['sos rybny', 'sos rybny', 'sosu rybnego'],
  ['sos czosnkowy', 'sos czosnkowy', 'sosu czosnkowego'],
  ['sos pomidorowy', 'sos pomidorowy', 'sosu pomidorowego'],
  ['sos tatarski', 'sos tatarski', 'sosu tatarskiego'],
  ['sos chrzanowy', 'sos chrzanowy', 'sosu chrzanowego'],
  ['pesto zielone', 'pesto zielone', 'pesto bazyliowe'],
  ['pesto czerwone', 'pesto czerwone'],
  ['sok pomarańczowy', 'sok pomaranczowy', 'soku pomaranczowego'],
  ['sok jabłkowy', 'sok jablkowy', 'soku jablkowego'],
  ['woda gazowana', 'woda gazowana', 'wode gazowana', 'wody gazowanej'],
  ['woda niegazowana', 'woda niegazowana', 'wode niegazowana', 'wody niegazowanej'],
  ['Coca-Cola Zero', 'coca cola zero', 'cola zero', 'coli zero'],
  ['Coca-Cola', 'coca cola', 'coca coli'],
];

// Samodzielne skróty/zdrobnienia (mapowane TYLKO gdy stanowią całą nazwę produktu, bez dodatkowych słów)
const STANDALONE_ALIASES = new Map([
  ['serek', 'ser żółty'],
  ['serka', 'ser żółty'],
  ['serku', 'ser żółty'],
  ['serkiem', 'ser żółty'],
  ['tostowy', 'chleb tostowy'],
  ['tostowego', 'chleb tostowy'],
  ['mielone', 'mięso mielone'],
  ['mielonego', 'mięso mielone'],
  ['mielonym', 'mięso mielone'],
]);

// Słownik jednowyrazowy: [kanon, ...formy_bez_ogonkow]
const WORD_GROUPS = [
  // Pieczywo i wypieki
  ['chleb', 'chleb', 'chleba', 'chlebie', 'chlebem', 'chlebowi', 'chlebek', 'chlebka', 'chlebku', 'chlebkiem', 'chlebik', 'chlebus', 'chlebusia'],
  ['bułka', 'bulka', 'bulke', 'bulce', 'buleczka', 'buleczke', 'buleczce'],
  ['bułki', 'bulki', 'bulek', 'buleczki', 'buleczek', 'buleczkami'],
  ['kajzerka', 'kajzerka', 'kajzerke'],
  ['kajzerki', 'kajzerki', 'kajzerek'],
  ['grahamka', 'grahamka', 'grahamke'],
  ['grahamki', 'grahamki', 'grahamek'],
  ['bagietka', 'bagietka', 'bagietke', 'bagietki', 'bagieteczka', 'bagieteczke'],
  ['chałka', 'chalka', 'chalke', 'chalki', 'chaleczka', 'chaleczke'],
  ['rogalik', 'rogalik', 'rogalika', 'rogalek', 'rogalka'],
  ['rogaliki', 'rogaliki', 'rogalikow', 'rogalki'],
  ['drożdżówka', 'drozdzowka', 'drozdzowke', 'drozdzowki'],
  ['drożdże', 'drozdze', 'drozdzy', 'drozdzami', 'drozdz'],
  ['zakwas', 'zakwas', 'zakwasu', 'zakwasem'],
  ['pita', 'pita', 'pite', 'pity'],
  ['tortilla', 'tortilla', 'tortille', 'tortilli'],
  ['tosty', 'tosty', 'tostow'],
  ['płatki', 'platki', 'platkow'],
  ['owsianka', 'owsianka', 'owsianke', 'owsianki'],

  // Nabiał, sery i tłuszcze
  ['ser', 'ser', 'sera', 'serem', 'serze'],
  ['serek', 'serek', 'serka', 'serku', 'serkiem'],
  ['sery', 'sery', 'serow'],
  ['mozzarella', 'mozzarella', 'mozzarelle', 'mozzarelli'],
  ['feta', 'feta', 'fete', 'fety'],
  ['gouda', 'gouda', 'goude', 'goudy'],
  ['cheddar', 'cheddar', 'cheddara', 'cheddaru'],
  ['parmezan', 'parmezan', 'parmezanu', 'parmezanem'],
  ['camembert', 'camembert', 'camemberta'],
  ['oscypek', 'oscypek', 'oscypka', 'oscypkiem'],
  ['oscypki', 'oscypki', 'oscypkow'],
  ['mascarpone', 'mascarpone'],
  ['ricotta', 'ricotta', 'ricotte', 'ricotty'],
  ['burrata', 'burrata', 'burrate', 'burraty'],
  ['halloumi', 'halloumi'],
  ['skyr', 'skyr', 'skyra', 'skyru', 'skyrem'],
  ['mleko', 'mleko', 'mleka', 'mlekiem', 'mleku', 'mleczko', 'mleczka', 'mleczku', 'mleczkiem'],
  ['masło', 'maslo', 'masla', 'maslem', 'masle', 'maselko', 'maselka', 'maselku', 'maselkiem'],
  ['twaróg', 'twarog', 'twarogu', 'twarogiem', 'twarozek', 'twarozku', 'twarozkiem'],
  ['śmietana', 'smietana', 'smietane', 'smietany', 'smietanie', 'smietanka', 'smietanke', 'smietanki'],
  ['kefir', 'kefir', 'kefiru', 'kefirem', 'kefirze', 'kefirek', 'kefirka', 'kefirku', 'kefirkiem'],
  ['jogurt', 'jogurt', 'jogurtu', 'jogurtem', 'jogurcie', 'jogurcik', 'jogurcika', 'jogurciku', 'jogurcikiem'],
  ['jogurty', 'jogurty', 'jogurtow', 'jogurciki'],
  ['maślanka', 'maslanka', 'maslanke', 'maslanki', 'maslaneczka', 'maslaneczke'],
  ['margaryna', 'margaryna', 'margaryne', 'margaryny', 'margarynka', 'margarynke'],
  ['smalec', 'smalec', 'smalcu', 'smalcem'],

  // Jaja (z zachowaniem liczby gramatycznej)
  ['jajko', 'jajko', 'jajo', 'jajkiem', 'jajeczko', 'jajeczkiem'],
  ['jajka', 'jajka', 'jaja', 'jajek', 'jajeczka', 'jajeczek', 'jajeczkami'],

  // Mięso, wędliny, ryby
  ['mięso', 'mieso', 'miesa', 'miesem', 'miesko', 'mieska'],
  ['szynka', 'szynka', 'szynke', 'szynki', 'szynce', 'szyneczka', 'szyneczke', 'szyneczki', 'szyneczce', 'szynusia'],
  ['kiełbasa', 'kielbasa', 'kielbase', 'kielbasy', 'kielbasie', 'kielbaska', 'kielbaske'],
  ['kiełbaski', 'kielbaski', 'kielbasek'],
  ['parówka', 'parowka', 'parowke', 'parowce', 'paroweczka', 'paroweczke'],
  ['parówki', 'parowki', 'parowek', 'paroweczki', 'paroweczek'],
  ['wędlina', 'wedlina', 'wedline', 'wedliny', 'wedlinka', 'wedlinke'],
  ['boczek', 'boczek', 'boczku', 'boczkiem', 'boczuniek', 'boczus', 'boczusia'],
  ['kabanos', 'kabanos', 'kabanosa', 'kabanosem', 'kabanosek', 'kabanoska'],
  ['kabanosy', 'kabanosy', 'kabanosow', 'kabanoski', 'kabanoskow'],
  ['salami', 'salami'],
  ['krakowska', 'krakowska', 'krakowskiej', 'krakowske'],
  ['podwawelska', 'podwawelska', 'podwawelskiej'],
  ['śląska', 'slaska', 'slaskiej'],
  ['kaszanka', 'kaszanka', 'kaszanke', 'kaszanki'],
  ['kurczak', 'kurczak', 'kurczaka', 'kurczakiem', 'kurczaczek', 'kurczaczka'],
  ['indyk', 'indyk', 'indyka', 'indykiem', 'indyczek', 'indyczka'],
  ['wołowina', 'wolowina', 'wolowine', 'wolowiny'],
  ['wieprzowina', 'wieprzowina', 'wieprzowine', 'wieprzowiny'],
  ['drób', 'drob', 'drobiu'],
  ['pierś', 'piers', 'piersi'],
  ['filet', 'filet', 'fileta', 'filetu', 'filetem'],
  ['filety', 'filety', 'filetow'],
  ['udko', 'udko', 'udka'],
  ['skrzydełka', 'skrzydelka', 'skrzydelek', 'skrzydelko'],
  ['schab', 'schab', 'schabu', 'schabem', 'schabik', 'schabika'],
  ['karkówka', 'karkowka', 'karkowke', 'karkowki'],
  ['łopatka', 'lopatka', 'lopatke', 'lopatki'],
  ['polędwica', 'poledwica', 'poledwice', 'poledwicy', 'poledwiczka', 'poledwiczke'],
  ['żeberka', 'zeberka', 'zeberek'],
  ['golonka', 'golonka', 'golonke', 'golonki'],
  ['wątróbka', 'watrobka', 'watrobke', 'watrobki'],
  ['pasztet', 'pasztet', 'pasztetu', 'pasztetem', 'pasztecik'],
  ['łosoś', 'losos', 'lososia', 'lososiem', 'lososik', 'lososika'],
  ['śledź', 'sledz', 'sledzia', 'sledziem', 'sledzik', 'sledzika'],
  ['śledzie', 'sledzie', 'sledzi', 'sledziki', 'sledzikow'],
  ['tuńczyk', 'tunczyk', 'tunczyka', 'tunczykiem', 'tunczyczek', 'tunczyczka'],
  ['dorsz', 'dorsz', 'dorsza', 'dorszem', 'dorszyk', 'dorszyka'],
  ['makrela', 'makrela', 'makrele', 'makreli'],
  ['pstrąg', 'pstrag', 'pstraga', 'pstragiem'],
  ['krewetki', 'krewetki', 'krewetek'],
  ['ryba', 'ryba', 'rybe', 'ryby', 'rybie', 'rybka', 'rybke'],
  ['ryby', 'ryby', 'ryb', 'rybki', 'rybek'],

  // Warzywa i zioła
  ['pomidor', 'pomidor', 'pomidora', 'pomidorem', 'pomidorek', 'pomidorka', 'pomidorkiem'],
  ['pomidory', 'pomidory', 'pomidorow', 'pomidorki', 'pomidorkow'],
  ['ogórek', 'ogorek', 'ogorka', 'ogorkiem', 'ogoreczek', 'ogoreczka', 'ogoreczkiem'],
  ['ogórki', 'ogorki', 'ogorkow', 'ogoreczki', 'ogoreczkow'],
  ['korniszony', 'korniszony', 'korniszonow', 'korniszon', 'korniszona'],
  ['marchewka', 'marchewka', 'marchewke', 'marchewce', 'marcheweczka', 'marcheweczke', 'marchew', 'marchwi'],
  ['marchewki', 'marchewki', 'marchewek', 'marcheweczki', 'marcheweczek'],
  ['ziemniak', 'ziemniak', 'ziemniaka', 'ziemniakiem', 'ziemniaczek', 'ziemniaczka', 'ziemniaczkiem'],
  ['ziemniaki', 'ziemniaki', 'ziemniakow', 'ziemniaczki', 'ziemniaczkow'],
  ['bataty', 'bataty', 'batatow', 'batat', 'batata'],
  ['cebula', 'cebula', 'cebule', 'cebuli', 'cebulka', 'cebulke', 'cebuleczka', 'cebuleczke'],
  ['czosnek', 'czosnek', 'czosnku', 'czosnkiem', 'czosneczek', 'czosneczku'],
  ['papryka', 'papryka', 'papryke', 'papryki', 'papryczka', 'papryczke'],
  ['sałata', 'salata', 'salate', 'salaty', 'salacie'],
  ['sałatka', 'salatka', 'salatke', 'salatki'],
  ['szpinak', 'szpinak', 'szpinaku', 'szpinakiem'],
  ['rukola', 'rukola', 'rukole', 'rukoli'],
  ['roszponka', 'roszponka', 'roszponke', 'roszponki'],
  ['jarmuż', 'jarmuz', 'jarmuzu'],
  ['kapusta', 'kapusta', 'kapuste', 'kapusty', 'kapuscie', 'kapustka', 'kapustke'],
  ['kalafior', 'kalafior', 'kalafiora', 'kalafiorem', 'kalafiorek', 'kalafiorka'],
  ['brokuł', 'brokul', 'brokula', 'brokulem', 'brokulek', 'brokulka'],
  ['brokuły', 'brokuly', 'brokulow', 'brokulki'],
  ['cukinia', 'cukinia', 'cukinie', 'cukinii', 'cukinka', 'cukinke'],
  ['bakłażan', 'baklazan', 'baklazana', 'baklazanem'],
  ['dynia', 'dynia', 'dynie', 'dyni'],
  ['burak', 'burak', 'buraka', 'buraczek', 'buraczka'],
  ['buraki', 'buraki', 'burakow', 'buraczki', 'buraczkow'],
  ['seler', 'seler', 'selera', 'selerem'],
  ['por', 'por', 'pora', 'porem'],
  ['pietruszka', 'pietruszka', 'pietruszke', 'pietruszki'],
  ['włoszczyzna', 'wloszczyzna', 'wloszczyzne', 'wloszczyzny'],
  ['rzodkiewka', 'rzodkiewka', 'rzodkiewke', 'rzodkieweczka', 'rzodkieweczke'],
  ['rzodkiewki', 'rzodkiewki', 'rzodkiewek', 'rzodkieweczki'],
  ['pieczarka', 'pieczarka', 'pieczarke', 'pieczareczka'],
  ['pieczarki', 'pieczarki', 'pieczarek', 'pieczareczki'],
  ['kukurydza', 'kukurydza', 'kukurydze', 'kukurydzy'],
  ['groszek', 'groszek', 'groszku'],
  ['fasola', 'fasola', 'fasole', 'fasoli'],
  ['fasolka', 'fasolka', 'fasolke', 'fasolki'],
  ['ciecierzyca', 'ciecierzyca', 'ciecierzyce', 'ciecierzycy'],
  ['soczewica', 'soczewica', 'soczewice', 'soczewicy'],
  ['szparagi', 'szparagi', 'szparagow'],
  ['oliwki', 'oliwki', 'oliwek'],
  ['awokado', 'awokado'],
  ['imbir', 'imbir', 'imbiru'],
  ['koperek', 'koperek', 'koperku', 'koperkiem', 'kopereczek', 'kopereczku'],
  ['szczypiorek', 'szczypiorek', 'szczypiorku', 'szczypiorkiem', 'szczypioreczek'],
  ['bazylia', 'bazylia', 'bazylie', 'bazylii'],
  ['kolendra', 'kolendra', 'kolendre', 'kolendry'],
  ['mięta', 'mieta', 'miete', 'miety'],

  // Owoce
  ['jabłko', 'jablko', 'jablkiem', 'jabluszko', 'jabluszkiem'],
  ['jabłka', 'jablka', 'jablek', 'jabluszka', 'jabluszek'],
  ['banan', 'banan', 'banana', 'bananem', 'bananek', 'bananka'],
  ['banany', 'banany', 'bananow', 'bananki', 'banankow'],
  ['cytryna', 'cytryna', 'cytryne', 'cytryny', 'cytrynka', 'cytrynke'],
  ['limonka', 'limonka', 'limonke', 'limonki'],
  ['pomarańcza', 'pomarancza', 'pomarancze', 'pomaranczy', 'pomaranczka', 'pomaranczke'],
  ['pomarańcze', 'pomarancze', 'pomaranczy'],
  ['mandarynki', 'mandarynki', 'mandarynek', 'mandarynka', 'mandarynke'],
  ['grejpfrut', 'grejpfrut', 'grejpfruta'],
  ['truskawka', 'truskawka', 'truskawke', 'truskaweczka', 'truskaweczke'],
  ['truskawki', 'truskawki', 'truskawek', 'truskaweczki', 'truskaweczek'],
  ['maliny', 'maliny', 'malin', 'malinki', 'malinek'],
  ['borówki', 'borowki', 'borowek', 'boroweczki', 'boroweczek'],
  ['jagody', 'jagody', 'jagod'],
  ['jeżyny', 'jezyny', 'jezyn'],
  ['gruszka', 'gruszka', 'gruszke', 'gruszeczka', 'gruszeczke'],
  ['gruszki', 'gruszki', 'gruszek', 'gruszeczki'],
  ['śliwki', 'sliwki', 'sliwek', 'sliweczki', 'sliweczek'],
  ['winogrona', 'winogrona', 'winogron'],
  ['brzoskwinie', 'brzoskwinie', 'brzoskwin', 'brzoskwinia'],
  ['nektarynki', 'nektarynki', 'nektarynek', 'nektarynka'],
  ['morele', 'morele', 'moreli', 'morela'],
  ['wiśnie', 'wisnie', 'wisni'],
  ['czereśnie', 'czeresnie', 'czeresni'],
  ['ananas', 'ananas', 'ananasa'],
  ['mango', 'mango'],
  ['kiwi', 'kiwi'],
  ['arbuz', 'arbuz', 'arbuza'],
  ['melon', 'melon', 'melona'],

  // Spiżarnia, przetwory, słodycze, napoje, dania
  ['passata', 'passata', 'passate', 'passaty'],
  ['hummus', 'hummus', 'hummusu', 'humus', 'humusu'],
  ['pesto', 'pesto'],
  ['tofu', 'tofu'],
  ['sernik', 'sernik', 'sernika', 'sernikiem', 'serniczek', 'serniczka'],
  ['piernik', 'piernik', 'piernika', 'piernikiem', 'pierniczek', 'pierniczka'],
  ['pierniczki', 'pierniki', 'piernikow', 'pierniczki', 'pierniczkow'],
  ['ciasto', 'ciasto', 'ciasta', 'ciastem'],
  ['ciastko', 'ciastko', 'ciasteczko'],
  ['ciastka', 'ciastka', 'ciastek', 'ciasteczka', 'ciasteczek'],
  ['pączek', 'paczek', 'paczka'],
  ['pączki', 'paczki', 'paczkow'],
  ['czekolada', 'czekolada', 'czekolade', 'czekolady'],
  ['czekoladka', 'czekoladka', 'czekoladke'],
  ['czekoladki', 'czekoladki', 'czekoladek'],
  ['lody', 'lody', 'lodow'],
  ['miód', 'miod', 'miodu', 'miodem', 'miodek', 'miodku'],
  ['dżem', 'dzem', 'dzemu', 'dzemem', 'dzemik', 'dzemiku'],
  ['powidła', 'powidla', 'powidel'],
  ['konfitura', 'konfitura', 'konfiture', 'konfitury'],
  ['majonez', 'majonez', 'majonezu', 'majonezem', 'majonezik', 'majoneziku'],
  ['ketchup', 'ketchup', 'ketchupu', 'keczup', 'keczupu', 'ketchupik', 'keczupik'],
  ['musztarda', 'musztarda', 'musztarde', 'musztardy', 'musztardka'],
  ['chrzan', 'chrzan', 'chrzanu', 'chrzanem'],
  ['ćwikła', 'cwikla', 'cwikle', 'cwikly'],
  ['sos', 'sos', 'sosu', 'sosem', 'sosik', 'sosiku'],
  ['olej', 'olej', 'oleju'],
  ['oliwa', 'oliwa', 'oliwe', 'oliwy'],
  ['mąka', 'maka', 'make', 'maki'],
  ['cukier', 'cukier', 'cukru'],
  ['ryż', 'ryz', 'ryzu'],
  ['makaron', 'makaron', 'makaronu'],
  ['kasza', 'kasza', 'kasze', 'kaszy'],
  ['zupa', 'zupa', 'zupe', 'zupy', 'zupie', 'zupka', 'zupke'],
  ['rosół', 'rosol', 'rosolu', 'rosolem'],
  ['żurek', 'zurek', 'zurku'],
  ['barszcz', 'barszcz', 'barszczu'],
  ['bigos', 'bigos', 'bigosu'],
  ['leczo', 'leczo'],
  ['gulasz', 'gulasz', 'gulaszu'],
  ['gołąbki', 'golabki', 'golabkow'],
  ['naleśniki', 'nalesniki', 'nalesnikow'],
  ['kopytka', 'kopytka', 'kopytek'],
  ['pizza', 'pizza', 'pizze', 'pizzy'],
  ['zapiekanka', 'zapiekanka', 'zapiekanke', 'zapiekanki'],
  ['kotlet', 'kotlet', 'kotleta', 'kotletem', 'kotlecik', 'kotlecika'],
  ['kotlety', 'kotlety', 'kotletow', 'kotleciki', 'kotlecikow'],
  ['pierogi', 'pierogi', 'pierogow', 'pierozki', 'pierozkow'],
  ['sok', 'sok', 'soku', 'sokiem', 'soczek', 'soczku'],
  ['woda', 'woda', 'wode', 'wody'],
  ['cola', 'cola', 'cole', 'coli'],
  ['herbata', 'herbata', 'herbate', 'herbaty'],
  ['kawa', 'kawa', 'kawe', 'kawy'],
  ['piwo', 'piwo', 'piwa'],
  ['wino', 'wino', 'wina'],
  ['wódka', 'wodka', 'wodke', 'wodki'],

  // Przymiotniki kuchenne (odmiana + ogonki)
  ['żółty', 'zolty', 'zoltego', 'zoltem'],
  ['żółta', 'zolta', 'zoltej'],
  ['żółte', 'zolte'],
  ['biały', 'bialy', 'bialego'],
  ['biała', 'biala', 'bialej'],
  ['białe', 'biale'],
  ['świeży', 'swiezy', 'swiezego'],
  ['świeża', 'swieza', 'swiezej'],
  ['świeże', 'swieze'],
  ['wędzony', 'wedzony', 'wedzonego'],
  ['wędzona', 'wedzona', 'wedzonej'],
  ['wędzone', 'wedzone'],
  ['kiszony', 'kiszony', 'kiszonego'],
  ['kiszona', 'kiszona', 'kiszonej'],
  ['kiszone', 'kiszone', 'kiszonych'],
  ['konserwowy', 'konserwowy', 'konserwowego'],
  ['konserwowa', 'konserwowa', 'konserwowej'],
  ['konserwowe', 'konserwowe', 'konserwowych'],
  ['małosolne', 'malosolne', 'malosolnych'],
  ['mrożony', 'mrozony', 'mrozonego'],
  ['mrożona', 'mrozona', 'mrozonej'],
  ['mrożone', 'mrozone', 'mrozonych'],
  ['żytni', 'zytni', 'zytniego'],
  ['pszenny', 'pszenny', 'pszennego'],
  ['razowy', 'razowy', 'razowego'],
  ['tostowy', 'tostowy', 'tostowego'],
  ['pełnoziarnisty', 'pelnoziarnisty', 'pelnoziarnistego'],
  ['półtłusty', 'poltlusty', 'poltlustego'],
  ['odtłuszczony', 'odtluszczony', 'odtluszczonego'],
  ['wiejski', 'wiejski', 'wiejskiego'],
  ['naturalny', 'naturalny', 'naturalnego'],
  ['grecki', 'grecki', 'greckiego'],
  ['drobiowa', 'drobiowa', 'drobiowej'],
  ['wieprzowa', 'wieprzowa', 'wieprzowej'],
  ['wołowa', 'wolowa', 'wolowej'],
  ['słodki', 'slodki', 'slodkiego'],
  ['kwaśna', 'kwasna', 'kwasnej'],
  ['ziołowy', 'ziolowy', 'ziolowego'],
  ['czosnkowy', 'czosnkowy', 'czosnkowego'],
  ['pomidorowy', 'pomidorowy', 'pomidorowego'],
  ['pomidorowa', 'pomidorowa', 'pomidorowej'],
  ['kokosowe', 'kokosowe', 'kokosowego'],
  ['owsiane', 'owsiane', 'owsianego'],
  ['migdałowe', 'migdalowe', 'migdalowego'],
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
 * Samodzielne zdrobnienia takie jak "serek" rozwija do pełnej nazwy ("ser żółty"),
 * ale chroni frazy wielowyrazowe ("serek wiejski", "serek topiony", "serek z ziołami").
 * @param {string} rawText
 * @returns {string}
 */

// Prywatny słownik użytkownika (ładowany z localStorage przez app.js)
const USER_CUSTOM_ALIASES = new Map();

/**
 * Podpina prywatny słownik skrótów użytkownika (np. po ręcznej edycji nazwy produktu).
 * @param {Record<string, string> | Map<string, string>} aliases
 */
export function setUserAliases(aliases) {
  USER_CUSTOM_ALIASES.clear();
  if (!aliases) return;
  const entries = aliases instanceof Map ? Array.from(aliases.entries()) : Object.entries(aliases);
  for (const [k, v] of entries) {
    if (typeof k !== 'string' || typeof v !== 'string') continue;
    const key = foldPolish(k).replace(/\s+/g, ' ').trim();
    const val = v.replace(/\s+/g, ' ').trim();
    if (key.length >= 2 && val) {
      USER_CUSTOM_ALIASES.set(key, val);
    }
  }
}

/**
 * Zwraca kopię aktywnego prywatnego słownika skrótów użytkownika.
 * @returns {Record<string, string>}
 */
export function getUserAliases() {
  return Object.fromEntries(USER_CUSTOM_ALIASES.entries());
}

export function normalizeProductName(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) return '';
  const words = rawText.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';

  const tokens = words.map((orig) => ({
    orig,
    fold: foldPolish(orig),
  }));

  // Warstwa 0.5: prywatny słownik użytkownika (samouczące się skróty z localStorage)
  const fullFolded = tokens.map((t) => t.fold).join(' ');
  if (USER_CUSTOM_ALIASES.has(fullFolded)) {
    return USER_CUSTOM_ALIASES.get(fullFolded);
  }

  // Samodzielne skróty/zdrobnienia (np. samo "serek" -> "ser żółty", samo "mielone" -> "mięso mielone")
  if (tokens.length === 1 && STANDALONE_ALIASES.has(tokens[0].fold)) {
    return STANDALONE_ALIASES.get(tokens[0].fold);
  }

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
