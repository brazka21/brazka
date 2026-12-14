'use strict';
if (!document.querySelector('.site-nav')) {
  document.querySelector('.store-header')?.insertAdjacentHTML('afterend', '<nav class="site-nav shell" aria-label="Разделы сайта"><a href="/catalog/">Каталог</a><a href="/#plus">PS Plus</a></nav>');
}

// Yandex.Metrika — BRAZKA
(function(m,e,t,r,i,k,a){
  m[i]=m[i]||function(){(m[i].a=m[i].a||[]).push(arguments)};
  m[i].l=1*new Date();
  for (let j=0;j<document.scripts.length;j++){if(document.scripts[j].src===r)return;}
  k=e.createElement(t);a=e.getElementsByTagName(t)[0];k.async=1;k.src=r;a.parentNode.insertBefore(k,a);
})(window,document,'script','https://mc.yandex.ru/metrika/tag.js?id=112697107','ym');
ym(112697107,'init',{ssr:true,webvisor:true,clickmap:true,ecommerce:'dataLayer',referrer:document.referrer,url:location.href,accurateTrackBounce:true,trackLinks:true});

const CONTACT_URL = 'https://t.me/razim954';
const REGIONS = ['turkey'];
const REGION_LABELS = {turkey:'🇹🇷 Турция',india:'🇮🇳 Индия',poland:'🇵🇱 Польша'};
const editionRegions = edition => edition.regions ?? REGIONS;
const gameRegions = game => [...new Set(game.editions.flatMap(editionRegions))];
const editionPrice = edition => Math.min(...editionRegions(edition).map(region=>currentPrice(edition,region)??Infinity));
const plusAnnualPromotion = {
  endsAt: Date.parse('2026-12-01T00:00:00+03:00'),
  prices: { essential: 5990, extra: 8590, deluxe: 8590 },
  note: 'До 30 ноября включительно по времени Турции. Акционная цена действует, если предложение доступно на вашем аккаунте.'
};
function plusPromotionPrice(planId, months, now = Date.now()) {
  if (months !== 12 || now >= plusAnnualPromotion.endsAt) return null;
  return plusAnnualPromotion.prices[planId] ?? null;
}

