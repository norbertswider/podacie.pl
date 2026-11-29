/**
 * @file products-db.js
 * Szybka, w 100% lokalna baza popularnych produktów spożywczych z polskich sklepów
 * (Biedronka, Lidl, Dino, Żabka, Carrefour, Auchan) z precyzyjnymi emotkami i kategoriami.
 *
 * Format CSV wewnątrz modułu (kanon;emoji;kategoria;aliasy_po_przecinku) łączy:
 * - prostotę edycji jak zwykły plik CSV (1 linia = 1 produkt),
 * - zerowe ryzyko błędów sieciowych (brak fetch(), działa zawsze offline i w testach Node),
 * - błyskawiczny odczyt O(1) przez skompilowane mapy Map przy starcie modułu.
 */

export const PRODUCTS_CSV = `
mleko;🥛;dairy;mleko,mleka,mlekiem,mleku,mleczko,mleko uht,mleko prawdziwe,laciate,mleczna dolina,pilos
mleko bez laktozy;🥛;dairy;mleko bez laktozy,mleka bez laktozy
mleko owsiane;🥛;dairy;mleko owsiane,mleka owsianego,napoj owsiany,napoju owsianego,oatly,alpro owsiane
mleko migdałowe;🥛;dairy;mleko migdalowe,mleka migdalowego,napoj migdalowy,alpro migdalowe
mleko sojowe;🥛;dairy;mleko sojowe,mleka sojowego,napoj sojowy,alpro sojowe
mleko kokosowe;🥥;dairy;mleko kokosowe,mleka kokosowego,napoj kokosowy
mleczko kokosowe;🥥;dairy;mleczko kokosowe,mleczka kokosowego
mleczko skondensowane;🥛;dairy;mleczko skondensowane,mleczka skondensowanego,mleko skondensowane,mleka skondensowanego
mleczko zagęszczone;🥛;dairy;mleczko zageszczone,mleczka zageszczonego,mleko zageszczone
śmietana;🥛;dairy;smietana,smietane,smietany,smietanie,smietanka,smietanke,smietanki,piatnica smietana,krasnystaw smietana
śmietanka kremówka;🥛;dairy;smietanka kremowka,smietanke kremowke,smietanka 30%,smietanka 36%,smietanka do ubijania,smietanka slodka,kremowka,kremowke
śmietanka do kawy;🥛;dairy;smietanka do kawy,smietanke do kawy
kwaśna śmietana;🥛;dairy;kwasna smietana,kwasnej smietany,kwasna smietane
jogurt;🥛;dairy;jogurt,jogurtu,jogurtem,jogurcie,jogurcik,jogurcika,jogurty,jogurtow,jogobella,fruvita,danone,zott,fantasia,activia,actimel,bakoma,danio
jogurt naturalny;🥛;dairy;jogurt naturalny,jogurtu naturalnego,jogurtem naturalnym,jogurcik naturalny
jogurt grecki;🥛;dairy;jogurt grecki,jogurtu greckiego,jogurtem greckim,tolonis
jogurt pitny;🥛;dairy;jogurt pitny,jogurtu pitnego,activia pitna
jogurt owocowy;🥛;dairy;jogurt owocowy,jogurtu owocowego
skyr;🥛;dairy;skyr,skyra,skyru,skyrem,skyr pitny,skyr waniliowy,skyr owocowy,skyr naturalny
kefir;🥛;dairy;kefir,kefiru,kefirem,kefirze,kefirek,kefirka,krasnystaw kefir,robur
maślanka;🥛;dairy;maslanka,maslanke,maslanki,maslaneczka,mragowska
zsiadłe mleko;🥛;dairy;zsiadle mleko,zsiadlego mleka
deser mleczny;🍮;dairy;deser mleczny,monte,pudding,pudding proteinowy,budyn gotowy,belriso,ryz na mleku,kasza manna na mleku,danonki,gratka,paula
masło;🧈;cheese;maslo,masla,maslem,masle,maselko,maselka,oselka,kerrygold,mlekovita maslo
masło ekstra;🧈;cheese;maslo ekstra,masla ekstra,maslo extra,maslo polskie
masło klarowane;🧈;cheese;maslo klarowane,masla klarowanego,maselko klarowane,ghee
masło roślinne;🧈;cheese;maslo roslinne,masla roslinnego,rama,delma,kasia,flora,benecol,margaryna,margaryne,margaryny
ser żółty;🧀;cheese;ser,sera,serem,serze,serek,serka,ser zolty,sera zoltego,serem zoltym,serek zolty,serka zoltego,zolty ser,zoltego sera,zolty serek,ser w plastrach,sera w plastrach,swiatowid,krolewski,morski,tylzycki,maasdam,ementaler,radamer,podlaski,ser salami
ser gouda;🧀;cheese;ser gouda,sera gouda,ser goudy,gouda,goude,goudy
ser edamski;🧀;cheese;ser edamski,sera edamskiego,serek edamski,edamski,edam
ser cheddar;🧀;cheese;ser cheddar,sera cheddar,sera cheddara,cheddar,cheddara,cheddaru
ser parmezan;🧀;cheese;ser parmezan,sera parmezanu,parmezan,parmezanu,parmezanem,grana padano,pecorino,parmigiano
ser mozzarella;🧀;cheese;ser mozzarella,sera mozzarella,sera mozzarelli,mozzarella,mozzarelle,mozzarelli,mocarela,mocarelle
burrata;🧀;cheese;burrata,burrate,burraty
ser feta;🧀;cheese;ser feta,sera feta,sera fety,ser fety,feta,fete,fety,favita
ser halloumi;🧀;cheese;ser halloumi,sera halloumi,halloumi,halumi
ser camembert;🧀;cheese;ser camembert,camembert,camemberta,brie,president,ser plesniowy,sera plesniowego,serek plesniowy,lazur,gorgonzola,roquefort
oscypek;🧀;cheese;oscypek,oscypka,oscypkiem,oscypki,oscypkow
ser kozi;🧀;cheese;ser kozi,sera koziego,serek kozi,serka koziego
ser koryciński;🧀;cheese;ser korycinski,sera korycinskiego
serek wiejski;🥛;dairy;serek wiejski,serka wiejskiego,serkiem wiejskim,serku wiejskim,serki wiejskie,serkow wiejskich,serek wiejski piatnica
serek homogenizowany;🥛;dairy;serek homogenizowany,serka homogenizowanego,serek homo,serka homo,rolmlecz
serek topiony;🧀;cheese;serek topiony,serka topionego,serki topione,serkow topionych,hochland
serek kanapkowy;🧀;cheese;serek kanapkowy,serka kanapkowego,serek do smarowania,serek smietankowy,serka smietankowego,serek kremowy,almette,philadelphia,laciaty serek,serek laciaty,bieluch,twoj smak,serek ziolowy,serek czosnkowy
twaróg;🧀;dairy;twarog,twarogu,twarogiem,twarozek,twarozku,ser bialy,sera bialego,bialy ser,klinek,moj ulubiony,twarog sernikowy,ser z wiaderka,ser na sernik
mascarpone;🥛;dairy;mascarpone,maskarpone
ricotta;🥛;dairy;ricotta,ricotte,ricotty,rikotta
jajko;🥚;egg;jajko,jajo,jajkiem,jajeczko,jajeczkiem
jajka;🥚;egg;jajka,jaja,jajek,jajeczka,jajeczek,jajka z wolnego wybiegu,jajka sciolowe,jajka przepiorcze,moje kurki
pierś z kurczaka;🍗;meat;piers z kurczaka,piersi z kurczaka,piers kurczaka,piersi kurczaka,filet z kurczaka,filety z kurczaka,fileta z kurczaka
udko z kurczaka;🍗;meat;udko z kurczaka,udka z kurczaka,udek z kurczaka,podudzie,podudzia,cwiartka z kurczaka
skrzydełka z kurczaka;🍗;meat;skrzydelka z kurczaka,skrzydel z kurczaka,skrzydelka,skrzydelek,skrzydelko
kurczak;🍗;meat;kurczak,kurczaka,kurczakiem,kurczaczek,kurczak caly,drob,drobiu
pierś z indyka;🍗;meat;piers z indyka,piersi z indyka,filet z indyka,filety z indyka,udziec z indyka,indyk,indyka
kaczka;🍗;meat;kaczka,kaczke,kaczki,piers z kaczki,ges,gesi
mięso mielone;🥩;meat;mieso mielone,miesa mielonego,mielone,mielonego,mielone mieso,mielone wieprzowe,mielone wolowe,mielone drobiowe,mielone z lopatki,mielone z szynki,kraina mies
wołowina;🥩;meat;wolowina,wolowine,wolowiny,mieso wolowe,rostbef,antrykot,poledwica wolowa,stek,steka,steki,tatar,tatara,burger wolowy,burgery wolowe
wieprzowina;🥩;meat;wieprzowina,wieprzowine,wieprzowiny,mieso wieprzowe
schab;🥩;meat;schab,schabu,schabem,schabik,schab bez kosci,schabowy,schabowe
karkówka;🥩;meat;karkowka,karkowke,karkowki,karkowka bez kosci
łopatka;🥩;meat;lopatka,lopatke,lopatki,lopatka wieprzowa
polędwiczka wieprzowa;🥩;meat;poledwiczka,poledwiczke,poledwiczki,poledwiczka wieprzowa
żeberka;🍖;meat;zeberka,zeberek,zeberka wieprzowe
golonka;🍖;meat;golonka,golonke,golonki
wątróbka;🥩;meat;watrobka,watrobke,watrobki,watrobka drobiowa
boczek;🥓;meat;boczek,boczku,boczkiem,boczek wedzony,boczek surowy,boczek parzony,boczek w plastrach,bekon,bekonu
szynka;🥩;meat;szynka,szynke,szynki,szynce,szyneczka,szyneczke,szynusia,szynka konserwowa,szynka gotowana,szynka wedzona,szynka parmenska,szynka szwarcwaldzka,szynka drobiowa,szynka z indyka,szynka z kurczaka,szynka babuni,szynka bez kosci,kraina wedlin,krakus,sokolow,morliny,pikok
polędwica;🥩;meat;poledwica,poledwice,poledwicy,poledwica sopocka,poledwica lososiowa,poledwica drobiowa,baleron,baleronu
wędlina;🥩;meat;wedlina,wedline,wedliny,wedlinka,wedlinke,mieso,miesa,miesko
kiełbasa;🌭;meat;kielbasa,kielbase,kielbasy,kielbaska,kielbaski,kielbasa biala,kielbasa slaska,kielbasa podwawelska,kielbasa krakowska,kielbasa wiejska,kielbasa zywiecka,kielbasa mysliwska,kielbasa torunska,kielbasa jalowcowa,slaska,podwawelska,krakowska,chorizo,fuet
parówki;🌭;meat;parowki,parowek,parowka,parowke,paroweczki,paroweczka,berlinki,berlinek,jedynki,parowki z szynki,parowki drobiowe
kabanosy;🌭;meat;kabanosy,kabanosow,kabanos,kabanosa,kabanoski,tarczynski
salami;🥩;meat;salami,pepperoni,mortadela,mortadele,kaszanka,kaszanke,salceson
pasztet;🥫;meat;pasztet,pasztetu,pasztetowa,pasztetowka,metka,metke,smalec,smalcu
łosoś;🐟;fish;losos,lososia,lososiem,losos wedzony,losos swiezy,losos w plastrach,losos salatkowy
śledzie;🐟;fish;sledzie,sledzi,sledz,sledzia,sledziki,sledzie wiejskie,sledzie w oleju,sledzie w smietanie,sledzie po kaszubsku,matiasy,koreczki sledziowe,marinero
tuńczyk;🐟;fish;tunczyk,tunczyka,tunczyk w puszce,tunczyk w sosie wlasnym,tunczyk w oleju
makrela;🐟;fish;makrela,makrele,makreli,makrela wedzona
dorsz;🐟;fish;dorsz,dorsza,mintaj,mintaja,morszczuk,pstrag,pstraga,halibut,miruna,tilapia,ryba,rybe,ryby,rybka,rybki,filet rybny,paluszki rybne
szprotki;🐟;fish;szprotki,szprotek,szprotka,sardynki,sardynek,paprykarz,paprykarz szczecinski,pasta rybna
krewetki;🦐;fish;krewetki,krewetek,krewetka,kalmary,malze,owoce morza,surimi,paluszki krabowe
chleb;🍞;bakery;chleb,chleba,chlebem,chlebek,chlebka,chleb zytni,chleb razowy,chleb pszenny,chleb wiejski,chleb na zakwasie,chleb orkiszowy,chleb graham,chleb slonecznikowy,chleb bezglutenowy
chleb tostowy;🍞;bakery;chleb tostowy,chleba tostowego,tostowy,tosty,tostow
bułki;🥖;bakery;bulki,bulek,bulka,bulke,buleczki,buleczka,kajzerka,kajzerki,kajzerek,grahamka,grahamki,ciabatta,bulka maslana,bulka wieloziarnista,bulki do burgerow,bulki do hot dogow
bagietka;🥖;bakery;bagietka,bagietke,bagietki,bagietka czosnkowa
chałka;🍞;bakery;chalka,chalke,chalki,chaleczka,brioche,brioszka
rogalik;🥐;bakery;rogalik,rogalika,rogaliki,rogalikow,croissant,croissanta,croissanty,7days
pączek;🍩;bakery;paczek,paczka,paczki,paczkow,donut,donuta,donuty,oponki
drożdżówka;🥐;bakery;drozdzowka,drozdzowke,drozdzowki,jagodzianka,cynamonka,cynamonki,muffin,muffinka,babeczka,babeczki
bajgiel;🥯;bakery;bajgiel,bajgla,bajgle,precel,precla,precle,precelki
tortilla;🌮;bakery;tortilla,tortille,tortilli,placki tortilla,wrap,wrapy,lawasz
pita;🥙;bakery;pita,pite,pity,placki pita,chlebki pita
ciasto francuskie;🥐;bakery;ciasto francuskie,ciasta francuskiego,ciasto na pizze,ciasta na pizze,spody do pizzy
drożdże;🍞;bakery;drozdze,drozdzy,drozdze swieze,drozdze suche,zakwas,zakwasu,bulka tarta,bulki tartej,pieczywo chrupkie,wasa,sucharki,grzanki
sernik;🍰;bakery;sernik,sernika,serniczek,szarlotka,szarlotke,makowiec,piernik,piernika,pierniczki,ciasto,ciasta,tort,torta,tiramisu,cheesecake,brownie
gofry;🧇;bakery;gofry,gofrow,gofr,pankejki,pancakes
pomidory;🍅;veg;pomidory,pomidorow,pomidor,pomidora,pomidorki,pomidorkow,pomidorki koktajlowe,pomidorki cherry,pomidory malinowe,pomidory rzymskie,pomidory suszone,pomidory krojone,pomidory w puszce,pelati
ogórki;🥒;veg;ogorki,ogorkow,ogorek,ogorka,ogoreczki,ogorki kiszone,ogorki konserwowe,ogorki malosolne,ogorek zielony,ogorek szklarniowy,ogorek gruntowy,korniszony,korniszonow
cukinia;🥒;veg;cukinia,cukinie,cukinii,cukinka,kabaczek
papryka;🫑;veg;papryka,papryke,papryki,papryka czerwona,papryka zolta,papryka zielona
papryczka chili;🌶️;veg;chili,chilli,papryczka,papryczki,jalapeno,peperoncino,papryczki nadziewane,habanero
marchewka;🥕;veg;marchewka,marchewke,marchewki,marchewek,marchew,marchwi,marcheweczka
ziemniaki;🥔;veg;ziemniaki,ziemniakow,ziemniak,ziemniaka,ziemniaczki,kartofle,kartofli,mlode ziemniaki
bataty;🍠;veg;bataty,batatow,batat,batata,slodkie ziemniaki
cebula;🧅;veg;cebula,cebule,cebuli,cebulka,cebula czerwona,cebula biala,dymka,szalotka
czosnek;🧄;veg;czosnek,czosnku,czosnkiem,czosneczek
brokuł;🥦;veg;brokul,brokula,brokuly,brokulow,kalafior,kalafiora,romanesco
sałata;🥬;veg;salata,salate,salaty,salata lodowa,salata maslowa,salata rzymska,mix salat,miks salat,szpinak,szpinaku,rukola,rukole,rukoli,roszponka,roszponke,jarmuz,jarmuzu,kapusta,kapuste,kapusty,kapusta kiszona,kapusta pekinska,kapusta czerwona,brukselka,brukselki,botwinka,pekinka
bakłażan;🍆;veg;baklazan,baklazana,baklazany
awokado;🥑;veg;awokado,avocado
kukurydza;🌽;veg;kukurydza,kukurydze,kukurydzy,kukurydza w puszce,kukurydza konserwowa
pieczarki;🍄;veg;pieczarki,pieczarek,pieczarka,pieczarke,grzyby,grzybow,boczniaki,kurki,borowiki,podgrzybki,shitake
oliwki;🫒;veg;oliwki,oliwek,oliwka,oliwki zielone,oliwki czarne,kapary
fasola;🫘;veg;fasola,fasole,fasoli,fasola czerwona,fasola biala,fasolka,fasolke,fasolka szparagowa,ciecierzyca,ciecierzyce,ciecierzycy,soczewica,soczewice,soczewicy,groszek,groszku,groszek konserwowy,groch,bob,bobu,edamame
dynia;🎃;veg;dynia,dynie,dyni,dynia hokkaido
buraki;🥗;veg;buraki,burakow,burak,buraka,buraczki,buraczki tarte,rzodkiewka,rzodkiewki,rzodkiewek,kalarepa,rzepa,seler,selera,seler naciowy,por,pora,pietruszka,pietruszke,wloszczyzna,wloszczyzne,szparagi,szparagow,karczochy,imbir,imbiru
zioła;🌿;veg;koperek,koperku,szczypiorek,szczypiorku,bazylia,bazylie,bazylii,kolendra,kolendre,mieta,miete,rozmaryn,tymianek,oregano,natka pietruszki,kielki,kielkow
jabłka;🍎;fruit;jablka,jablek,jablko,jablkiem,jabluszko,jabluszka,antonowka,ligol,jonagold,szampion
gruszki;🍐;fruit;gruszki,gruszek,gruszka,gruszke,konferencja
banany;🍌;fruit;banany,bananow,banan,banana,bananki
pomarańcze;🍊;fruit;pomarancze,pomaranczy,pomarancza,pomaranczke,mandarynki,mandarynek,mandarynka,klementynki,grejpfrut,grejpfruta,pomelo
cytryna;🍋;fruit;cytryna,cytryne,cytryny,cytrynka,limonka,limonke,limonki
truskawki;🍓;fruit;truskawki,truskawek,truskawka,truskawke,maliny,malin,malinki,poziomki,porzeczki,zurawina
borówki;🫐;fruit;borowki,borowek,borowka,borowki amerykanskie,jagody,jagod,jezyny,jezyn,aronia
winogrona;🍇;fruit;winogrona,winogron,winogrono
wiśnie;🍒;fruit;wisnie,wisni,wisnia,czeresnie,czeresni,czeresnia
brzoskwinie;🍑;fruit;brzoskwinie,brzoskwin,brzoskwinia,nektarynki,nektarynek,nektarynka,morele,moreli,morela,sliwki,sliwek,sliwka,mirabelki
arbuz;🍉;fruit;arbuz,arbuza,melon,melona
ananas;🍍;fruit;ananas,ananasa,ananas w puszce
mango;🥭;fruit;mango
kiwi;🥝;fruit;kiwi
kokos;🥥;fruit;kokos,kokosa,wiorki kokosowe
granat;🍎;fruit;granat,granata,marakuja,liczi,figi,daktyle,daktyli,rabarbar,owoce,owocow,owoce mrozone
pierogi;🥟;meal;pierogi,pierogow,pierozki,pierogi ruskie,pierogi z miesem,pierogi z kapusta,uszka,uszek,pyzy,pyz,kluski slaskie,kopytka,kopytek,knedle,ravioli,tortellini,gnocchi,pielmieni,virtu,nasze smaki
pizza;🍕;meal;pizza,pizze,pizzy,pizza mrozona,guseppe,feliciana,donatello,ristorante,zapiekanka,zapiekanke
naleśniki;🥞;meal;nalesniki,nalesnikow,nalesnik,krokiety,krokietow
zupa;🍲;meal;zupa,zupe,zupy,zupka,rosol,rosolu,zurek,zurku,barszcz,barszczu,barszcz czerwony,barszcz bialy,pomidorowa,ogorkowa,krem z dyni,krem z pomidorow,grochowka,kapusniak,flaki,flakow,profi
zupka chińska;🍜;meal;zupka chinska,zupke chinska,zupki chinskiej,vifon,oyako,ramen,udon,nudle,amino,knorr goracy kubek
danie gotowe;🍲;meal;bigos,bigosu,leczo,gulasz,gulaszu,golabki,golabkow,fasolka po bretonsku,lasagne,lazania,strogonow,curry,chili con carne,risotto
kotlet;🧆;meal;kotlet,kotleta,kotlety,kotletow,kotleciki,pulpety,pulpeciki,klopsiki,de volaille,nugetsy,nuggetsy,stripsy,falafel,kotlet sojowy
burger;🍔;meal;burger,burgera,burgery,cheeseburger,smash burger,kanapka,kanapke,kanapki
frytki;🍟;meal;frytki,frytek,placki ziemniaczane,talarki,czastki ziemniaczane
sushi;🍣;meal;sushi,onigiri,kimbap
sałatka;🥗;meal;salatka,salatke,salatki,salatka jarzynowa,salatka cezar,salatka grecka,coleslaw,lisner,surowka,surowke
hummus;🥣;meal;hummus,hummusu,humus,humusu,hummus perla,guacamole,pasta jajeczna,pasta kanapkowa,pasta warzywna,smarowidlo,go vege,wawrzyniec
tofu;🧊;meal;tofu,tofu wedzone,tofu naturalne,tempeh,seitan
warzywa na patelnię;🥦;veg;warzywa na patelnie,warzyw na patelnie,mieszanka chinska,mieszanka warzywna,warzywa mrozone,mrozona wloszczyzna,hortex warzywa,frost
lody;🍦;meal;lody,lodow,lod,koral,grycan,magnum,marletto,algida,sorbet
passata pomidorowa;🍅;meal;passata,passate,passaty,passata pomidorowa,mutti,przecier pomidorowy,przecieru,koncentrat pomidorowy,koncentratu,pudliszki,dawtona
ketchup;🍅;meal;ketchup,ketchupu,keczup,keczupu,kotlin,heinz,madero ketchup
majonez;🫙;meal;majonez,majonezu,majonezik,winiary,kielecki,hellmanns,madero majonez
musztarda;🫙;meal;musztarda,musztarde,musztardy,musztarda sarepska,musztarda dijon,musztarda miodowa,roleski,kamis
chrzan;🫙;meal;chrzan,chrzanu,cwikla,cwikle,cwikly
pesto;🫙;meal;pesto,pesto zielone,pesto czerwone,pesto bazyliowe
sos;🫙;meal;sos,sosu,sos sojowy,kikkoman,sos rybny,sos worcestershire,sos teriyaki,sos slodko kwasny,sos czosnkowy,sos bbq,sos barbecue,sos tatarski,sos tysiaca wysp,sriracha,tabasco,sos bolonski,sos pomidorowy,sos carbonara,sos chrzanowy,lowicz sos
oliwa z oliwek;🫒;meal;oliwa,oliwe,oliwy,oliwa z oliwek,olej,oleju,olej rzepakowy,olej slonecznikowy,olej kokosowy,olej sezamowy,kujawski
ocet;🫙;meal;ocet,octu,ocet balsamiczny,ocet jablkowy,ocet winny,ocet ryzowy
dżem;🍓;fruit;dzem,dzemu,dzemik,dzem truskawkowy,dzem malinowy,dzem wisniowy,dzem brzoskwiniowy,powidla,powidel,konfitura,konfiture,marmolada,lowicz dzem,fruzelina
miód;🍯;meal;miod,miodu,miodem,miodek,miod wielokwiatowy,miod lipowy,miod gryczany,syrop klonowy,syrop z agawy
masło orzechowe;🥜;meal;maslo orzechowe,masla orzechowego,maselko orzechowe,pasta orzechowa,tahini,go on,sante
krem czekoladowy;🍫;bakery;nutella,nutelle,nutelli,krem czekoladowy,krem orzechowy,krem pistacjowy
makaron;🍝;meal;makaron,makaronu,spaghetti,penne,swiderki,kokardki,tagliatelle,makaron ryzowy,makaron sojowy,lubella,barilla,pastani
ryż;🍚;meal;ryz,ryzu,ryz bialy,ryz basmati,ryz jasminowy,ryz brazowy,ryz parboiled,ryz do sushi,ryz arborio,sonko,kupiec
kasza;🍚;meal;kasza,kasze,kaszy,kasza gryczana,kasza jaglana,kasza jeczmienna,peczak,bulgur,kuskus,kasza manna,komosa ryzowa,quinoa
płatki owsiane;🥣;bakery;platki owsiane,platkow owsianych,platki kukurydziane,corn flakes,musli,granola,owsianka,platki sniadaniowe,chocapic,nesquik,cinnamon minis,vitanella
mąka;🌾;bakery;maka,make,maki,maka pszenna,maka zytnia,maka ziemniaczana,maka kukurydziana,maka tortowa,cukier,cukru,cukier brazowy,cukier trzcinowy,cukier puder,sol,soli,proszek do pieczenia,soda oczyszczona,kakao,budyn,kisiel,galaretka,zelatyna
orzechy;🥜;veg;orzechy,orzechow,orzechy wloskie,orzechy laskowe,nerkowce,orzechy nerkowca,pekan,orzeszki ziemne,fistaszki,pistacje,migdaly,migdalow,rodzynki,pestki dyni,slonecznik,sezam,siemie lniane,chia,bakalland,bakallino
czekolada;🍫;bakery;czekolada,czekolade,czekolady,czekoladka,czekoladki,milka,wedel,lindt,magnetic,baton,batonik,snickers,mars,twix,bounty,kitkat,prince polo,grzeski,princessa,knoppers,kinder bueno,kinder pingui,mleczna kanapka,ptasie mleczko,chalwa,sezamki
ciastka;🍪;bakery;ciastka,ciastek,ciastko,ciasteczka,ciasteczko,oreo,delicje,jezyki,pieguski,herbatniki,biszkopty,krakuski,bonitki,wafelki,goralki,familijne
żelki;🍬;bakery;zelki,zelkow,haribo,cukierki,cukierkow,krowki,michalki,raffaello,ferrero rocher,toffifee,pianki
chipsy;🥔;meal;chipsy,chipsow,czipsy,lays,crunchips,pringles,top chips,nachosy,doritos,chrupki,cheetos,przysnacki,paluszki,lajkonik,krakersy,tuc,popcorn,wafle ryzowe,wafle kukurydziane
woda;💧;drink;woda,wode,wody,woda gazowana,woda niegazowana,woda mineralna,polaris,zywiec zdroj,cisowianka,muszynianka,naleczowianka
sok;🧃;drink;sok,soku,sokiem,soczek,sok pomaranczowy,sok jablkowy,sok grejpfrutowy,sok pomidorowy,sok marchewkowy,nektar,riviva,tymbark,hortex,cappy,kubus,smoothie,koktajl,kompot,lemoniada
napój gazowany;🥤;drink;cola,cole,coli,coca cola,coca cola zero,cola zero,pepsi,sprite,fanta,7up,schweppes,tonik,ice tea,lipton ice tea,fuzetea,oshee,izotonik,powerade,red bull,monster,energetyk,black energy,tiger,be power,napoj
kawa;☕;drink;kawa,kawe,kawy,kawa ziarnista,kawa mielona,kawa rozpuszczalna,lavazza,jacobs,tchibo,mk cafe,nescafe,cafe dor,latte,cappuccino,espresso
herbata;🍵;drink;herbata,herbate,herbaty,herbata czarna,herbata zielona,herbata owocowa,lipton,saga,remsey,dilmah,yerba mate,matcha
piwo;🍺;drink;piwo,piwa,piwko,piwo bezalkoholowe,tyskie,zywiec,lech,okocim,heineken,ksiazece,perla,cydr,radler
wino;🍷;drink;wino,wina,wino czerwone,wino biale,wino rozowe,prosecco,szampan,wodka,wodke,whisky,gin,rum,likier
`.trim();

