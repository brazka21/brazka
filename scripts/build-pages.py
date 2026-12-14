"""Regenerate crawlable pages with prices and structured product data."""
import json,re,html
from datetime import datetime, timezone
from pathlib import Path
R=Path(__file__).resolve().parent.parent
D=json.loads((R/'games.json').read_text()); esc=html.escape
def write_clean(path,text):path.write_text('\n'.join(line.rstrip() for line in text.splitlines()).rstrip()+'\n')
collections={
 'local':('na-odnoy-ps5','Игры на двоих на одной PS5','Играйте рядом на одном телевизоре. В подборке есть игры с общим экраном и сплит-скрином; режим указан в каждой карточке.'),
 'split':('split-screen','Игры со сплит-скрином на PS5','Разделённый экран: у каждого игрока своя часть изображения. Нужны два совместимых контроллера.'),
 'online':('po-seti','Игры на двоих по сети на PS5','Для друзей на двух приставках. Проверьте совместимость версий и доступ к PS Plus; условия Friend’s Pass указаны в карточках.')}
rows=[e for group in D['groups'] for e in group['games']]
games={k:{**v,'id':k,'editions':[e for e in rows if e['gameId']==k]} for k,v in D['titles'].items()}
games={k:g for k,g in games.items() if g['editions']}
REGION_LABELS={'turkey':'🇹🇷 Турция','india':'🇮🇳 Индия','poland':'🇵🇱 Польша'}
def edition_regions(edition):return edition.get('regions',['turkey'])
def game_regions(game):return dict.fromkeys(r for e in game['editions'] for r in edition_regions(e))
def current_price(edition,region):
 if edition.get('availability',{}).get(region)=='unavailable':return None
 sale=edition.get('discounts',{}).get(region)
 if sale and sale.get('endsAt'):
  try:
   if datetime.fromisoformat(sale['endsAt'].replace('Z','+00:00'))<=datetime.now(timezone.utc):return None
  except ValueError:pass
 price=edition.get('prices',{}).get(region)
 return price if isinstance(price,(int,float)) and price>0 else None
def money(value):return f'{value:,.0f}'.replace(',','\u202f')+' ₽' if value else 'Уточнить цену'
def min_price(game,region):
 prices=[current_price(e,region) for e in game['editions']]
 prices=[p for p in prices if p]
 return min(prices) if prices else None
def url(g):return '/games/'+g['id']+'/'
def region_tile(label,price,best,multiple):
 selected=' best' if price and price==best else ''
 quote=' class="price-on-request"' if price is None else ''
 starting='<small>от</small>' if price and multiple else ''
 return f'<div class="tile-region{selected}"><span>{label}</span><strong{quote}>{starting}{money(price)}</strong></div>'
def tile(g):
 modes=g.get('multiplayer',{}).get('label','')
 prices={r:min_price(g,r) for r in game_regions(g)}
 available=[p for p in prices.values() if p]
 best=min(available) if available else None
 regions='<div class="tile-regions">'+''.join(region_tile(REGION_LABELS[r],prices[r],best,len(g['editions'])>1) for r in prices)+'</div>'
 return f'<a class="game-tile" href="{url(g)}" data-game="{g["id"]}"><div class="cover-wrap"><img src="{esc(g["image"])}" alt="{esc(g["title"])}" width="400" height="400" loading="lazy"></div><p class="tile-platform">{esc(g.get("platform","PS5"))}</p><h3 class="tile-title">{esc(g["title"])}</h3>'+ (f'<p class="coop-tile-label">{esc(modes)}</p>' if modes else '') +regions+'</a>'