const money = value => Number.isFinite(value) && value > 0 ? new Intl.NumberFormat('ru-RU').format(value) + ' ₽' : 'Уточнить цену';
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cleanSearch = value => String(value).toLowerCase().replace(/[™®’'`]/g,'').replace(/ё/g,'е').replace(/[^a-zа-я0-9]+/g,' ').trim();
function activeDiscount(edition, region, now=Date.now()) {
  if(!editionRegions(edition).includes(region))return null;
  if(edition.availability?.[region]==='unavailable')return null;
  const sale = edition.discounts?.[region];
  return sale && sale.percent > 0 && Date.parse(sale.endsAt) > now ? sale : null;
}
function currentPrice(edition, region, now=Date.now()) {
  if(!editionRegions(edition).includes(region))return null;
  if(edition.availability?.[region]==='unavailable')return null;
  const sale=edition.discounts?.[region];
  if(sale?.endsAt && Date.parse(sale.endsAt)<=now) return null;
  const price=edition.prices?.[region];
  return Number.isFinite(price)&&price>0 ? price : null;
}
function minPrice(game,region) { const values=game.editions.map(e=>currentPrice(e,region)).filter(Number.isFinite);return values.length?Math.min(...values):null; }
function lowestPrice(game) {const p=gameRegions(game).map(r=>minPrice(game,r)).filter(Number.isFinite);return p.length?Math.min(...p):Infinity;}
function maxDiscount(game) {return Math.max(0,...game.editions.flatMap(e=>editionRegions(e).map(r=>activeDiscount(e,r)?.percent||0)));}
function normalizeCatalog(data) {
  const byId=new Map();
  for(const group of data.groups||[])for(const edition of group.games||[]){
    const id=edition.gameId;
    if(!id)continue;
    if(!byId.has(id)){const meta=data.titles?.[id]||{};byId.set(id,{...meta,id,title:meta.title||edition.title,editions:[]});}
    byId.get(id).editions.push(edition);
  }
  return [...byId.values()].map(game=>({...game,image:game.image||game.editions[0].image,editions:game.editions.sort((a,b)=>(a.editionOrder??10)-(b.editionOrder??10)),search:cleanSearch([game.title,...(game.aliases||[]),...game.editions.map(e=>e.edition)].join(' '))}));
}
function filterGames(games,{query='',filter='all',sort='featured'}={}){
  const words=cleanSearch(query).split(' ').filter(Boolean);
  // A named game search always covers the entire catalogue, including sale items.
  const matches=games.filter(g=>words.every(w=>g.search.includes(w))&&(words.length||filter==='all'||g.multiplayer?.[filter]||(filter==='sale'&&maxDiscount(g)>0)||(filter==='premium'&&g.editions.some(e=>/deluxe|ultimate|premium|vault|gold|eclipse|ultra/i.test(e.edition)))||(filter==='new'&&Date.parse(g.releaseDate)<=Date.now()&&Date.parse(g.releaseDate)>=Date.now()-30*86400000)||(filter==='preorder'&&Date.parse(g.releaseDate)>Date.now())));
  return matches.sort((a,b)=>sort==='price-asc'?lowestPrice(a)-lowestPrice(b):sort==='price-desc'?lowestPrice(b)-lowestPrice(a):sort==='title'?a.title.localeCompare(b.title,'ru'):(a.priority??99)-(b.priority??99));
}
function gameUrl(game,edition){return '/games/'+game.id+'/'+(edition?'?edition='+encodeURIComponent(edition.editionId):'');}
const collectionModes={'na-odnoy-ps5':'local','split-screen':'split','po-seti':'online'};
const collectionTitles={local:'Игры на двоих на одной PS5',split:'Игры со сплит-скрином на PS5',online:'Игры на двоих по сети на PS5'};
if(typeof module!=='undefined'&&module.exports)module.exports={normalizeCatalog,filterGames,activeDiscount,currentPrice,minPrice,money,cleanSearch};
if(typeof document!=='undefined'){
  let games=[],catalogData,query='',filter='all',sort='featured',selectedGame,selectedEdition,selectedRegion='turkey',selectedPoints,selectedPointsRegion='turkey',catalogScroll=0;
  const CART_KEY='brazka-cart-v1';
  let cart=[],cartOpener=null,sharedCartLoaded=false;
  const $=id=>document.getElementById(id);
  const gtaMedia=$('gta-media');
  const rootTitle=document.body.classList.contains('home-page')?'BRAZKA — игры PlayStation и PS Plus':'БРАЗКА — каталог игр PlayStation, цены Турции';
  const planData={essential:{name:'Essential',image:'/assets/ps-essential.png',note:'Онлайн, игры месяца и облачные сохранения.',prices:{1:890,3:2990,12:6990}},extra:{name:'Extra',image:'/assets/ps-extra.png',note:'Каталог игр и все возможности Essential.',prices:{1:1290,3:3890,12:10190}},deluxe:{name:'Deluxe',image:'/assets/ps-deluxe.png',note:'Классика, пробные версии и все возможности Extra.',prices:{1:1390,3:4290,12:11490}}};
  const planPrice=(planId,term,now=Date.now())=>plusPromotionPrice(planId,term,now)??planData[planId].prices[term];
  let plan='essential',months=12;
  function toast(text){$('toast').textContent=text;$('toast').hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('toast').hidden=true,5000);}
  function cartId(item){return [item.type,item.gameId||'',item.editionId||'',item.packId||'',item.planId||'',item.months||'',item.region||''].join(':');}
  function validCartItem(item){
    if(!item||typeof item!=='object')return null;
    if(item.type==='game'&&typeof item.gameId==='string'&&typeof item.editionId==='string'&&Object.hasOwn(REGION_LABELS,item.region))return {type:'game',gameId:item.gameId,editionId:item.editionId,region:item.region};
    if(item.type==='points'&&typeof item.gameId==='string'&&typeof item.packId==='string'&&REGIONS.includes(item.region))return {type:'points',gameId:item.gameId,packId:item.packId,region:item.region};
    if(item.type==='plus'&&PLUS_PLAN_IDS.includes(item.planId)&&[1,3,12].includes(Number(item.months)))return {type:'plus',planId:item.planId,months:Number(item.months)};
    return null;
  }
  const PLUS_PLAN_IDS=['essential','extra','deluxe'];
  function loadSavedCart(){try{const value=JSON.parse(localStorage.getItem(CART_KEY)||'[]');cart=Array.isArray(value)?value.map(validCartItem).filter(Boolean).slice(0,12):[];}catch{cart=[];}}
  function saveCart(){try{localStorage.setItem(CART_KEY,JSON.stringify(cart));}catch{}renderCart();}
  function resolveCartItem(item){
    if(item.type==='game'){
      const game=games.find(g=>g.id===item.gameId),edition=game?.editions.find(e=>e.editionId===item.editionId);if(!edition||!editionRegions(edition).includes(item.region))return null;
      const price=currentPrice(edition,item.region);
      return {...item,product:game.title,edition:edition.edition,regionLabel:REGION_LABELS[item.region],price,image:edition.image||game.image};
    }
    if(item.type==='points'){
      const game=games.find(g=>g.id===item.gameId),pack=game?.fcPoints?.packs.find(p=>p.id===item.packId);if(!game||!pack)return null;
      return {...item,product:'EA SPORTS FC 27',edition:`${pack.label} · FC Points`,regionLabel:REGION_LABELS[item.region],price:pack.prices?.[item.region]||null,image:game.image};
    }
    if(item.type==='plus'){
      const data=planData[item.planId];if(!data)return null;
      return {...item,product:'PlayStation Plus',edition:`${data.name} · ${item.months} мес.`,regionLabel:'🇹🇷 Турция',price:planPrice(item.planId,item.months)||null,image:data.image};
    }
    return null;
  }
  function resolvedCart(){return cart.map(resolveCartItem).filter(Boolean);}
  function cartTotal(items=resolvedCart()){return items.some(item=>!Number.isFinite(item.price)||item.price<=0)?null:items.reduce((sum,item)=>sum+item.price,0);}
  function cartPayload(){return {v:1,i:cart};}
  function encodeCart(){return btoa(JSON.stringify(cartPayload())).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');}
  function decodeCart(value){
    try{const base=value.replaceAll('-','+').replaceAll('_','/');const parsed=JSON.parse(atob(base+'='.repeat((4-base.length%4)%4)));if(parsed?.v!==1||!Array.isArray(parsed.i))return [];return parsed.i.map(validCartItem).filter(Boolean).slice(0,12);}catch{return [];}
  }
  function shareUrl(){const url=new URL('/',location.origin);url.searchParams.set('cart',encodeCart());return url.toString();}
  function cartText(items=resolvedCart()){
    const total=cartTotal(items),lines=items.map((item,index)=>`${index+1}. ${item.product} — ${item.edition} — ${item.regionLabel} — ${money(item.price)}`);
    return `Корзина BRAZKA\n${lines.join('\n')}\n\nИтого: ${total!==null?money(total):'уточним после проверки цен'}\nПеред оплатой подтвердим наличие и актуальную цену.\n${shareUrl()}`;
  }
  function renderCart(){
    const items=resolvedCart(),count=$('cartCount'),button=$('cartButton'),list=$('cartItems'),empty=$('cartEmpty'),footer=$('cartFooter');
    if(count)count.textContent=String(cart.length);if(button)button.classList.toggle('has-items',cart.length>0);if(!list)return;
    list.innerHTML=items.map(item=>`<article class="cart-item"><img class="cart-item-image" src="${escapeHtml(item.image)}" alt="" width="76" height="76"><div class="cart-item-copy"><strong>${escapeHtml(item.product)}</strong><span>${escapeHtml(item.edition)}</span><span>${escapeHtml(item.regionLabel)}</span></div><div class="cart-item-price"><strong class="${item.price?'':'price-on-request'}">${money(item.price)}</strong><button class="cart-remove" type="button" data-cart-remove="${escapeHtml(cartId(item))}">Убрать</button></div></article>`).join('');
    const hasItems=items.length>0;empty.hidden=hasItems;footer.hidden=!hasItems;const total=cartTotal(items);$('cartTotal').textContent=total!==null?money(total):'Итог уточним';$('cartTotal').classList.toggle('price-on-request',total===null);
  }
  function addToCart(item){
    const normalized=validCartItem(item);if(!normalized)return;
    const id=cartId(normalized),existing=cart.findIndex(value=>cartId(value)===id);
    if(existing>=0){toast('Этот товар уже в корзине');openCart();return;}
    cart.push(normalized);saveCart();toast('Добавлено в корзину');
    if(typeof ym==='function')ym(112697107,'reachGoal','cart_add',{kind:normalized.type});
  }
  function openCart(opener){cartOpener=opener||document.activeElement;renderCart();$('cartModal').hidden=false;document.body.style.overflow='hidden';requestAnimationFrame(()=>document.querySelector('[data-cart-close]')?.focus());if(typeof ym==='function')ym(112697107,'reachGoal','cart_open',{items:cart.length});}
  function closeCart(){$('cartModal').hidden=true;document.body.style.overflow='';cartOpener?.focus?.({preventScroll:true});cartOpener=null;}
  function cartOrder(){
    const items=resolvedCart(),total=cartTotal(items);
    return {kind:'cart',product:`Корзина BRAZKA · ${items.length} поз.`,edition:items.map((item,index)=>`${index+1}) ${item.product} / ${item.edition}`).join(' · '),region:items.map(item=>item.regionLabel).join(' · '),price:total!==null?`Итого ${money(total)}`:'Итог уточним',image:items[0]?.image||''};
  }
  function addOrderGuide(after){
    after.insertAdjacentHTML('afterend', `<details class="order-guide">
      <summary>Как купить</summary>
      <ol>
        <li>Выбери издание игры или тариф и срок подписки.</li>
        <li>Нажми «Заказать» или «Оформить подписку» и оставь контакт.</li>
        <li>Подтвердим цену и наличие до оплаты и объясним, как получить покупку.</li>
      </ol>
      <a href="/returns/">Возврат оплаты и помощь с кодами ↗</a>
    </details>`);
  }
  function installCartButtons(){
    const planOrder=$('planOrder');
    if(planOrder&&!$('addPlanToCart')){const actions=document.createElement('div');actions.className='subscription-actions';const add=document.createElement('button');add.className='button secondary';add.id='addPlanToCart';add.type='button';add.textContent='+ В корзину';planOrder.parentNode.insertBefore(actions,planOrder);actions.append(add,planOrder);addOrderGuide(actions);}
  }
  function hydrateSharedCart(){
    if(sharedCartLoaded)return;sharedCartLoaded=true;const value=new URLSearchParams(location.search).get('cart');if(!value)return;
    const shared=decodeCart(value);if(!shared.length){toast('Не удалось открыть корзину по ссылке');return;}cart=shared;saveCart();openCart();toast('Готовая корзина открыта — цены обновлены с сайта');
  }
  async function copyValue(value,success){try{await navigator.clipboard.writeText(value);toast(success);}catch{toast('Не удалось скопировать. Открой ссылку в обычном браузере.');}}
  function initCart(){loadSavedCart();installCartButtons();renderCart();}
  function tile(game){
    const sale=maxDiscount(game),best=lowestPrice(game);
    return `<a class="game-tile" href="${gameUrl(game)}" data-game="${escapeHtml(game.id)}" aria-label="${escapeHtml(game.title)} — выбрать издание"><div class="cover-wrap"><img src="${escapeHtml(game.image)}" alt="${escapeHtml(game.title)}" loading="lazy" decoding="async" width="400" height="400"><div class="tile-badges">${sale?`<span class="sale-badge">−${sale}% PS Store</span>`:''}<span class="edition-count">${game.editions.length} изд.</span></div></div><p class="tile-platform">${escapeHtml(game.platform||'PS5')}${Date.parse(game.releaseDate)>Date.now()?' · ПРЕДЗАКАЗ':''}</p><h3 class="tile-title">${escapeHtml(game.title)}</h3>${game.multiplayer?`<p class="coop-tile-label">${escapeHtml(game.multiplayer.label)}</p>`:''}<div class="tile-regions">${gameRegions(game).map(r=>{const p=minPrice(game,r);return `<div class="tile-region ${p===best?'best':''}"><span>${REGION_LABELS[r]}</span><strong class="${p?'':'price-on-request'} ${sale?'sale-pulse':''}">${p&&game.editions.length>1?'<small>от</small>':''}${money(p)}</strong></div>`}).join('')}</div></a>`;
  }
  function renderGrid(){
    const matches=filterGames(games,{query,filter,sort});$('gameGrid').innerHTML=matches.map(tile).join('');$('gameGrid').hidden=!matches.length;$('emptyState').hidden=!!matches.length;
    $('catalogCount').textContent=query?`${matches.length} из ${games.length}`:`${matches.length} игр`;
    $('saleCount').textContent=games.filter(g=>maxDiscount(g)>0).length;
    $('searchContext').hidden=!(query&&filter!=='all');$('searchContext').textContent='Поиск по всем играм, включая скидки и предзаказы';
    document.querySelectorAll('[data-filter]').forEach(b=>{const active=!query&&b.dataset.filter===filter;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));});
  }
  function renderFeature(){
    if(!$('featureBanner'))return;
    const gta=games.find(g=>g.id==='gta-vi');if(!gta)return;
    const ultimate=gta.editions.find(e=>/ultimate/i.test(e.edition))||gta.editions[0];
    const price=editionPrice(ultimate);
    const releaseStatus=Date.parse(gta.releaseDate)>Date.now() ? "ПРЕДЗАКАЗ" : "УЖЕ НА PS5";
    $('featureBanner').innerHTML=`<img class="feature-art" src="/assets/gta6-rooftop-hero.webp" alt="Джейсон и Люсия на крыше над Вайс-Сити" width="2048" height="1152" fetchpriority="high"><div class="feature-copy"><p class="eyebrow">В ЦЕНТРЕ ВНИМАНИЯ · ${releaseStatus}</p><h2>Grand Theft Auto VI</h2><p>${escapeHtml(ultimate.edition)} · ${escapeHtml(gta.release||'19 ноября')}</p><div class="feature-bottom"><span class="feature-price"><small>от</small> ${money(price)}</span><a class="button primary" href="${gameUrl(gta,ultimate)}" data-game="${gta.id}" data-edition="${ultimate.editionId}">Выбрать издание ↗</a></div></div>`;
    const picks=[{game:gta,edition:ultimate},...games.filter(g=>maxDiscount(g)>0).sort((a,b)=>maxDiscount(b)-maxDiscount(a)).slice(0,5).map(game=>({game,edition:game.editions.filter(e=>REGIONS.some(r=>activeDiscount(e,r))).sort((a,b)=>Math.min(...REGIONS.map(r=>currentPrice(a,r)??Infinity))-Math.min(...REGIONS.map(r=>currentPrice(b,r)??Infinity)))[0]}))];
    const seg=picks.map(({game,edition})=>{const p=editionPrice(edition);return `<a class="ticker-offer" href="${gameUrl(game,edition)}" data-game="${game.id}" data-edition="${edition.editionId}"><span>${escapeHtml(game.title)} · ${escapeHtml(edition.edition)}</span><b>${money(p)}</b></a>`}).join('');
    $('tickerTrack').innerHTML=`<div class="ticker-segment">${seg}</div><div class="ticker-segment" aria-hidden="true">${seg.replaceAll('<a ','<a tabindex="-1" ')}</div>`;$('offersStrip').hidden=false;
  }
  function detailShell(game){
    $('detailView').innerHTML=`<a class="back-link" href="/catalog/" data-back>← Все игры</a><div class="detail-hero"><img id="detailCover" class="detail-cover" src="${escapeHtml(selectedEdition.image||game.image)}" alt="${escapeHtml(game.title)} — ${escapeHtml(selectedEdition.edition)}" width="400" height="400"><div class="detail-info"><p class="eyebrow">PLAYSTATION · ВЫБЕРИ СВОЁ ИЗДАНИЕ</p><h1 tabindex="-1">${escapeHtml(game.title)}</h1><p class="detail-description">${escapeHtml(game.description||'Сравни издания и выбери регион своего аккаунта.')}</p>${game.multiplayer?`<section class="coop-info"><h2>Как играть вместе</h2><p>${escapeHtml(game.multiplayer.label)}</p><p>${escapeHtml(game.multiplayer.note)}</p></section>`:''}<div class="detail-meta"><span>${escapeHtml(game.platform||'PS5')}</span><span>${escapeHtml(game.release||'Уже в продаже')}</span><span>Изданий: ${game.editions.length}</span></div><p class="detail-intro-prices">от ${money(lowestPrice(game))}</p></div><p class="detail-description">${escapeHtml(game.description||'Сравни издания и выбери регион своего аккаунта.')}</p></div><div class="editions-heading"><h2>Выбери издание</h2><span class="muted">Полные версии игры</span></div><div class="edition-layout"><div class="edition-list" id="editionList" role="group" aria-label="Издания игры"></div><aside class="purchase-panel" id="purchasePanel" aria-label="Выбранное издание и заказ"></aside></div>${game.fcPoints?`<section class="points-section" id="fcPoints"><div class="points-heading"><div><p class="eyebrow">ULTIMATE TEAM</p><h2>${escapeHtml(game.fcPoints.title)}</h2><p>${escapeHtml(game.fcPoints.note)}</p></div><span class="points-badge">Только для FC 27</span></div><div id="pointsContent"></div></section>`:''}<section class="related-section"><div class="section-heading"><h2>Ещё в каталоге</h2></div><div class="game-grid">${games.filter(g=>g.id!==game.id).sort((a,b)=>(a.priority??99)-(b.priority??99)).slice(0,6).map(tile).join('')}</div></section><div class="mobile-order-bar" id="mobileOrderBar" aria-label="Быстрое оформление заказа"></div>`;
    if(game.id==='gta-vi'&&gtaMedia)$('detailView').querySelector('.related-section').before(gtaMedia);
    renderEdition();
    if(game.fcPoints){selectedPoints=game.fcPoints.packs.find(p=>p.id==='500')||game.fcPoints.packs[0];selectedPointsRegion='turkey';renderPoints();}
  }
  function renderEdition(){
    const game=selectedGame,edition=selectedEdition;
    if(!editionRegions(edition).includes(selectedRegion))selectedRegion=editionRegions(edition)[0];
    const cover=$('detailCover');cover.src=edition.image||game.image;cover.alt=`${game.title} — ${edition.edition}`;
    $('editionList').innerHTML=game.editions.map(e=>{const p=editionPrice(e),discount=Math.max(...editionRegions(e).map(r=>activeDiscount(e,r)?.percent||0));return `<button class="edition-choice ${e.editionId===edition.editionId?'selected':''}" data-select-edition="${escapeHtml(e.editionId)}" aria-pressed="${e.editionId===edition.editionId}"><img class="edition-thumb" src="${escapeHtml(e.image||game.image)}" alt="" width="68" height="68" loading="lazy"><span><span class="edition-name">${escapeHtml(e.edition)}</span><span class="edition-summary">${escapeHtml(e.summary||'Полная игра')}</span></span><span class="edition-from">${Number.isFinite(p)?`<small>от</small>${money(p)}`:`<span class="edition-stock">${escapeHtml(e.availabilityLabel||'Уточнить цену')}</span>`}${discount?`<span class="sale-badge">−${discount}% в PS Store</span>`:''}</span></button>`}).join('');
    renderPurchase();
  }
  function renderPurchase(){
    const game=selectedGame,e=selectedEdition;
    const sale=activeDiscount(e,selectedRegion),price=currentPrice(e,selectedRegion),unavailable=e.availability?.[selectedRegion]==='unavailable';
    $('purchasePanel').innerHTML=`<p class="purchase-kicker">${escapeHtml(game.title)}</p><h3>${escapeHtml(e.edition)}</h3><div class="region-options" role="group" aria-label="Регион аккаунта">${editionRegions(e).map(r=>{const p=currentPrice(e,r),discount=activeDiscount(e,r),old=e.oldPrices?.[r];return `<button class="region-option ${r===selectedRegion?'selected':''}" data-region="${r}" aria-pressed="${r===selectedRegion}"><span class="region-label">${REGION_LABELS[r]}</span><strong class="${e.availability?.[r]==='unavailable'?'unavailable-price':p?'':'price-on-request'}">${e.availability?.[r]==='unavailable'?'Недоступно':money(p)}</strong>${discount&&old>p?`<del>${money(old)}</del>`:''}${discount?`<span class="sale-badge">−${discount.percent}% в PS Store</span>`:''}</button>`}).join('')}</div>${sale?`<p class="sale-timing">Скидка в PS Store до ${new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long',timeZone:'UTC'}).format(new Date(sale.endsAt))}</p>`:''}${unavailable?`<p class="availability-note">${escapeHtml(e.availabilityLabel||'Сейчас недоступно')}</p>`:''}<a class="button primary order-cta" href="${CONTACT_URL}" target="_blank" rel="noopener" id="gameOrder">${price?'Заказать за '+money(price):unavailable?'Уточнить варианты в Telegram':'Уточнить цену в Telegram'} ↗</a><p class="order-context">${REGION_LABELS[selectedRegion]} · ${escapeHtml(e.edition)}<br>Детали заказа скопируем для отправки в чат.</p><div class="edition-includes"><h4>Что входит</h4><ul>${(e.features?.length?e.features:['Полная версия игры']).map(f=>`<li>${escapeHtml(f)}</li>`).join('')}</ul></div>${e.notice?`<p class="edition-notice">${escapeHtml(e.notice)}</p>`:''}<button class="order-copy" id="copyOrder">Скопировать заказ</button>`;
    const orderButton=$('gameOrder');
    if(orderButton){const actions=document.createElement('div');actions.className='purchase-actions';const add=document.createElement('button');add.className='button secondary';add.id='addGameToCart';add.type='button';add.textContent='+ В корзину';orderButton.parentNode.insertBefore(actions,orderButton);actions.append(add,orderButton);addOrderGuide(actions);}
    renderMobileOrder();
  }
  function renderMobileOrder(){
    const bar=$('mobileOrderBar');if(!bar||!selectedGame||!selectedEdition)return;
    const price=currentPrice(selectedEdition,selectedRegion),unavailable=selectedEdition.availability?.[selectedRegion]==='unavailable';
    bar.innerHTML=`<div><small>${escapeHtml(selectedEdition.edition)} · ${REGION_LABELS[selectedRegion]}</small><strong class="${price||unavailable?'':'price-on-request'}">${unavailable?'Недоступно':money(price)}</strong></div><div class="mobile-order-actions"><button class="button secondary mobile-cart-add" type="button" id="mobileAddGameToCart" aria-label="Добавить в корзину">+</button><button class="button primary" type="button" id="mobileGameOrder">${price?'Оформить':'Уточнить'}</button></div>`;
  }
  function renderPoints(){
    const section=$('pointsContent'),points=selectedGame.fcPoints;
    if(!section||!points||!selectedPoints)return;
    section.innerHTML=`<div class="points-layout"><div class="points-grid" role="group" aria-label="Номиналы FC Points">${points.packs.map(p=>`<button class="point-choice ${p.id===selectedPoints.id?'selected':''}" data-select-points="${escapeHtml(p.id)}" aria-pressed="${p.id===selectedPoints.id}"><strong>${escapeHtml(p.label)}</strong><span><i>🇹🇷 Турция</i><b>${money(p.prices.turkey)}</b></span></button>`).join('')}</div><aside class="points-panel"><p class="purchase-kicker">EA SPORTS FC 27</p><h3>${escapeHtml(selectedPoints.label)}</h3><div class="region-options" role="group" aria-label="Регион аккаунта для FC Points">${REGIONS.map(r=>`<button class="region-option ${r===selectedPointsRegion?'selected':''}" data-points-region="${r}" aria-pressed="${r===selectedPointsRegion}"><span class="region-label">${REGION_LABELS[r]}</span><strong class="${selectedPoints.prices[r]?'':'price-on-request'}">${money(selectedPoints.prices[r])}</strong></button>`).join('')}</div><div class="purchase-actions"><button class="button secondary" type="button" id="addPointsToCart">+ В корзину</button><a class="button primary order-cta" href="${CONTACT_URL}" target="_blank" rel="noopener" id="pointsOrder">${selectedPoints.prices[selectedPointsRegion]?'Заказать':'Уточнить цену'} ↗</a></div><p class="order-context">${REGION_LABELS[selectedPointsRegion]} · ${escapeHtml(selectedPoints.label)} · ${money(selectedPoints.prices[selectedPointsRegion])}<br>Выбранный номинал скопируем для отправки в чат.</p><button class="order-copy" id="copyPointsOrder">Скопировать заказ</button></aside></div>`;
  }
  function orderText(){return `Привет! Хочу заказать ${selectedGame.title}, ${selectedEdition.edition}. Регион: ${REGION_LABELS[selectedRegion]}. Цена на сайте: ${money(currentPrice(selectedEdition,selectedRegion))}. ${location.origin}${gameUrl(selectedGame,selectedEdition)}`;}
  function pointsOrderText(){return `Привет! Хочу заказать ${selectedPoints.label} для EA SPORTS FC 27. Регион аккаунта: Турция. Цена на сайте: ${money(selectedPoints.prices[selectedPointsRegion])}. ${location.origin}${gameUrl(selectedGame)}#fcPoints`;}
  function selectRoute({scroll=true}={}){
    const params=new URLSearchParams(location.search),pathGame=location.pathname.match(/^\/games\/([^/]+)\/?$/),id=pathGame?.[1]||params.get('game');
    const collection=location.pathname.match(/^\/collections\/([^/]+)\/?$/);
    if(!id){filter=collectionModes[collection?.[1]]||(['new','preorder','sale'].includes(params.get('filter'))?params.get('filter'):'all');renderGrid();$('catalogHeading').textContent=collectionTitles[filter]||'Каталог игр';}
    const canonical='https://brazka.shop'+(id?'/games/'+encodeURIComponent(id)+'/':collection?location.pathname:location.pathname.startsWith('/catalog')?'/catalog/':'/');
    document.querySelector('link[rel=canonical]').href=canonical;document.querySelector('meta[property="og:url"]').content=canonical;
    const game=games.find(g=>g.id===id);
    if(!id){$('storeView').hidden=false;$('detailView').hidden=true;document.title=collectionTitles[filter]?collectionTitles[filter]+' | БРАЗКА':rootTitle;selectedGame=null;if(scroll)requestAnimationFrame(()=>{if(location.hash==='#plus')$('plus').scrollIntoView({behavior:'smooth',block:'start'});else window.scrollTo(0,catalogScroll);});return;}
    $('storeView').hidden=true;$('detailView').hidden=false;
    if(!game){$('detailView').innerHTML='<a class="back-link" href="/catalog/" data-back>← Все игры</a><div class="empty-state"><h1>Игра не найдена</h1><p>Вернись в каталог или напиши нам — найдём нужное издание.</p><a class="button primary" href="'+CONTACT_URL+'" target="_blank" rel="noopener">Написать ↗</a></div>';return;}
    selectedGame=game;
    const match=game.editions.find(e=>e.editionId===params.get('edition'));
    selectedEdition=match||game.editions.filter(e=>Number.isFinite(editionPrice(e))).sort((a,b)=>editionPrice(a)-editionPrice(b))[0]||game.editions[0];
    const requestedRegion=params.get('region');
    selectedRegion=editionRegions(selectedEdition).includes(requestedRegion)&&selectedEdition.availability?.[requestedRegion]!=='unavailable'
      ?requestedRegion
      :editionRegions(selectedEdition).reduce((a,b)=>(currentPrice(selectedEdition,a)??Infinity)<=(currentPrice(selectedEdition,b)??Infinity)?a:b);
    document.title=`${game.title} — издания и цены | БРАЗКА`;detailShell(game);if(scroll)window.scrollTo(0,0);
  }
  function navigateGame(id,edition){if(!$('storeView').hidden)catalogScroll=window.scrollY;const g=games.find(g=>g.id===id);if(!g)return;history.pushState({game:id},'',gameUrl(g,g.editions.find(e=>e.editionId===edition)));selectRoute();$('detailView').querySelector('h1')?.focus({preventScroll:true});}
  document.addEventListener('click',event=>{
    if(event.target.closest('#cartButton')){openCart(event.target.closest('#cartButton'));return;}
    if(event.target.closest('[data-cart-close]')||event.target.id==='cartModal'){closeCart();return;}
    const remove=event.target.closest('[data-cart-remove]');if(remove){cart=cart.filter(item=>cartId(item)!==remove.dataset.cartRemove);saveCart();toast('Убрано из корзины');return;}
    if(event.target.closest('#cartClear')){cart=[];saveCart();toast('Корзина очищена');return;}
    if(event.target.closest('#addGameToCart, #mobileAddGameToCart')){if(selectedEdition.availability?.[selectedRegion]!=='unavailable')addToCart({type:'game',gameId:selectedGame.id,editionId:selectedEdition.editionId,region:selectedRegion});else toast('Сначала выбери доступный регион');return;}
    if(event.target.closest('#addPointsToCart')){addToCart({type:'points',gameId:selectedGame.id,packId:selectedPoints.id,region:selectedPointsRegion});return;}
    if(event.target.closest('#addPlanToCart')){addToCart({type:'plus',planId:plan,months});return;}
    if(event.target.closest('#cartCopyText')){copyValue(cartText(),'Состав корзины скопирован');return;}
    if(event.target.closest('#cartShare')){const url=shareUrl();if(navigator.share)navigator.share({title:'Корзина BRAZKA',text:'Подобрал для тебя игры и подписки в BRAZKA',url}).catch(error=>{if(error?.name!=='AbortError')copyValue(url,'Ссылка на корзину скопирована');});else copyValue(url,'Ссылка на корзину скопирована');if(typeof ym==='function')ym(112697107,'reachGoal','cart_share',{items:cart.length});return;}
    if(event.target.closest('#cartCheckout')){const order=cartOrder();closeCart();window.dispatchEvent(new CustomEvent('brazka:order',{detail:{order,trigger:event.target.closest('#cartCheckout')}}));if(typeof ym==='function')ym(112697107,'reachGoal','cart_checkout',{items:cart.length,total:cartTotal()});return;}
    const gameLink=event.target.closest('[data-game]');
    if(gameLink?.dataset.game==='gta-vi'&&!gtaMedia)return;
    if(gameLink&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey&&event.button===0){event.preventDefault();navigateGame(gameLink.dataset.game,gameLink.dataset.edition);return;}
    const back=event.target.closest('[data-back]');if(back){event.preventDefault();location.href='/catalog/';return;}
    const choice=event.target.closest('[data-select-edition]');if(choice){selectedEdition=selectedGame.editions.find(e=>e.editionId===choice.dataset.selectEdition);history.replaceState({game:selectedGame.id},'',gameUrl(selectedGame,selectedEdition));renderEdition();$('editionList').querySelector(`[data-select-edition="${selectedEdition.editionId}"]`)?.focus({preventScroll:true});return;}
    const pointChoice=event.target.closest('[data-select-points]');if(pointChoice){selectedPoints=selectedGame.fcPoints.packs.find(p=>p.id===pointChoice.dataset.selectPoints);renderPoints();$('pointsContent').querySelector(`[data-select-points="${selectedPoints.id}"]`)?.focus({preventScroll:true});return;}
    const region=event.target.closest('[data-region]');if(region){selectedRegion=region.dataset.region;renderPurchase();$('purchasePanel').querySelector(`[data-region="${selectedRegion}"]`)?.focus({preventScroll:true});return;}
    const pointsRegion=event.target.closest('[data-points-region]');if(pointsRegion){selectedPointsRegion=pointsRegion.dataset.pointsRegion;renderPoints();$('pointsContent').querySelector(`[data-points-region="${selectedPointsRegion}"]`)?.focus({preventScroll:true});return;}
    if(event.target.closest('#copyOrder')){if(!navigator.clipboard){toast('Копирование недоступно. Напиши название игры и издание в чате.');return;}navigator.clipboard.writeText(orderText()).then(()=>toast('Заказ скопирован')).catch(()=>toast('Не удалось скопировать — выбери название игры и издание в чате.'));return;}
    if(event.target.closest('#copyPointsOrder')){if(!navigator.clipboard){toast('Копирование недоступно. Напиши номинал и регион в чате.');return;}navigator.clipboard.writeText(pointsOrderText()).then(()=>toast('Заказ скопирован')).catch(()=>toast('Не удалось скопировать — напиши номинал и регион в чате.'));return;}
    if(event.target.closest('#gameOrder')){if(typeof ym==='function')ym(112697107,'reachGoal','game_order_click');navigator.clipboard?.writeText(orderText()).catch(()=>{});return;}
    if(event.target.closest('#pointsOrder')){if(typeof ym==='function')ym(112697107,'reachGoal','fc_points_order_click');navigator.clipboard?.writeText(pointsOrderText()).catch(()=>{});return;}
  });
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!$('cartModal')?.hidden)closeCart();});
  $('gameSearch').addEventListener('input',e=>{query=e.target.value;renderGrid();});
  $('gameSort').addEventListener('change',e=>{sort=e.target.value;renderGrid();});
  document.querySelectorAll('[data-filter]').forEach(b=>b.addEventListener('click',()=>{query='';$('gameSearch').value='';filter=b.dataset.filter;history.pushState({},'','/catalog/');$('catalogHeading').textContent='Каталог игр';$('collectionDescription')?.remove();document.querySelector('link[rel=canonical]').href='https://brazka.shop/catalog/';document.title=rootTitle;renderGrid();}));
  $('resetSearch').addEventListener('click',()=>{query='';filter='all';history.pushState({},'','/catalog/');$('catalogHeading').textContent='Каталог игр';$('collectionDescription')?.remove();$('gameSearch').value='';renderGrid();$('gameSearch').focus();});
  document.querySelectorAll('.catalog-plus-link').forEach(link=>link.addEventListener('click',event=>{event.preventDefault();history.replaceState({},'','#plus');$('plus').scrollIntoView({behavior:'smooth',block:'start'});}));
  $('tickerToggle').addEventListener('click',()=>{const paused=$('tickerTrack').classList.toggle('paused');$('tickerToggle').textContent=paused?'▶':'Ⅱ';$('tickerToggle').setAttribute('aria-pressed',String(paused));$('tickerToggle').setAttribute('aria-label',paused?'Запустить ленту':'Приостановить ленту');});
  function renderPlan(){
    const selected = planData[plan];
    const now = Date.now();
    const sale = plusPromotionPrice(plan, months, now) !== null;
    const oldPrice = $('planOldPrice'), saleBadge = $('planSale'), saleNote = $('planSaleNote');
    const activeDuration = document.querySelector(`[data-months="${months}"] .duration-label`);
    $('planSelection').textContent = `${selected.name} · ${activeDuration.textContent}`;
    $('planPrice').textContent = money(planPrice(plan, months, now));
    if(oldPrice){oldPrice.textContent = sale ? money(selected.prices[months]) : '';oldPrice.hidden = !sale;}
    if(saleBadge){saleBadge.textContent = sale ? 'Акция' : '';saleBadge.hidden = !sale;}
    if(saleNote){saleNote.textContent = sale ? plusAnnualPromotion.note : '';saleNote.hidden = !sale;}
    $('planDescription').textContent = selected.note;
    document.querySelectorAll('[data-plan]').forEach(button => {
      const active = button.dataset.plan === plan;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    document.querySelectorAll('[data-months]').forEach(button => {
      const term = Number(button.dataset.months);
      button.querySelector('.duration-price').textContent = money(planPrice(plan, term, now));
      button.classList.toggle('active', term === months);
      button.setAttribute('aria-pressed', String(term === months));
    });
  }
  document.querySelectorAll('[data-plan]').forEach(b=>b.addEventListener('click',()=>{plan=b.dataset.plan;renderPlan();}));document.querySelectorAll('[data-months]').forEach(b=>b.addEventListener('click',()=>{months=Number(b.dataset.months);renderPlan();}));
  $('planOrder').addEventListener('click',()=>{if(typeof ym==='function')ym(112697107,'reachGoal','psplus_order_click');navigator.clipboard?.writeText(`Привет! Нужна PS Plus ${planData[plan].name}, ${months} мес., регион Турция. На сайте ${money(planPrice(plan,months))}.`).catch(()=>{});});
  window.addEventListener('popstate',()=>selectRoute());
  function scheduleExpiryRefresh(){
    clearTimeout(scheduleExpiryRefresh.timer);
    const next=games.flatMap(g=>g.editions.flatMap(e=>REGIONS.map(r=>Date.parse(e.discounts?.[r]?.endsAt)))).filter(t=>t>Date.now()).sort((a,b)=>a-b)[0];
    if(next)scheduleExpiryRefresh.timer=setTimeout(()=>{renderGrid();renderFeature();if(selectedGame)renderEdition();scheduleExpiryRefresh();},Math.min(next-Date.now()+1000,2147483647));
  }
  async function load(){try{const r=await fetch('/games.json',{cache:'no-store'});if(!r.ok)throw new Error('catalog');catalogData=await r.json();games=normalizeCatalog(catalogData);if(!games.length)throw new Error('empty');renderGrid();renderFeature();renderPlan();scheduleExpiryRefresh();selectRoute({scroll:false});renderCart();hydrateSharedCart();if(new URLSearchParams(location.search).get("openCart")==="1")openCart($("cartButton"));}catch{ $('gameGrid').innerHTML=`<div class="loading">Каталог сейчас не загрузился. <button class="button secondary" id="retryCatalog">Попробовать ещё раз</button> <a class="button primary" href="${CONTACT_URL}" target="_blank" rel="noopener">Узнать цену в Telegram ↗</a></div>`;$('retryCatalog').addEventListener('click',load);}}
  const homePlusFrom = $('homePlusFrom');
  if(homePlusFrom){
    const prices = Object.entries(planData).flatMap(([planId,tier]) =>
      Object.keys(tier.prices).map(term => planPrice(planId, Number(term))));
    homePlusFrom.textContent = 'от ' + money(Math.min(...prices));
  }
  initCart();
  load();
}

// BRAZKA order form -> Cloudflare Worker -> Telegram
(() => {
  'use strict';

  if (typeof document === 'undefined' || window.__brazkaOrderFormLoaded) return;
  window.__brazkaOrderFormLoaded = true;

  const ENDPOINT = 'https://brazka-orders.rrddturk.workers.dev/order';
  const DIRECT_TELEGRAM = 'https://t.me/razim954';
  const STORAGE_KEY = 'brazka-attribution';
  const PLUS_PRICES = {
    essential: { name: 'Essential', prices: { 1: 1090, 3: 2990, 12: 7900 } },
    extra: { name: 'Extra', prices: { 1: 1590, 3: 4290, 12: 11990 } },
    deluxe: { name: 'Deluxe', prices: { 1: 1790, 3: 4790, 12: 13990 } }
  };
  let currentOrder = null;
  let opener = null;

  const cleanText = value => String(value || '').replace(/\s+/g, ' ').trim();
  const text = (root, selector, fallback = '') => cleanText(root?.querySelector(selector)?.textContent) || fallback;
  const selectedText = (root, selector, childSelector, fallback = '') => {
    const selected = root?.querySelector(selector);
    return text(selected, childSelector, fallback);
  };
  const numericPrice = value => Number(String(value || '').replace(/\D/g, '')) || 0;
  const formatPrice = value => new Intl.NumberFormat('ru-RU').format(value) + ' ₽';

  function rememberAttribution() {
    const params = new URLSearchParams(location.search);
    let saved = {};
    try { saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || '{}'); } catch {}
    const yclid = params.get('yclid');
    const next = {
      utmSource: saved.utmSource || params.get('utm_source') || (yclid ? 'yandex-direct' : ''),
      utmCampaign: saved.utmCampaign || params.get('utm_campaign') || '',
      utmContent: saved.utmContent || params.get('utm_content') || (yclid ? `yclid:${yclid}` : '')
    };
    try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch {}
    return next;
  }

  function attribution() {
    try { return JSON.parse(sessionStorage.getItem(STORAGE_KEY) || '{}'); } catch { return {}; }
  }

  function orderFromTrigger(trigger) {
    if (trigger.id === 'gameOrder' || trigger.id === 'mobileGameOrder') {
      const panel = document.getElementById('purchasePanel');
      return {
        kind: 'game',
        product: text(panel, '.purchase-kicker', text(document, '#detailView h1', 'Игра PlayStation')),
        edition: text(panel, 'h3', 'Полная версия'),
        region: selectedText(panel, '.region-option.selected', '.region-label', 'Уточнить'),
        price: selectedText(panel, '.region-option.selected', 'strong', 'Уточнить'),
        image: document.getElementById('detailCover')?.currentSrc || document.getElementById('detailCover')?.src || ''
      };
    }

    if (trigger.id === 'pointsOrder') {
      const panel = trigger.closest('.points-panel');
      return {
        kind: 'points',
        product: 'EA SPORTS FC 27',
        edition: `${text(panel, 'h3', 'FC Points')} · FC Points`,
        region: selectedText(panel, '.region-option.selected', '.region-label', 'Уточнить'),
        price: selectedText(panel, '.region-option.selected', 'strong', 'Уточнить'),
        image: document.getElementById('detailCover')?.currentSrc || document.getElementById('detailCover')?.src || ''
      };
    }

    if (trigger.id === 'planOrder') {
      const activePlan = document.querySelector('[data-plan].active');
      const activeMonths = document.querySelector('[data-months].active');
      const planName = cleanText(activePlan?.querySelector('.plan-choice-copy strong')?.textContent) || 'PS Plus';
      return {
        kind: 'plus',
        product: 'PlayStation Plus',
        edition: `${planName} · ${cleanText(activeMonths?.querySelector('.duration-label')?.textContent) || 'срок уточнить'}`,
        region: 'Турция',
        price: text(document, '#planPrice', 'Уточнить')
      };
    }

    const subscription = trigger.closest('.subscription-order');
    if (trigger.closest('#ea-play')) {
      return {
        kind: 'ea-play',
        product: 'EA Play',
        edition: text(subscription, 'h3', 'Срок уточнить'),
        region: 'Турция',
        price: 'Уточнить'
      };
    }

    return {
      kind: 'request',
      product: text(document, '#detailView h1', 'Подбор игры PlayStation'),
      edition: 'Консультация',
      region: 'Уточнить',
      price: 'Уточнить'
    };
  }

  function injectUi() {
    const style = document.createElement('style');
    style.textContent = `
      .order-modal[hidden]{display:none}.order-modal{position:fixed;inset:0;z-index:10000;display:grid;place-items:center;padding:18px;background:rgba(5,7,12,.76);backdrop-filter:blur(8px)}
      .order-dialog{position:relative;width:min(100%,540px);max-height:min(92vh,760px);overflow:auto;padding:26px;border:1px solid rgba(255,255,255,.12);border-radius:24px;background:#11151f;color:#fff;box-shadow:0 28px 90px rgba(0,0,0,.55)}
      .order-close{position:absolute;top:14px;right:14px;width:38px;height:38px;border:1px solid rgba(255,255,255,.14);border-radius:50%;background:#1b2130;color:#fff;font-size:24px;line-height:1;cursor:pointer}
      .order-eyebrow{margin:0 44px 6px 0;color:#8ba4ff;font-size:12px;font-weight:800;letter-spacing:.11em;text-transform:uppercase}.order-dialog h2{margin:0 44px 18px 0;font-size:clamp(24px,5vw,34px)}
      .order-summary{display:grid;gap:8px;margin:0 0 20px;padding:15px 17px;border:1px solid rgba(255,255,255,.1);border-radius:16px;background:#171c28}.order-summary.has-cover{grid-template-columns:92px minmax(0,1fr);align-items:center}.order-summary-cover{display:block;width:92px;aspect-ratio:1;object-fit:cover;border-radius:13px;background:#0c1018;box-shadow:0 8px 24px rgba(0,0,0,.3)}.order-summary-copy{display:grid;gap:8px;min-width:0}.order-summary strong{font-size:17px}.order-summary span{color:#b9c1d1;font-size:14px}.order-summary b{color:#fff}
      .order-addon{margin:-6px 0 20px;padding:15px 17px;border:1px solid rgba(139,164,255,.22);border-radius:16px;background:#121a2a}.order-addon-toggle{display:flex;align-items:center;gap:10px;color:#fff;font-size:14px;font-weight:800;cursor:pointer}.order-addon-toggle input{width:18px;height:18px;margin:0;accent-color:#6687ff}.order-addon-copy{display:block;color:#929caf;font-size:12px;font-weight:500;margin-top:3px}.order-addon-options{display:grid;grid-template-columns:1fr 1fr;gap:9px;margin-top:14px}.order-addon-options select{min-width:0;width:100%;padding:10px;border:1px solid rgba(255,255,255,.14);border-radius:10px;background:#0c1018;color:#fff;font:inherit}.order-addon-total{display:flex;justify-content:space-between;gap:12px;margin:12px 0 0;color:#b9c1d1;font-size:13px}.order-addon-total strong{color:#fff;font-size:14px}
      .order-fields{display:grid;gap:14px}.order-label{display:grid;gap:7px;color:#e9edf5;font-size:14px;font-weight:700}.order-label input{width:100%;box-sizing:border-box;padding:13px 14px;border:1px solid rgba(255,255,255,.15);border-radius:12px;background:#0c1018;color:#fff;font:inherit;outline:none}.order-label input:focus{border-color:#6687ff;box-shadow:0 0 0 3px rgba(102,135,255,.18)}
      .order-hint{margin:-5px 0 0;color:#929caf;font-size:12px}.order-consent{display:flex;align-items:flex-start;gap:9px;color:#aeb7c7;font-size:12px;line-height:1.4}.order-consent input{margin-top:2px;accent-color:#5878ff}.order-honeypot{position:absolute!important;left:-9999px!important;width:1px!important;height:1px!important;opacity:0!important}
      .order-submit{width:100%;min-height:50px;border:0;border-radius:13px;background:linear-gradient(135deg,#5272ff,#7657ff);color:#fff;font:inherit;font-weight:800;cursor:pointer}.order-submit:disabled{opacity:.6;cursor:wait}.order-direct{display:block;margin-top:12px;color:#aebfff;text-align:center;text-decoration:none;font-size:13px}.order-status{min-height:20px;margin:2px 0 0;color:#ff9c9c;font-size:13px}.order-status.success{color:#79e2a0}
      .order-success{text-align:center;padding:18px 0 4px}.order-success-mark{display:grid;place-items:center;width:62px;height:62px;margin:0 auto 14px;border-radius:50%;background:#173c2b;color:#72e5a0;font-size:32px}.order-success h3{margin:0 0 8px;font-size:25px}.order-success p{margin:0 0 18px;color:#b9c1d1}.order-success .order-submit{display:block;line-height:50px;text-decoration:none}
      @media(max-width:560px){.order-modal{align-items:end;padding:0}.order-dialog{width:100%;max-height:94vh;box-sizing:border-box;border-radius:24px 24px 0 0;padding:24px 18px calc(22px + env(safe-area-inset-bottom))}.order-summary.has-cover{grid-template-columns:78px minmax(0,1fr)}.order-summary-cover{width:78px;border-radius:11px}.order-addon-options{grid-template-columns:1fr}}
    `;
    document.head.appendChild(style);

    const modal = document.createElement('div');
    modal.id = 'orderModal';
    modal.className = 'order-modal';
    modal.hidden = true;
    modal.innerHTML = `
      <section class="order-dialog" role="dialog" aria-modal="true" aria-labelledby="orderTitle">
        <button class="order-close" type="button" aria-label="Закрыть форму">×</button>
        <div id="orderFormView">
          <h2 id="orderTitle">Оформить заказ</h2>
          <div class="order-summary" id="orderSummary"></div>
          <section class="order-addon" id="orderPlusAddon" hidden aria-label="Добавить PlayStation Plus">
            <label class="order-addon-toggle"><input id="orderPlusEnabled" type="checkbox"><span>Добавить PS Plus к заказу<span class="order-addon-copy">Оформим игру и подписку одной заявкой.</span></span></label>
            <div class="order-addon-options" id="orderPlusOptions" hidden>
              <label class="sr-only" for="orderPlusPlan">Тариф PS Plus</label>
              <select id="orderPlusPlan"><option value="essential">Essential</option><option value="extra">Extra</option><option value="deluxe">Deluxe</option></select>
              <label class="sr-only" for="orderPlusMonths">Срок PS Plus</label>
              <select id="orderPlusMonths"><option value="1">1 месяц</option><option value="3" selected>3 месяца</option><option value="12">12 месяцев</option></select>
            </div>
            <p class="order-addon-total" id="orderPlusTotal" hidden><span id="orderPlusPrice"></span><strong id="orderBundleTotal"></strong></p>
          </section>
          <form class="order-fields" id="orderLeadForm" novalidate>
            <label class="order-label">Telegram
              <input id="orderTelegram" name="telegram" type="text" inputmode="text" autocomplete="username" placeholder="@username">
            </label>
            <label class="order-label">Телефон
              <input id="orderPhone" name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="+7 999 000-00-00">
            </label>
            <p class="order-hint">Оставь Telegram или телефон — свяжемся для подтверждения цены и наличия.</p>
            <label class="order-consent"><input id="orderConsent" type="checkbox" required><span>Согласен на обработку указанного контакта только для связи по заказу.</span></label>
            <label class="order-honeypot" aria-hidden="true">Сайт<input name="website" type="text" tabindex="-1" autocomplete="off"></label>
            <p class="order-status" id="orderStatus" role="status" aria-live="polite"></p>
            <button class="order-submit" type="submit">Отправить заявку</button>
          </form>
          <a class="order-direct" href="${DIRECT_TELEGRAM}" target="_blank" rel="noopener">Или написать напрямую в Telegram ↗</a>
        </div>
        <div class="order-success" id="orderSuccess" hidden></div>
      </section>`;
    document.body.appendChild(modal);
  }

  function goal(name, params = {}) {
    if (typeof window.ym === 'function') window.ym(112697107, 'reachGoal', name, params);
  }

  function plusSelection() {
    const enabled = document.getElementById('orderPlusEnabled')?.checked;
    const planId = document.getElementById('orderPlusPlan')?.value || 'essential';
    const months = Number(document.getElementById('orderPlusMonths')?.value || 3);
    const plan = PLUS_PRICES[planId] || PLUS_PRICES.essential;
    return { enabled, planId, plan: plan.name, months, price: plusPromotionPrice(planId, months) ?? plan.prices[months] };
  }

  function renderPlusAddon() {
    const selection = plusSelection();
    const options = document.getElementById('orderPlusOptions');
    const total = document.getElementById('orderPlusTotal');
    if (!options || !total) return;
    options.hidden = !selection.enabled;
    total.hidden = !selection.enabled;
    if (!selection.enabled) return;
    document.getElementById('orderPlusPrice').textContent = `PS Plus ${selection.plan} · ${selection.months} мес. — ${formatPrice(selection.price)}`;
    const gamePrice = numericPrice(currentOrder?.price);
    document.getElementById('orderBundleTotal').textContent = gamePrice ? `Итого ${formatPrice(gamePrice + selection.price)}` : 'Итог подтвердим';
  }

  function openModal(order, trigger) {
    currentOrder = order;
    opener = trigger;
    const modal = document.getElementById('orderModal');
    document.getElementById('orderFormView').hidden = false;
    document.getElementById('orderSuccess').hidden = true;
    document.getElementById('orderLeadForm').reset();
    const plusAddon = document.getElementById('orderPlusAddon');
    plusAddon.hidden = order.kind !== 'game';
    document.getElementById('orderPlusEnabled').checked = false;
    document.getElementById('orderPlusPlan').value = 'essential';
    document.getElementById('orderPlusMonths').value = '3';
    renderPlusAddon();
    document.getElementById('orderStatus').textContent = '';
    document.getElementById('orderStatus').className = 'order-status';
    const summary = document.getElementById('orderSummary');
    summary.className = `order-summary${order.image ? ' has-cover' : ''}`;
    summary.innerHTML = `
      ${order.image ? `<img class="order-summary-cover" src="${escapeHtml(order.image)}" alt="${escapeHtml(order.product)}" width="92" height="92" decoding="async">` : ''}
      <div class="order-summary-copy">
        <strong>${escapeHtml(order.product)}</strong>
        <span>${escapeHtml(order.edition)}</span>
        <span>${escapeHtml(order.region)} · <b>${escapeHtml(order.price)}</b></span>
      </div>`;
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
    requestAnimationFrame(() => document.getElementById('orderTelegram').focus());
    goal('order_form_open', { product: order.product, kind: order.kind });
    if (order.kind === 'game') goal('game_order_click');
    if (order.kind === 'points') goal('fc_points_order_click');
    if (order.kind === 'plus') goal('psplus_order_click');
  }

  function closeModal() {
    const modal = document.getElementById('orderModal');
    if (modal.hidden) return;
    modal.hidden = true;
    document.body.style.overflow = '';
    opener?.focus?.({ preventScroll: true });
    opener = null;
  }

  function normalizeTelegram(value) {
    return cleanText(value).replace(/^https?:\/\/(?:www\.)?t\.me\//i, '').replace(/^@/, '').replace(/\/$/, '');
  }

  async function submitOrder(event) {
    event.preventDefault();
    if (!currentOrder) return;
    const form = event.currentTarget;
    const telegram = normalizeTelegram(form.telegram.value);
    const phone = cleanText(form.phone.value);
    const status = document.getElementById('orderStatus');
    const button = form.querySelector('[type="submit"]');

    status.className = 'order-status';
    if (!telegram && !phone) {
      status.textContent = 'Укажи Telegram или телефон для связи.';
      form.telegram.focus();
      return;
    }
    if (telegram && !/^[a-zA-Z0-9_]{5,32}$/.test(telegram)) {
      status.textContent = 'Проверь username Telegram: от 5 символов, латиница, цифры или _.';
      form.telegram.focus();
      return;
    }
    if (phone && (phone.replace(/\D/g, '').length < 7 || phone.replace(/\D/g, '').length > 15)) {
      status.textContent = 'Проверь номер телефона.';
      form.phone.focus();
      return;
    }
    if (!document.getElementById('orderConsent').checked) {
      status.textContent = 'Нужно согласие, чтобы мы могли связаться по заявке.';
      document.getElementById('orderConsent').focus();
      return;
    }

    const plus = plusSelection();
    const gamePrice = numericPrice(currentOrder.price);
    const orderEdition = plus.enabled
      ? `${currentOrder.edition} + PS Plus ${plus.plan} · ${plus.months} мес.`
      : currentOrder.edition;
    const orderPrice = plus.enabled
      ? `${currentOrder.price} + ${formatPrice(plus.price)}${gamePrice ? ` = ${formatPrice(gamePrice + plus.price)}` : ''}`
      : currentOrder.price;

    button.disabled = true;
    button.textContent = 'Отправляем…';
    status.textContent = '';
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);

    try {
      const source = attribution();
      const response = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          telegram: telegram ? `@${telegram}` : '',
          phone,
          website: form.website.value,
          product: currentOrder.product,
          edition: orderEdition,
          region: currentOrder.region,
          price: orderPrice,
          pageUrl: location.href,
          utmSource: source.utmSource || '',
          utmCampaign: source.utmCampaign || '',
          utmContent: source.utmContent || ''
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.ok) throw new Error(data.error || 'Request failed');

      goal('lead_submit_success', { product: currentOrder.product, kind: currentOrder.kind, orderId: data.orderId, psPlus: plus.enabled ? `${plus.plan}-${plus.months}` : 'no' });
      document.getElementById('orderFormView').hidden = true;
      const success = document.getElementById('orderSuccess');
      success.hidden = false;
      success.innerHTML = `<div class="order-success-mark">✓</div><h3>Заявка отправлена</h3><p>Номер ${escapeHtml(data.orderId || '')}. Скоро напишем и подтвердим заказ.</p><button class="order-submit" type="button" data-order-close>Готово</button>`;
      success.querySelector('[data-order-close]').focus();
    } catch (error) {
      status.textContent = error?.name === 'AbortError'
        ? 'Сервер отвечает слишком долго. Попробуй ещё раз или напиши напрямую в Telegram.'
        : 'Не удалось отправить заявку. Попробуй ещё раз или напиши напрямую в Telegram.';
      goal('lead_submit_error', { product: currentOrder.product, kind: currentOrder.kind });
    } finally {
      clearTimeout(timeout);
      button.disabled = false;
      button.textContent = 'Отправить заявку';
    }
  }

  function shouldHandle(trigger) {
    if (!trigger) return false;
    return Boolean(
      trigger.matches('#gameOrder, #mobileGameOrder, #pointsOrder, #planOrder') ||
      trigger.closest('#ea-play, #emptyState, .final-cta')
    );
  }

  rememberAttribution();
  injectUi();

  window.addEventListener('brazka:order', event => {
    const order = event.detail?.order;
    if (order) openModal(order, event.detail?.trigger || null);
  });

  document.addEventListener('click', event => {
    const trigger = event.target.closest('a, button');
    if (shouldHandle(trigger) && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
      event.preventDefault();
      event.stopPropagation();
      openModal(orderFromTrigger(trigger), trigger);
      return;
    }
    if (event.target.closest('.order-close, [data-order-close]') || event.target.id === 'orderModal') closeModal();
  }, true);

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') closeModal();
  });
  document.getElementById('orderPlusEnabled').addEventListener('change', () => {
    renderPlusAddon();
    if (document.getElementById('orderPlusEnabled').checked) goal('psplus_offer_selected', { product: currentOrder?.product || '' });
  });
  document.getElementById('orderPlusPlan').addEventListener('change', renderPlusAddon);
  document.getElementById('orderPlusMonths').addEventListener('change', renderPlusAddon);
  document.getElementById('orderLeadForm').addEventListener('submit', submitOrder);
})();

// Measure entry to editorial content without intercepting navigation.
document.addEventListener("click", event => { const link = event.target.closest("a[href^='/news/']"); if(link && typeof window.ym === "function") window.ym(112697107,"reachGoal","news_article_click",{destination:link.getAttribute("href")}); });
