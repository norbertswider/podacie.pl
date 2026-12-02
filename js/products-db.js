/**
 * @file products-db.js
 * Szybka, w 100% lokalna baza popularnych produktów spożywczych z polskich sklepów
 * (Biedronka, Lidl, Dino, Żabka, Carrefour, Auchan) z precyzyjnymi emotkami,
 * kategoriami oraz orientacyjną liczbą dni świeżości (5. kolumna).
 *
 * Format CSV wewnątrz modułu:
 *   kanon;emoji;kategoria;dni_trwalosci;aliasy_po_przecinku
 *
 * Priorytet dopasowania:
 *   1. Pełna fraza wielowyrazowa (np. "pierś z kurczaka", "śledzie w śmietanie", "płatki na mleku")
 *   2. Głowa frazy PRZED przyimkiem (np. "płatki" w "płatki na mleku", "chleb" w "chleb z masłem")
 *   3. Pełny napis (słowa i bezpieczne rdzenie >= 5 znaków)
 */

export const PRODUCTS_CSV = `
mleko;🥛;dairy;7;mleko,mleka,mlekiem,mleku,mleczko,mleko uht,mleko prawdziwe,laciate,mleczna dolina,pilos
mleko bez laktozy;🥛;dairy;7;mleko bez laktozy,mleka bez laktozy
mleko owsiane;🥛;dairy;14;mleko owsiane,mleka owsianego,napoj owsiany,napoju owsianego,oatly,alpro owsiane
mleko migdałowe;🥛;dairy;14;mleko migdalowe,mleka migdalowego,napoj migdalowy,alpro migdalowe
mleko sojowe;🥛;dairy;14;mleko sojowe,mleka sojowego,napoj sojowy,alpro sojowe
mleko kokosowe;🥥;dairy;30;mleko kokosowe,mleka kokosowego,napoj kokosowy
mleczko kokosowe;🥥;dairy;30;mleczko kokosowe,mleczka kokosowego
mleczko skondensowane;🥛;dairy;60;mleczko skondensowane,mleczka skondensowanego,mleko skondensowane,mleka skondensowanego
mleczko zagęszczone;🥛;dairy;60;mleczko zageszczone,mleczka zageszczonego,mleko zageszczone
śmietana;🥛;dairy;10;smietana,smietane,smietany,smietanie,smietanka,smietanke,smietanki,piatnica smietana,krasnystaw smietana
śmietanka kremówka;🥛;dairy;10;smietanka kremowka,smietanke kremowke,smietanka 30%,smietanka 36%,smietanka do ubijania,smietanka slodka,kremowka,kremowke
śmietanka do kawy;🥛;dairy;21;smietanka do kawy,smietanke do kawy
kwaśna śmietana;🥛;dairy;10;kwasna smietana,kwasnej smietany,kwasna smietane
jogurt;🥛;dairy;14;jogurt,jogurtu,jogurtem,jogurcie,jogurcik,jogurcika,jogurty,jogurtow,jogobella,fruvita,danone,zott,fantasia,activia,actimel,bakoma,danio
jogurt naturalny;🥛;dairy;14;jogurt naturalny,jogurtu naturalnego,jogurtem naturalnym,jogurcik naturalny
jogurt grecki;🥛;dairy;14;jogurt grecki,jogurtu greckiego,jogurtem greckim,tolonis
jogurt pitny;🥛;dairy;10;jogurt pitny,jogurtu pitnego,activia pitna
jogurt owocowy;🥛;dairy;14;jogurt owocowy,jogurtu owocowego
skyr;🥛;dairy;14;skyr,skyra,skyru,skyrem,skyr pitny,skyr waniliowy,skyr owocowy,skyr naturalny
kefir;🥛;dairy;10;kefir,kefiru,kefirem,kefirze,kefirek,kefirka,krasnystaw kefir,robur
maślanka;🥛;dairy;10;maslanka,maslanke,maslanki,maslaneczka,mragowska
zsiadłe mleko;🥛;dairy;7;zsiadle mleko,zsiadlego mleka
deser mleczny;🍮;dairy;10;deser mleczny,monte,pudding,pudding proteinowy,budyn gotowy,belriso,ryz na mleku,kasza manna na mleku,danonki,gratka,paula
masło;🧈;cheese;21;maslo,masla,maslem,masle,maselko,maselka,oselka,kerrygold,mlekovita maslo
masło ekstra;🧈;cheese;21;maslo ekstra,masla ekstra,maslo extra,maslo polskie
masło klarowane;🧈;cheese;90;maslo klarowane,masla klarowanego,maselko klarowane,ghee
masło roślinne;🧈;cheese;30;maslo roslinne,masla roslinnego,rama,delma,kasia,flora,benecol,margaryna,margaryne,margaryny
ser żółty;🧀;cheese;14;ser,sera,serem,serze,serek,serka,ser zolty,sera zoltego,serem zoltym,serek zolty,serka zoltego,zolty ser,zoltego sera,zolty serek,ser w plastrach,sera w plastrach,swiatowid,krolewski,morski,tylzycki,maasdam,ementaler,radamer,podlaski,ser salami
ser gouda;🧀;cheese;14;ser gouda,sera gouda,ser goudy,gouda,goude,goudy
ser edamski;🧀;cheese;14;ser edamski,sera edamskiego,serek edamski,edamski,edam
ser cheddar;🧀;cheese;21;ser cheddar,sera cheddar,sera cheddara,cheddar,cheddara,cheddaru
ser parmezan;🧀;cheese;45;ser parmezan,sera parmezanu,parmezan,parmezanu,parmezanem,grana padano,pecorino,parmigiano
ser mozzarella;🧀;cheese;7;ser mozzarella,sera mozzarella,sera mozzarelli,mozzarella,mozzarelle,mozzarelli,mocarela,mocarelle
burrata;🧀;cheese;5;burrata,burrate,burraty
ser feta;🧀;cheese;14;ser feta,sera feta,sera fety,ser fety,feta,fete,fety,favita
ser halloumi;🧀;cheese;21;ser halloumi,sera halloumi,halloumi,halumi
ser camembert;🧀;cheese;14;ser camembert,camembert,camemberta,brie,president,ser plesniowy,sera plesniowego,serek plesniowy,lazur,gorgonzola,roquefort
oscypek;🧀;cheese;14;oscypek,oscypka,oscypkiem,oscypki,oscypkow
ser kozi;🧀;cheese;10;ser kozi,sera koziego,serek kozi,serka koziego
ser koryciński;🧀;cheese;10;ser korycinski,sera korycinskiego
serek wiejski;🥛;dairy;7;serek wiejski,serka wiejskiego,serkiem wiejskim,serku wiejskim,serki wiejskie,serkow wiejskich,serek wiejski piatnica
serek homogenizowany;🥛;dairy;10;serek homogenizowany,serka homogenizowanego,serek homo,serka homo,rolmlecz
serek topiony;🧀;cheese;30;serek topiony,serka topionego,serki topione,serkow topionych,hochland
serek kanapkowy;🧀;cheese;10;serek kanapkowy,serka kanapkowego,serek do smarowania,serek smietankowy,serka smietankowego,serek kremowy,almette,philadelphia,laciaty serek,serek laciaty,bieluch,twoj smak,serek ziolowy,serek czosnkowy
twaróg;🧀;dairy;7;twarog,twarogu,twarogiem,twarozek,twarozku,ser bialy,sera bialego,bialy ser,klinek,moj ulubiony,twarog sernikowy,ser z wiaderka,ser na sernik
mascarpone;🥛;dairy;10;mascarpone,maskarpone
ricotta;🥛;dairy;7;ricotta,ricotte,ricotty,rikotta
jajko;🥚;egg;14;jajko,jajo,jajkiem,jajeczko,jajeczkiem
jajka;🥚;egg;14;jajka,jaja,jajek,jajeczka,jajeczek,jajka z wolnego wybiegu,jajka sciolowe,jajka przepiorcze,moje kurki
pierś z kurczaka;🍗;meat;3;piers z kurczaka,piersi z kurczaka,piers kurczaka,piersi kurczaka,filet z kurczaka,filety z kurczaka,fileta z kurczaka
udko z kurczaka;🍗;meat;3;udko z kurczaka,udka z kurczaka,udek z kurczaka,podudzie,podudzia,cwiartka z kurczaka
skrzydełka z kurczaka;🍗;meat;3;skrzydelka z kurczaka,skrzydel z kurczaka,skrzydelka,skrzydelek,skrzydelko
kurczak;🍗;meat;3;kurczak,kurczaka,kurczakiem,kurczaczek,kurczak caly,drob,drobiu
pierś z indyka;🍗;meat;3;piers z indyka,piersi z indyka,filet z indyka,filety z indyka,udziec z indyka,indyk,indyka
kaczka;🍗;meat;3;kaczka,kaczke,kaczki,piers z kaczki,ges,gesi
mięso mielone;🥩;meat;2;mieso mielone,miesa mielonego,mielone,mielonego,mielone mieso,mielone wieprzowe,mielone wolowe,mielone drobiowe,mielone z lopatki,mielone z szynki,kraina mies
wołowina;🥩;meat;3;wolowina,wolowine,wolowiny,mieso wolowe,rostbef,antrykot,poledwica wolowa,stek,steka,steki,tatar,tatara,burger wolowy,burgery wolowe
wieprzowina;🥩;meat;3;wieprzowina,wieprzowine,wieprzowiny,mieso wieprzowe
schab;🥩;meat;3;schab,schabu,schabem,schabik,schab bez kosci,schabowy,schabowe
karkówka;🥩;meat;3;karkowka,karkowke,karkowki,karkowka bez kosci
łopatka;🥩;meat;3;lopatka,lopatke,lopatki,lopatka wieprzowa
polędwiczka wieprzowa;🥩;meat;3;poledwiczka,poledwiczke,poledwiczki,poledwiczka wieprzowa
żeberka;🍖;meat;3;zeberka,zeberek,zeberka wieprzowe
golonka;🍖;meat;4;golonka,golonke,golonki
wątróbka;🥩;meat;2;watrobka,watrobke,watrobki,watrobka drobiowa
boczek;🥓;meat;10;boczek,boczku,boczkiem,boczek wedzony,boczek surowy,boczek parzony,boczek w plastrach,bekon,bekonu
szynka;🥩;meat;5;szynka,szynke,szynki,szynce,szyneczka,szyneczke,szynusia,szynka konserwowa,szynka gotowana,szynka wedzona,szynka parmenska,szynka szwarcwaldzka,szynka drobiowa,szynka z indyka,szynka z kurczaka,szynka babuni,szynka bez kosci,kraina wedlin,krakus,sokolow,morliny,pikok
polędwica;🥩;meat;5;poledwica,poledwice,poledwicy,poledwica sopocka,poledwica lososiowa,poledwica drobiowa,baleron,baleronu
wędlina;🥩;meat;5;wedlina,wedline,wedliny,wedlinka,wedlinke,mieso,miesa,miesko
kiełbasa;🌭;meat;7;kielbasa,kielbase,kielbasy,kielbaska,kielbaski,kielbasa biala,kielbasa slaska,kielbasa podwawelska,kielbasa krakowska,kielbasa wiejska,kielbasa zywiecka,kielbasa mysliwska,kielbasa torunska,kielbasa jalowcowa,slaska,podwawelska,krakowska,chorizo,fuet
parówki;🌭;meat;7;parowki,parowek,parowka,parowke,paroweczki,paroweczka,berlinki,berlinek,jedynki,parowki z szynki,parowki drobiowe
kabanosy;🌭;meat;14;kabanosy,kabanosow,kabanos,kabanosa,kabanoski,tarczynski
salami;🥩;meat;14;salami,pepperoni,mortadela,mortadele,kaszanka,kaszanke,salceson
pasztet;🥫;meat;5;pasztet,pasztetu,pasztetowa,pasztetowka,metka,metke,smalec,smalcu
łosoś;🐟;fish;4;losos,lososia,lososiem,losos wedzony,losos swiezy,losos w plastrach,losos salatkowy
śledzie;🐟;fish;10;sledzie,sledzi,sledz,sledzia,sledziki,sledzie wiejskie,sledzie w oleju,sledzie w smietanie,sledzie po kaszubsku,matiasy,koreczki sledziowe,marinero
tuńczyk;🐟;fish;180;tunczyk,tunczyka,tunczyk w puszce,tunczyk w sosie wlasnym,tunczyk w oleju
makrela;🐟;fish;5;makrela,makrele,makreli,makrela wedzona
dorsz;🐟;fish;2;dorsz,dorsza,mintaj,mintaja,morszczuk,pstrag,pstraga,halibut,miruna,tilapia,ryba,rybe,ryby,rybka,rybki,filet rybny,paluszki rybne
szprotki;🐟;fish;14;szprotki,szprotek,szprotka,sardynki,sardynek,paprykarz,paprykarz szczecinski,pasta rybna
krewetki;🦐;fish;2;krewetki,krewetek,krewetka,kalmary,malze,owoce morza,surimi,paluszki krabowe
chleb;🍞;bakery;3;chleb,chleba,chlebem,chlebek,chlebka,chleb zytni,chleb razowy,chleb pszenny,chleb wiejski,chleb na zakwasie,chleb orkiszowy,chleb graham,chleb slonecznikowy,chleb bezglutenowy
chleb tostowy;🍞;bakery;7;chleb tostowy,chleba tostowego,tostowy,tosty,tostow
bułki;🥖;bakery;2;bulki,bulek,bulka,bulke,buleczki,buleczka,kajzerka,kajzerki,kajzerek,grahamka,grahamki,ciabatta,bulka maslana,bulka wieloziarnista,bulki do burgerow,bulki do hot dogow
bagietka;🥖;bakery;2;bagietka,bagietke,bagietki,bagietka czosnkowa
chałka;🍞;bakery;3;chalka,chalke,chalki,chaleczka,brioche,brioszka
rogalik;🥐;bakery;3;rogalik,rogalika,rogaliki,rogalikow,croissant,croissanta,croissanty,7days
pączek;🍩;bakery;2;paczek,paczka,paczki,paczkow,donut,donuta,donuty,oponki
drożdżówka;🥐;bakery;2;drozdzowka,drozdzowke,drozdzowki,jagodzianka,cynamonka,cynamonki,muffin,muffinka,babeczka,babeczki
bajgiel;🥯;bakery;3;bajgiel,bajgla,bajgle,precel,precla,precle,precelki
tortilla;🌮;bakery;14;tortilla,tortille,tortilli,placki tortilla,wrap,wrapy,lawasz
pita;🥙;bakery;7;pita,pite,pity,placki pita,chlebki pita
ciasto francuskie;🥐;bakery;14;ciasto francuskie,ciasta francuskiego,ciasto na pizze,ciasta na pizze,spody do pizzy
drożdże;🍞;bakery;14;drozdze,drozdzy,drozdze swieze,drozdze suche,zakwas,zakwasu,bulka tarta,bulki tartej,pieczywo chrupkie,wasa,sucharki,grzanki
sernik;🍰;bakery;4;sernik,sernika,serniczek,szarlotka,szarlotke,makowiec,piernik,piernika,pierniczki,ciasto,ciasta,tort,torta,tiramisu,cheesecake,brownie
gofry;🧇;bakery;5;gofry,gofrow,gofr,pankejki,pancakes
pomidory;🍅;veg;7;pomidory,pomidorow,pomidor,pomidora,pomidorki,pomidorkow,pomidorki koktajlowe,pomidorki cherry,pomidory malinowe,pomidory rzymskie,pomidory suszone,pomidory krojone,pomidory w puszce,pelati
ogórki;🥒;veg;7;ogorki,ogorkow,ogorek,ogorka,ogoreczki,ogorki kiszone,ogorki konserwowe,ogorki malosolne,ogorek zielony,ogorek szklarniowy,ogorek gruntowy,korniszony,korniszonow
cukinia;🥒;veg;7;cukinia,cukinie,cukinii,cukinka,kabaczek
papryka;🫑;veg;7;papryka,papryke,papryki,papryka czerwona,papryka zolta,papryka zielona
papryczka chili;🌶️;veg;10;chili,chilli,papryczka,papryczki,jalapeno,peperoncino,papryczki nadziewane,habanero
marchewka;🥕;veg;14;marchewka,marchewke,marchewki,marchewek,marchew,marchwi,marcheweczka
ziemniaki;🥔;veg;21;ziemniaki,ziemniakow,ziemniak,ziemniaka,ziemniaczki,kartofle,kartofli,mlode ziemniaki
bataty;🍠;veg;14;bataty,batatow,batat,batata,slodkie ziemniaki
cebula;🧅;veg;30;cebula,cebule,cebuli,cebulka,cebula czerwona,cebula biala,dymka,szalotka
czosnek;🧄;veg;30;czosnek,czosnku,czosnkiem,czosneczek
brokuł;🥦;veg;5;brokul,brokula,brokuly,brokulow,kalafior,kalafiora,romanesco
sałata;🥬;veg;4;salata,salate,salaty,salata lodowa,salata maslowa,salata rzymska,mix salat,miks salat,szpinak,szpinaku,rukola,rukole,rukoli,roszponka,roszponke,jarmuz,jarmuzu,kapusta,kapuste,kapusty,kapusta kiszona,kapusta pekinska,kapusta czerwona,brukselka,brukselki,botwinka,pekinka
bakłażan;🍆;veg;5;baklazan,baklazana,baklazany
awokado;🥑;veg;4;awokado,avocado
kukurydza;🌽;veg;180;kukurydza,kukurydze,kukurydzy,kukurydza w puszce,kukurydza konserwowa
pieczarki;🍄;veg;4;pieczarki,pieczarek,pieczarka,pieczarke,grzyby,grzybow,boczniaki,kurki,borowiki,podgrzybki,shitake
oliwki;🫒;veg;30;oliwki,oliwek,oliwka,oliwki zielone,oliwki czarne,kapary
fasola;🫘;veg;180;fasola,fasole,fasoli,fasola czerwona,fasola biala,fasolka,fasolke,fasolka szparagowa,ciecierzyca,ciecierzyce,ciecierzycy,soczewica,soczewice,soczewicy,groszek,groszku,groszek konserwowy,groch,bob,bobu,edamame
dynia;🎃;veg;21;dynia,dynie,dyni,dynia hokkaido
buraki;🥗;veg;14;buraki,burakow,burak,buraka,buraczki,buraczki tarte,rzodkiewka,rzodkiewki,rzodkiewek,kalarepa,rzepa,seler,selera,seler naciowy,por,pora,pietruszka,pietruszke,wloszczyzna,wloszczyzne,szparagi,szparagow,karczochy,imbir,imbiru
zioła;🌿;veg;4;koperek,koperku,szczypiorek,szczypiorku,bazylia,bazylie,bazylii,kolendra,kolendre,mieta,miete,rozmaryn,tymianek,oregano,natka pietruszki,kielki,kielkow
jabłka;🍎;fruit;14;jablka,jablek,jablko,jablkiem,jabluszko,jabluszka,antonowka,ligol,jonagold,szampion
gruszki;🍐;fruit;7;gruszki,gruszek,gruszka,gruszke,konferencja
banany;🍌;fruit;4;banany,bananow,banan,banana,bananki
pomarańcze;🍊;fruit;14;pomarancze,pomaranczy,pomarancza,pomaranczke,mandarynki,mandarynek,mandarynka,klementynki,grejpfrut,grejpfruta,pomelo
cytryna;🍋;fruit;14;cytryna,cytryne,cytryny,cytrynka,limonka,limonke,limonki
truskawki;🍓;fruit;3;truskawki,truskawek,truskawka,truskawke,maliny,malin,malinki,poziomki,porzeczki,zurawina
borówki;🫐;fruit;5;borowki,borowek,borowka,borowki amerykanskie,jagody,jagod,jezyny,jezyn,aronia
winogrona;🍇;fruit;7;winogrona,winogron,winogrono
wiśnie;🍒;fruit;4;wisnie,wisni,wisnia,czeresnie,czeresni,czeresnia
brzoskwinie;🍑;fruit;5;brzoskwinie,brzoskwin,brzoskwinia,nektarynki,nektarynek,nektarynka,morele,moreli,morela,sliwki,sliwek,sliwka,mirabelki
arbuz;🍉;fruit;7;arbuz,arbuza,melon,melona
ananas;🍍;fruit;7;ananas,ananasa,ananas w puszce
mango;🥭;fruit;5;mango
kiwi;🥝;fruit;7;kiwi
kokos;🥥;fruit;14;kokos,kokosa,wiorki kokosowe
granat;🍎;fruit;14;granat,granata,marakuja,liczi,figi,daktyle,daktyli,rabarbar,owoce,owocow,owoce mrozone
pierogi;🥟;meal;7;pierogi,pierogow,pierozki,pierogi ruskie,pierogi z miesem,pierogi z kapusta,uszka,uszek,pyzy,pyz,kluski slaskie,kopytka,kopytek,knedle,ravioli,tortellini,gnocchi,pielmieni,virtu,nasze smaki
pizza;🍕;meal;7;pizza,pizze,pizzy,pizza mrozona,guseppe,feliciana,donatello,ristorante,zapiekanka,zapiekanke
naleśniki;🥞;meal;4;nalesniki,nalesnikow,nalesnik,krokiety,krokietow
zupa;🍲;meal;4;zupa,zupe,zupy,zupka,rosol,rosolu,zurek,zurku,krupnik,krupniku,barszcz,barszczu,barszcz czerwony,barszcz bialy,pomidorowa,ogorkowa,krem z dyni,krem z pomidorow,grochowka,kapusniak,flaki,flakow,profi
zupka chińska;🍜;meal;180;zupka chinska,zupke chinska,zupki chinskiej,vifon,oyako,ramen,udon,nudle,amino,knorr goracy kubek
danie gotowe;🍲;meal;5;bigos,bigosu,leczo,gulasz,gulaszu,golabki,golabkow,fasolka po bretonsku,lasagne,lazania,strogonow,curry,chili con carne,risotto
kotlet;🧆;meal;3;kotlet,kotleta,kotlety,kotletow,kotleciki,pulpety,pulpeciki,klopsiki,de volaille,nugetsy,nuggetsy,stripsy,falafel,kotlet sojowy
burger;🍔;meal;3;burger,burgera,burgery,cheeseburger,smash burger,kanapka,kanapke,kanapki
frytki;🍟;meal;30;frytki,frytek,placki ziemniaczane,talarki,czastki ziemniaczane
sushi;🍣;meal;1;sushi,onigiri,kimbap
sałatka;🥗;meal;3;salatka,salatke,salatki,salatka jarzynowa,salatka cezar,salatka grecka,coleslaw,lisner,surowka,surowke
hummus;🥣;meal;7;hummus,hummusu,humus,humusu,hummus perla,guacamole,pasta jajeczna,pasta kanapkowa,pasta warzywna,smarowidlo,go vege,wawrzyniec
tofu;🧊;meal;14;tofu,tofu wedzone,tofu naturalne,tempeh,seitan
warzywa na patelnię;🥦;veg;90;warzywa na patelnie,warzyw na patelnie,mieszanka chinska,mieszanka warzywna,warzywa mrozone,mrozona wloszczyzna,hortex warzywa,frost
lody;🍦;meal;90;lody,lodow,lod,koral,grycan,magnum,marletto,algida,sorbet
passata pomidorowa;🍅;meal;90;passata,passate,passaty,passata pomidorowa,mutti,przecier pomidorowy,przecieru,koncentrat pomidorowy,koncentratu,pudliszki,dawtona
ketchup;🍅;meal;90;ketchup,ketchupu,keczup,keczupu,kotlin,heinz,madero ketchup
majonez;🫙;meal;30;majonez,majonezu,majonezik,winiary,kielecki,hellmanns,madero majonez
musztarda;🫙;meal;90;musztarda,musztarde,musztardy,musztarda sarepska,musztarda dijon,musztarda miodowa,roleski,kamis
chrzan;🫙;meal;30;chrzan,chrzanu,cwikla,cwikle,cwikly
pesto;🫙;meal;14;pesto,pesto zielone,pesto czerwone,pesto bazyliowe
sos;🫙;meal;60;sos,sosu,sos sojowy,kikkoman,sos rybny,sos worcestershire,sos teriyaki,sos slodko kwasny,sos czosnkowy,sos bbq,sos barbecue,sos tatarski,sos tysiaca wysp,sriracha,tabasco,sos bolonski,sos pomidorowy,sos carbonara,sos chrzanowy,lowicz sos
oliwa z oliwek;🫒;meal;180;oliwa,oliwe,oliwy,oliwa z oliwek,olej,oleju,olej rzepakowy,olej slonecznikowy,olej kokosowy,olej sezamowy,kujawski
ocet;🫙;meal;365;ocet,octu,ocet balsamiczny,ocet jablkowy,ocet winny,ocet ryzowy
dżem;🍓;fruit;30;dzem,dzemu,dzemik,dzem truskawkowy,dzem malinowy,dzem wisniowy,dzem brzoskwiniowy,powidla,powidel,konfitura,konfiture,marmolada,lowicz dzem,fruzelina
miód;🍯;meal;365;miod,miodu,miodem,miodek,miod wielokwiatowy,miod lipowy,miod gryczany,syrop klonowy,syrop z agawy
masło orzechowe;🥜;meal;90;maslo orzechowe,masla orzechowego,maselko orzechowe,pasta orzechowa,tahini,go on,sante
krem czekoladowy;🍫;bakery;90;nutella,nutelle,nutelli,krem czekoladowy,krem orzechowy,krem pistacjowy
makaron;🍝;meal;365;makaron,makaronu,spaghetti,penne,swiderki,kokardki,tagliatelle,makaron ryzowy,makaron sojowy,lubella,barilla,pastani
ryż;🍚;meal;365;ryz,ryzu,ryz bialy,ryz basmati,ryz jasminowy,ryz brazowy,ryz parboiled,ryz do sushi,ryz arborio,sonko,kupiec
kasza;🍚;meal;180;kasza,kasze,kaszy,kasza gryczana,kasza jaglana,kasza jeczmienna,peczak,bulgur,kuskus,kasza manna,komosa ryzowa,quinoa
płatki;🥣;bakery;180;platki,platkow,platki na mleku,platki owsiane,platkow owsianych,platki kukurydziane,corn flakes,musli,granola,owsianka,owsianki,platki sniadaniowe,chocapic,nesquik,cinnamon minis,cini minis,vitanella,kangus,lion platki
mąka;🌾;bakery;180;maka,make,maki,maka pszenna,maka zytnia,maka ziemniaczana,maka kukurydziana,maka tortowa,cukier,cukru,cukier brazowy,cukier trzcinowy,cukier puder,sol,soli,proszek do pieczenia,soda oczyszczona,kakao,budyn,kisiel,galaretka,zelatyna
orzechy;🥜;veg;90;orzechy,orzechow,orzechy wloskie,orzechy laskowe,nerkowce,orzechy nerkowca,pekan,orzeszki ziemne,fistaszki,pistacje,migdaly,migdalow,rodzynki,pestki dyni,slonecznik,sezam,siemie lniane,chia,bakalland,bakallino
czekolada;🍫;bakery;180;czekolada,czekolade,czekolady,czekoladka,czekoladki,milka,wedel,lindt,magnetic,baton,batonik,snickers,mars,twix,bounty,kitkat,prince polo,grzeski,princessa,knoppers,kinder bueno,kinder pingui,mleczna kanapka,ptasie mleczko,chalwa,sezamki
ciastka;🍪;bakery;60;ciastka,ciastek,ciastko,ciasteczka,ciasteczko,oreo,delicje,jezyki,pieguski,herbatniki,biszkopty,krakuski,bonitki,wafelki,goralki,familijne
żelki;🍬;bakery;180;zelki,zelkow,haribo,cukierki,cukierkow,krowki,michalki,raffaello,ferrero rocher,toffifee,pianki
chipsy;🥔;meal;90;chipsy,chipsow,czipsy,lays,crunchips,pringles,top chips,nachosy,doritos,chrupki,cheetos,przysnacki,paluszki,lajkonik,krakersy,tuc,popcorn,wafle ryzowe,wafle kukurydziane
woda;💧;drink;180;woda,wode,wody,woda gazowana,woda niegazowana,woda mineralna,polaris,zywiec zdroj,cisowianka,muszynianka,naleczowianka
sok;🧃;drink;5;sok,soku,sokiem,soczek,sok pomaranczowy,sok jablkowy,sok grejpfrutowy,sok pomidorowy,sok marchewkowy,nektar,riviva,tymbark,hortex,cappy,kubus,smoothie,koktajl,kompot,lemoniada
napój gazowany;🥤;drink;90;cola,cole,coli,coca cola,coca cola zero,cola zero,pepsi,sprite,fanta,7up,schweppes,tonik,ice tea,lipton ice tea,fuzetea,oshee,izotonik,powerade,red bull,monster,energetyk,black energy,tiger,be power,napoj
kawa;☕;drink;180;kawa,kawe,kawy,kawa ziarnista,kawa mielona,kawa rozpuszczalna,lavazza,jacobs,tchibo,mk cafe,nescafe,cafe dor,latte,cappuccino,espresso
herbata;🍵;drink;365;herbata,herbate,herbaty,herbata czarna,herbata zielona,herbata owocowa,lipton,saga,remsey,dilmah,yerba mate,matcha
piwo;🍺;drink;90;piwo,piwa,piwko,piwo bezalkoholowe,tyskie,zywiec,lech,okocim,heineken,ksiazece,perla,cydr,radler
wino;🍷;drink;180;wino,wina,wino czerwone,wino biale,wino rozowe,prosecco,szampan,wodka,wodke,whisky,gin,rum,likier`.trim();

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
const HEAD_SPLIT_PREPOSITIONS = new Set(['na', 'z', 'ze', 'w', 'we', 'do', 'bez', 'po', 'od', 'dla', 'pod', 'nad']);

