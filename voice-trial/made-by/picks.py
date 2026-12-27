"""the takes chosen by reading what was heard in each -> pick3.json: by the words Whisper heard"""
import glob,json
T={}
for v in ("citiesfix3",):
    for f in sorted(glob.glob(f"out/voc/cand/{v}/_*.json")):
        for t in json.load(open(f)): T.setdefault(t["w"],[]).append(v+"/"+t["f"])
H=json.load(open("out/voc/heard.json"))
W="yichun=Each one.|grace-hollogne=Grass all on you.|hyeres=year.|baie-comeau=Baycomo|mont-joli=Mon Joly.|sept-iles=said Eel.|enontekio=And I'll take you.|joensuu=Yonsu|kajaani=Kaini|bydgoszcz=Bidgosh.|jonkoping=Yarn shopping|lycksele=Looks-a-ly.|ornskoldsvik=Earn Scholes week.|skelleftea=Shelf Deal.|ostersund=Airstur soon.|angelholm=Angle home.|lichinga=Lee Shunga.|chambery=Shambari.|nimes=Neem.|sarmellek=Charmelic.|montichiari=Montague Re.|tautii-magheraus=Totsi Magroge|recea=Resha|corlu=Jor-lu!|altintas=Altantash|mus=MOOSH|agri=Arroo|igdir=Ooh dear.|urmia=Ormia.|shang-i=Shang-Yi|shuishang=Shuei Zhang|araxa=Russia.|santarem=centering|monteria=Monterreya|tame=Tommy|tarija=Dariha.|jaen=Hyaan.|jauja=How her.|uray=Hooray.|ton phueng=Don Poon|phetchabun=Pet your boon.|nakhon phanom=Knock on panel|heho=Hey-ho!|changde=Shondu.|huizhou=Hey, Joe.|xiangyang=See ya, young.|olgii=Bulgee|changzhou=John Joe|heze=Haju.|rizhao=Rejo|bazhong=Bonjour!|jiagedaqi=Geogodachi|mohe=Mo-huh?|beauvechain=BoShan.|powidz=Povies|ljungbyhed=Young Bewid.|bidar=beater|pituffik=Be to offick.|chievres=Shiver.|siemirowice=Shemiro Veidze.|leznica wielka=Wenshitsa Vyoka|krolewo=Prolevo.|swidwin=Suede Veen|soderhamn=Suderham.|buckeburg=Book Bird|celle=Cellar|uige=Weez|reading=Reading|getafe=Hetafy|angers=Andre.|chabeuil=show boy|andrezieux-boutheon=Andres Eubodion|avord=A-Vor!|le havre=Lower here.|dinard=Deenar|quimper=Campair|dijon=Dizan.|amberieu=I'm Barry You.|cervia=Chervian|chotusice=How do I sit say?|sedlec=Sellers.|saricam=Sorry, John.|kuchyna=Go in ya.|fussa=Fousa.|conceicao do araguaia=Consejo do Aragua|sao roque=So ho-key.|juanjui=One way.|sumqayit=Soon guide|deyang=The Young|burang town=Boringtown.|siirt=Seared.|quzhou=Choo-Jo!|poitiers=Watch it|gwangju=Guanju|merville=Merville|mont-de-marsan=Mon de Marzun.|rivne=Rave-nee.|goin=Go on.|sirt=Seared.|rouyn-noranda=Roa Noranda"
R=json.load(open("out/voc/rank_citiesfix3.json")); O={}
for x in W.split("|"):
    k,h=x.split("="); c=[f for f in T.get(k,[]) if H[f]==h]
    if not c: print("no such", k, h, [H[f] for f in T.get(k,[])]); continue
    O[k]=max(c,key=lambda f:R[f.split("/")[1]][1])
O.update(json.load(open("pick_alt3.json")) if glob.glob("pick_alt3.json") else {})
json.dump(O,open("pick3.json","w")); print(len(O))