nav='<nav class="collection-links" aria-label="Игры на двоих"><a class="filter" href="/catalog/">Все игры</a>'+''.join(f'<a class="filter" href="/collections/{slug}/">{esc(title.replace("Игры на двоих ","").replace("Игры со ","").replace(" на PS5", ""))}</a>' for slug,title,desc in collections.values())+'</nav>'
base=(R/'catalog/index.html').read_text()
base=re.sub(r'<!-- COLLECTIONS START -->.*?<!-- COLLECTIONS END -->','',base,flags=re.S)
base=base.replace('<div class="search-row">','<!-- COLLECTIONS START -->'+nav+'<!-- COLLECTIONS END -->\n        <div class="search-row">',1)
base=re.sub(r'<div class="game-grid" id="gameGrid" aria-live="polite">.*?</div>\s*<div class="empty-state"', '<div class="game-grid" id="gameGrid" aria-live="polite">'+''.join(tile(g) for g in games.values())+'</div>\n        <div class="empty-state"',base,flags=re.S)
base=base.replace('Для каталога включи JavaScript или','Чтобы оформить заказ,')
base=base.replace('href="./"','href="/"')
base=re.sub(r'(href|src)="(assets/|storefront\.)',r'\1="/\2',base)
base=re.sub(r'storefront\.js\?v=[^"\']+','storefront.js?v=gta-media1',base)
base=re.sub(r'storefront\.css\?v=[^"\']+','storefront.css?v=order-guide1',base)
if 'mc.yandex.ru/metrika/tag.js?id=112697107' not in base:
 base=base.replace('</head>', '''<!-- Yandex.Metrika counter -->
<script>
(function(m,e,t,r,i,k,a){
  m[i]=m[i]||function(){(m[i].a=m[i].a||[]).push(arguments)};
  m[i].l=1*new Date();
  for (var j=0;j<document.scripts.length;j++){if(document.scripts[j].src===r){return;}}
  k=e.createElement(t),a=e.getElementsByTagName(t)[0],k.async=1,k.src=r,a.parentNode.insertBefore(k,a)
})(window,document,'script','https://mc.yandex.ru/metrika/tag.js?id=112697107','ym');
ym(112697107,'init',{ssr:true,webvisor:true,clickmap:true,ecommerce:'dataLayer',referrer:document.referrer,url:location.href,accurateTrackBounce:true,trackLinks:true});
</script>
<noscript><div><img src="https://mc.yandex.ru/watch/112697107" style="position:absolute;left:-9999px" alt=""></div></noscript>
<!-- /Yandex.Metrika counter -->\n</head>''')
write_clean(R/'catalog/index.html',base)
paths=['/','/catalog/']
def page(path,title,desc,content=None,subset=None,image=None,schemas=None):
 s=base
 s=re.sub(r'<title>.*?</title>','<title>'+esc(title)+' | БРАЗКА</title>',s)
 for attr,key,val in [('name','description',desc),('property','og:title',title+' | БРАЗКА'),('property','og:description',desc),('property','og:url','https://brazka.shop'+path),('name','twitter:title',title+' | БРАЗКА'),('name','twitter:description',desc)]:
  s=re.sub(r'<meta '+attr+'="'+key+r'" content="[^"]*">',f'<meta {attr}="{key}" content="{esc(val)}">',s)
 s=re.sub(r'<link rel="canonical" href="[^"]*">',f'<link rel="canonical" href="https://brazka.shop{path}">',s)
 if image:
  for attr,key in [('property','og:image'),('name','twitter:image')]:s=re.sub(r'<meta '+attr+'="'+key+r'" content="[^"]*">',f'<meta {attr}="{key}" content="{esc(image)}">',s)
  for dimension in ['width','height']:s=re.sub(r'(<meta property="og:image:'+dimension+'" content=")[^"]*',r'\g<1>1024',s)
  s=re.sub(r'<meta property="og:image:type"[^>]*>','',s)
  s=re.sub(r'(<meta (?:property="og:image:alt"|name="twitter:image:alt") content=")[^"]*',lambda m:m[1]+esc(title),s)
 if content:
  s=s.replace('<div id="storeView">','<div id="storeView" hidden>')
  s=s.replace('<section class="detail-view shell" id="detailView" hidden aria-label="Игра и издания"></section>',f'<section class="detail-view shell" id="detailView" aria-label="Игра и издания">{content}</section>')
 if subset is not None:
  s=re.sub(r'<section class="(?:intro|catalog-intro) shell">.*?</section>','',s,flags=re.S)
  s=s.replace('<h2 id="catalogHeading">Каталог игр</h2>',f'<h1 id="catalogHeading">{esc(title)}</h1>')
  s=s.replace('<!-- COLLECTIONS START -->',f'<p id="collectionDescription" class="collection-description">{esc(desc)}</p><!-- COLLECTIONS START -->')
  start=s.index('<div class="game-grid" id="gameGrid"');end=s.index('<div class="empty-state"',start)
  s=s[:start]+'<div class="game-grid" id="gameGrid" aria-live="polite">'+''.join(tile(g) for g in subset)+'</div>'+s[end:]
 schema={'@context':'https://schema.org','@type':'BreadcrumbList','itemListElement':[{'@type':'ListItem','position':1,'name':'Каталог игр','item':'https://brazka.shop/catalog/'},{'@type':'ListItem','position':2,'name':title,'item':'https://brazka.shop'+path}]}
 if path=='/games/gta-vi/':
  s=s.replace('</head>','<link rel="stylesheet" href="/assets/gta-vi/media.css">\n</head>')
  s=s.replace('</body>','<script src="/assets/gta-vi/media.js" defer></script>\n</body>')
 structured=[schema]+(schemas or [])
 scripts=''.join('<script type="application/ld+json">'+json.dumps(item,ensure_ascii=False,separators=(',',':')).replace('<','\\u003c')+'</script>' for item in structured)
 s=s.replace('</head>',scripts+'</head>')
 target=R/path.strip('/')/'index.html';target.parent.mkdir(parents=True,exist_ok=True);write_clean(target,s);paths.append(path)