/** @type {Map<string, { icon: string, category: string, canonical: string, shelfDays: number }>} */
const PHRASE_MAP = new Map();
/** @type {Map<string, { icon: string, category: string, canonical: string, shelfDays: number }>} */
const WORD_MAP = new Map();
/** @type {Array<{ prefix: string, meta: { icon: string, category: string, canonical: string, shelfDays: number } }>} */
const PREFIX_INDEX = [];
/** @type {Set<string>} */
const KNOWN_PRODUCT_WORDS = new Set();

/** @type {Array<{ canonical: string, icon: string, category: string, shelfDays: number, aliases: string[] }>} */
export const PRODUCTS_CATALOG = [];

(function buildIndexes() {
  const lines = PRODUCTS_CSV.split(/\r?\n/);
  const seenPrefixes = new Set();

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const parts = line.split(';');
    if (parts.length < 5) continue;

    const canonical = parts[0].trim();
    const icon = parts[1].trim();
    const category = parts[2].trim();
    const shelfDays = Math.max(1, Math.min(365, Number(parts[3].trim()) || 7));
    const aliases = parts[4]
      .split(',')
      .map((a) => foldPl(a).replace(/\s+/g, ' ').trim())
      .filter(Boolean);

    const meta = { icon, category, canonical, shelfDays };
    PRODUCTS_CATALOG.push({ canonical, icon, category, shelfDays, aliases });

    const allKeys = [foldPl(canonical).replace(/\s+/g, ' ').trim(), ...aliases];
    for (const key of allKeys) {
      if (!key) continue;
      for (const word of key.split(' ')) {
        if (word.length >= 3) KNOWN_PRODUCT_WORDS.add(word);
      }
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
  PREFIX_INDEX.sort((a, b) => b.prefix.length - a.prefix.length);
})();

function matchTokens(tokens, { allowPrefix = true } = {}) {
  if (tokens.length === 0) return null;
  const joined = tokens.join(' ');

  if (tokens.length > 1 && PHRASE_MAP.has(joined)) {
    return PHRASE_MAP.get(joined);
  }

  for (let i = 0; i + 2 < tokens.length; i += 1) {
    const tri = `${tokens[i]} ${tokens[i + 1]} ${tokens[i + 2]}`;
    if (PHRASE_MAP.has(tri)) return PHRASE_MAP.get(tri);
  }

  for (let i = 0; i + 1 < tokens.length; i += 1) {
    const bi = `${tokens[i]} ${tokens[i + 1]}`;
    if (PHRASE_MAP.has(bi)) return PHRASE_MAP.get(bi);
  }

  for (const tok of tokens) {
    if (WORD_MAP.has(tok)) return WORD_MAP.get(tok);
  }

  if (allowPrefix) {
    for (const tok of tokens) {
      if (tok.length < 5) continue;
      for (const entry of PREFIX_INDEX) {
        if (tok.startsWith(entry.prefix) || (entry.prefix.length >= 6 && tok.startsWith(entry.prefix.slice(0, -1)))) {
          return entry.meta;
        }
      }
    }
  }

  return null;
}

/**
 * Sprawdza, czy dane słowo (po foldPolish) występuje w lokalnej bazie produktów.
 * Używane przez parser jako bezpiecznik dla dopasowania przybliżonego (micro-fuzzy).
 * @param {string} foldedWord
 * @returns {boolean}
 */
export function isKnownProductWord(foldedWord) {
  return typeof foldedWord === 'string' && KNOWN_PRODUCT_WORDS.has(foldedWord);
}

/**
 * Zwraca pełny wpis z lokalnej bazy produktów (ikona, kategoria, kanon, typowa trwałość w dniach).
 * Uwzględnia głowę frazy przed przyimkiem ("płatki na mleku" -> płatki 🥣, "chleb z masłem" -> chleb 🍞),
 * przy zachowaniu dokładnych kolokacji ("pierś z kurczaka", "śledzie w śmietanie").
 * @param {string} foldedText
 * @returns {{ icon: string, category: string, canonical: string, shelfDays: number } | null}
 */
export function lookupProductEntry(foldedText) {
  if (typeof foldedText !== 'string' || !foldedText.trim()) return null;
  const clean = foldedText.replace(/[^a-z0-9%\s]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!clean) return null;

  if (EXCLUDED_NON_FOOD.some((ex) => clean.includes(ex))) {
    return null;
  }

  const tokens = clean.split(' ').filter(Boolean);
  if (tokens.length === 0) return null;

  // 1. Dokładna wielowyrazowa kolokacja na całym napisie (np. "pierś z kurczaka", "płatki na mleku")
  if (tokens.length > 1 && PHRASE_MAP.has(clean)) {
    return PHRASE_MAP.get(clean);
  }
  for (let i = 0; i + 2 < tokens.length; i += 1) {
    const tri = `${tokens[i]} ${tokens[i + 1]} ${tokens[i + 2]}`;
    if (PHRASE_MAP.has(tri)) return PHRASE_MAP.get(tri);
  }
  for (let i = 0; i + 1 < tokens.length; i += 1) {
    const bi = `${tokens[i]} ${tokens[i + 1]}`;
    if (PHRASE_MAP.has(bi)) return PHRASE_MAP.get(bi);
  }

  // 2. Głowa frazy przed pierwszym przyimkiem ("płatki" w "płatki na mleku", "ryż" w "ryż z jabłkiem")
  const prepIdx = tokens.findIndex((t, idx) => idx > 0 && HEAD_SPLIT_PREPOSITIONS.has(t));
  if (prepIdx > 0) {
    const headHit = matchTokens(tokens.slice(0, prepIdx), { allowPrefix: true });
    if (headHit) return headHit;
  }

  // 3. Pełne dopasowanie po wszystkich tokenach
  return matchTokens(tokens, { allowPrefix: true });
}

/**
 * Zwraca ikonkę emoji i kategorię z lokalnej bazy produktów.
 * @param {string} foldedText
 * @returns {{ icon: string, category: string } | null}
 */
export function lookupProductMeta(foldedText) {
  const entry = lookupProductEntry(foldedText);
  return entry ? { icon: entry.icon, category: entry.category } : null;
}

/**
 * Zwraca orientacyjną liczbę dni świeżości produktu z lokalnej bazy (np. mielone -> 2, mleko -> 7).
 * @param {string} foldedText
 * @returns {number | null}
 */
export function getTypicalShelfDaysFromFolded(foldedText) {
  const entry = lookupProductEntry(foldedText);
  return entry ? entry.shelfDays : null;
}