function foldPl(text) {
  let out = '';
  for (let i = 0; i < text.length; i += 1) {
    const lower = text[i].toLowerCase();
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

const EXCLUDED_NON_FOOD = ['szynkowar', 'chlebownik', 'maselniczk', 'mlecznik'];

/** @type {Map<string, { icon: string, category: string, canonical: string }>} */
const PHRASE_MAP = new Map();
/** @type {Map<string, { icon: string, category: string, canonical: string }>} */
const WORD_MAP = new Map();
/** @type {Array<{ prefix: string, meta: { icon: string, category: string, canonical: string } }>} */
const PREFIX_INDEX = [];

/** @type {Array<{ canonical: string, icon: string, category: string, aliases: string[] }>} */
export const PRODUCTS_CATALOG = [];

(function buildIndexes() {
  const lines = PRODUCTS_CSV.split(/\r?\n/);
  const seenPrefixes = new Set();

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const parts = line.split(';');
    if (parts.length < 4) continue;

    const canonical = parts[0].trim();
    const icon = parts[1].trim();
    const category = parts[2].trim();
    const aliases = parts[3]
      .split(',')
      .map((a) => foldPl(a).replace(/\s+/g, ' ').trim())
      .filter(Boolean);

    const meta = { icon, category, canonical };
    PRODUCTS_CATALOG.push({ canonical, icon, category, aliases });

    const allKeys = [foldPl(canonical).replace(/\s+/g, ' ').trim(), ...aliases];
    for (const key of allKeys) {
      if (!key) continue;
      if (key.includes(' ')) {
        if (!PHRASE_MAP.has(key)) PHRASE_MAP.set(key, meta);
      } else {
        if (!WORD_MAP.has(key)) WORD_MAP.set(key, meta);
        if (key.length >= 5 && !seenPrefixes.has(key)) {
          seenPrefixes.add(key);
          PREFIX_INDEX.push({ prefix: key, meta });
        }
      }
    }
  }
  // Dłuższe rdzenie najpierw (np. "marchewk" przed krótszymi)
  PREFIX_INDEX.sort((a, b) => b.prefix.length - a.prefix.length);
})();

/**
 * Zwraca dokładną ikonkę emoji i kategorię z lokalnej bazy produktów.
 * Kolejność dopasowania: 3-gramy -> 2-gramy -> dokładne słowa -> bezpieczne rdzenie (>= 5 znaków).
 * @param {string} foldedText - nazwa produktu po foldPolish
 * @returns {{ icon: string, category: string } | null}
 */
export function lookupProductMeta(foldedText) {
  if (typeof foldedText !== 'string' || !foldedText.trim()) return null;
  const clean = foldedText.replace(/[^a-z0-9%\s]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!clean) return null;

  if (EXCLUDED_NON_FOOD.some((ex) => clean.includes(ex))) {
    return null;
  }

  const tokens = clean.split(' ').filter(Boolean);
  if (tokens.length === 0) return null;

  // 1. Cała fraza
  if (tokens.length > 1 && PHRASE_MAP.has(clean)) {
    const m = PHRASE_MAP.get(clean);
    return { icon: m.icon, category: m.category };
  }

  // 2. 3-gramy
  for (let i = 0; i + 2 < tokens.length; i += 1) {
    const tri = `${tokens[i]} ${tokens[i + 1]} ${tokens[i + 2]}`;
    if (PHRASE_MAP.has(tri)) {
      const m = PHRASE_MAP.get(tri);
      return { icon: m.icon, category: m.category };
    }
  }

  // 3. 2-gramy
  for (let i = 0; i + 1 < tokens.length; i += 1) {
    const bi = `${tokens[i]} ${tokens[i + 1]}`;
    if (PHRASE_MAP.has(bi)) {
      const m = PHRASE_MAP.get(bi);
      return { icon: m.icon, category: m.category };
    }
  }

  // 4. Pojedyncze słowa (exact match)
  for (const tok of tokens) {
    if (WORD_MAP.has(tok)) {
      const m = WORD_MAP.get(tok);
      return { icon: m.icon, category: m.category };
    }
  }

  // 5. Fallback rdzeniowy dla rzadszych odmian (np. "pieczarkowy", "pomidorami", "parówkami")
  for (const tok of tokens) {
    if (tok.length < 5) continue;
    for (const entry of PREFIX_INDEX) {
      if (tok.startsWith(entry.prefix) || (entry.prefix.length >= 6 && tok.startsWith(entry.prefix.slice(0, -1)))) {
        return { icon: entry.meta.icon, category: entry.meta.category };
      }
    }
  }

  return null;
}