for g in games.values():
 m=g.get('multiplayer',{});lowest=[current_price(e,r) for e in g['editions'] for r in edition_regions(e)];lowest=[p for p in lowest if p]
 details=f'<a class="back-link" href="/catalog/" data-back>← Все игры</a><div class="detail-hero"><img class="detail-cover" src="{esc(g["image"])}" alt="{esc(g["title"])}" width="400" height="400"><div class="detail-info"><h1>{esc(g["title"])}</h1><p class="detail-description">{esc(g.get("description",""))}</p><p>{esc(g.get("platform","PS5"))}</p>'
 if lowest:details+=f'<p class="detail-intro-prices">от {money(min(lowest))}</p>'
 if m:details+=f'<section class="coop-info"><h2>Как играть вместе</h2><p>{esc(m["label"])}</p><p>{esc(m["note"])}</p></section>'
 details+='</div></div><h2>Издания</h2><div class="edition-list">'
 offers=[]
 for e in g['editions']:
  region_prices=''.join(f'<div class="tile-region"><span>{REGION_LABELS[r]}</span><strong>{money(current_price(e,r))}</strong></div>' for r in edition_regions(e))
  details+=f'<section class="coop-info server-edition"><h3>{esc(e["edition"])}</h3><div class="tile-regions" aria-label="Цены по регионам">{region_prices}</div><ul>'+''.join('<li>'+esc(f)+'</li>' for f in e.get('features',[]))+'</ul><a class="button primary" href="https://t.me/razim954">Выбрать и заказать</a></section>'
  for region in edition_regions(e):
   label=REGION_LABELS[region]
   price=current_price(e,region)
   if not price:continue
   offer={'@type':'Offer','name':f'{e["edition"]} — {label[2:].strip()}','sku':f'{g["id"]}-{e.get("editionId",region)}-{region}','price':price,'priceCurrency':'RUB','availability':'https://schema.org/InStock','url':'https://brazka.shop'+url(g)+f'?edition={e.get("editionId","")}&region={region}','seller':{'@type':'Organization','name':'БРАЗКА','url':'https://brazka.shop/'}}
   sale=e.get('discounts',{}).get(region)
   if sale and sale.get('endsAt'):offer['priceValidUntil']=sale['endsAt'][:10]
   offers.append(offer)
 details+='</div>'
 if g['id']=='gta-vi':details+=(R/'scripts/partials/gta-vi-media.html').read_text()
 details+=nav
 product={'@context':'https://schema.org','@type':'Product','name':g['title'],'description':g.get('description',''),'image':[g['image']],'url':'https://brazka.shop'+url(g),'category':'Цифровые игры PlayStation','offers':offers}
 page(url(g),g['title']+' — купить для PlayStation, издания',g.get('description','')+(' Регионы аккаунта: Турция, Индия, Польша.' if len(game_regions(g))>1 else ' Издания для Турции.')+' Заказ через Telegram.',details,image=g['image'],schemas=[product])
for mode,(slug,title,desc) in collections.items():page('/collections/'+slug+'/',title,desc,subset=[g for g in games.values() if g.get('multiplayer',{}).get(mode)])
(R/'sitemap.xml').write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+''.join(f'  <url><loc>https://brazka.shop{p}</loc></url>\n' for p in paths)+'</urlset>\n')
print(f'Built {len(games)} game pages, 3 collections, {len(paths)} sitemap URLs')

# Refresh editorial product prices and preserve the news sitemap after catalog builds.
import runpy
runpy.run_path(str(R/"scripts/build-news.py"))

