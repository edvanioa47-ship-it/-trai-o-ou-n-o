import { options, categories } from '/shared/questions.js';

const app=document.querySelector('#app');
const toastEl=document.querySelector('#toast');
const total=30;
let draftQueue=Promise.resolve();
let state=null, roomId=null, token=null, controller=null, connected=false, currentKey='',selected=null, pending=false, preview=null, error='', loading=false, filter='all', category='all', offset=0, homeMode='home', toastTimeout, generation=0;
const h=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pct=n=>Math.round(n/total*100);
const heart='<span aria-hidden="true">♡</span>';
const symbols={message:'✉',friends:'♡',heart:'♥',spark:'✧',lock:'♢',ribbon:'୨୧'};
const storageKey=id=>'couple-game:'+id;
function remember(id,key){try{localStorage.setItem(storageKey(id),key);}catch{}}
function recall(id){try{return localStorage.getItem(storageKey(id));}catch{return null;}}
function forget(id){try{localStorage.removeItem(storageKey(id));}catch{}}
function showToast(msg){toastEl.textContent=msg;toastEl.classList.add('visible');clearTimeout(toastTimeout);toastTimeout=setTimeout(()=>toastEl.classList.remove('visible'),3500);}
function progress(value,total=30){return '<div class="progress" role="progressbar" aria-label="Progresso" aria-valuemin="0" aria-valuemax="'+total+'" aria-valuenow="'+value+'"><span style="width:'+Math.min(100,100*value/total)+'%"></span></div>';}
function btn(text,action,cls='',disabled=false){return '<button class="button '+cls+'" type="button" data-action="'+action+'" '+(disabled?'disabled':'')+'>'+text+'</button>';}
const bow='<svg viewBox="0 0 130 92" class="bow" aria-hidden="true"><g fill="#F58BB1" stroke="#8B2448" stroke-width="3" stroke-linejoin="round"><path d="M62 34C13-15-13 13 24 39c15 10 27 8 38 6M68 34C117-15 143 13 106 39c-15 10-27 8-38 6"/><path d="M61 44C49 63 34 78 20 84l20-3 3 10c15-12 24-31 26-47M69 44C81 63 96 78 110 84l-20-3-3 10c-15-12-24-31-26-47"/><rect x="57" y="30" width="16" height="18" rx="5" fill="#FFD2E2"/></g></svg>';
function doodle(icon='heart',size=''){return '<div class="doodle '+size+'" aria-hidden="true"><span class="sparkle left">✧</span><span>'+ (symbols[icon]||'♡')+'</span><span class="sparkle right">✦</span></div>';}
function shell(content,extra=''){return '<section class="game-shell '+extra+'">'+content+'</section>';}
function showError(){return error?'<div class="error" role="alert">'+h(error)+'</div>':'';}
function inviteLink(){return new URL('/room/'+roomId,location.origin).href;}
function inviteMessage(){return 'Amor, encontrei um jogo para nós ♡\n\nQuero descobrir se pensamos da mesma maneira quando o assunto é fidelidade, respeito e confiança.\n\nVamos responder às mesmas perguntas ao mesmo tempo, sem ver as respostas um do outro, e descobrir tudo no final.\n\nEntra aqui para jogarmos juntos:\n'+inviteLink()+'\n\nÉ Traição ou Não? ♡';}
function avatar(p,other=false){return '<div class="avatar '+(other?'avatar-other':'')+'" aria-hidden="true">'+(p?h(p.name.trim().slice(0,1).toUpperCase()):'♡')+'</div>';}
function playerCard(p,other=false,lobby=false) {
  if(!p)return '<div class="player-card waiting-person">'+avatar(null,true)+'<div><strong>À espera…</strong><small>O teu amor</small></div><span class="dot offline"></span></div>';
  const own=p.id===state.playerId;
  let label=lobby?(p.ready?'Preparado(a)':'Ainda a preparar'):(p.completed?'Terminou!':state.mode==='synchronized'&&p.progress>state.current?'Resposta guardada':'A pensar…');
  return '<div class="player-card">'+avatar(p,other)+'<div class="player-info"><strong>'+h(p.name)+(own?' <span class="muted">(Tu)</span>':'')+'</strong><small>'+(p.connected?label:'Ligação interrompida')+'</small>'+(!lobby?progress(p.progress):'')+'</div><span class="player-end"><span class="dot '+(p.connected?'':'offline')+'"></span>'+(!lobby?'<small>'+p.progress+'/30</small>':p.ready?'✓':'')+'</span></div>';
}
function connectionBanner(){
  if(!connected)return '<div class="notice" role="status">♡ Ligação interrompida. A tentar reconectar…</div>';
  if(state?.pausedAt!==null&&state?.pausedAt!==undefined)return '<div class="notice" role="status">O teu amor saiu temporariamente. A partida foi pausada e as respostas estão guardadas.</div>';
  return '';
}
function home(){
  const steps=[['♡','Cria uma sala','Escolhe o teu nome e as regras da partida.'],['↗','Convida o teu amor','Partilha o link privado com quem amas.'],['✎','Respondam em segredo','As mesmas perguntas, sem revelar escolhas.'],['✦','Descubram tudo','Comparem respostas e conversem sobre os vossos limites.']];
  return '<section class="hero"><div class="hero-content"><div class="hero-kicker"><span>✧</span> UM JOGO PARA DOIS CORAÇÕES</div><h1>É Traição<br/><em>ou Não?</em><span class="hero-mark">♡</span></h1><h2>Será que vocês pensam igual quando o assunto é fidelidade?</h2><p>Uma conversa escondida, um elogio, um beijo ou uma amizade… Onde está o limite? Joguem juntos, respondam em segredo e descubram tudo no final.</p><div class="hero-actions"><a href="#criar" class="button">Começar a jogar ♡</a><a href="#como-funciona" class="button secondary">Como funciona?</a></div><div class="hero-meta"><span>♡ 2 jogadores</span><span>✧ 30 perguntas</span><span>♢ Respostas secretas</span></div></div><div class="hero-art"><img src="/hero.svg" alt="Ilustração de dois cartões de coração, laço cor-de-rosa, mensagens e brilhos"/><div class="art-note">O amor também é feito de limites.</div></div></section><section id="como-funciona" class="how"><div class="section-heading"><span class="eyebrow">A VOSSA HISTÓRIA, À VOSSA MANEIRA</span><h2>Quatro passos, dois corações.</h2><p>Sem julgamentos, só descobertas e boas conversas.</p></div><div class="steps">'+steps.map(([icon,title,copy],i)=>'<article class="step"><span class="step-icon">'+icon+'</span><span class="step-number">0'+(i+1)+'</span><h3>'+title+'</h3><p>'+copy+'</p></article>').join('')+'</div></section><section class="bottom-cta">'+bow+'<h2>Será que estão em sintonia?</h2><p>Descubram o que cada um pensa e conheçam melhor os vossos limites. Não há respostas certas ou erradas.</p><a class="button" href="#criar">Jogar agora ♡</a></section>';
}
function createForm(){
  return shell('<a class="back" href="/">← Voltar ao início</a><div class="form-card card">'+bow+'<span class="eyebrow">O PRIMEIRO PASSO</span><h1>Vamos descobrir o que pensam?</h1><p>Cria uma sala só para vocês os dois.</p>'+showError()+'<form id="create-form"><label>O teu nome ou apelido<input name="name" maxlength="40" placeholder="Ex.: Amor" required autocomplete="nickname"/></label><label>Nome do casal <span class="muted">(opcional)</span><input name="couple" maxlength="40" placeholder="Ex.: Nós dois"/></label><fieldset><legend>Ritmo do jogo</legend><div class="radio-cards"><label><input type="radio" name="mode" value="synchronized" checked/><span>♡ Sincronizado<small>Avançam juntos</small></span></label><label><input type="radio" name="mode" value="free"/><span>✧ Livre<small>Cada um ao seu ritmo</small></span></label></div></fieldset><label>Tempo por pergunta<select name="timer"><option value="">Sem cronómetro (recomendado)</option><option value="15">15 segundos</option><option value="30">30 segundos</option><option value="60">60 segundos</option></select></label><label class="check"><input type="checkbox" name="shuffle"/> Baralhar perguntas (mesma ordem para ambos)</label><button class="button full" '+(loading?'disabled':'')+'>'+ (loading?'A criar a sala…':'Criar nossa sala ♡')+'</button></form><p class="fine">Sem conta. Sem palavras-passe. As respostas só são reveladas aos participantes no final.</p></div>');
}
function joinView(){
  if(error&&!preview)return shell('<div class="card form-card">'+doodle('lock')+'<h1>Não foi possível entrar</h1>'+showError()+'<a class="button full" href="/#criar">Criar uma nova sala ♡</a></div>');
  if(!preview)return shell('<div class="card center">'+doodle()+'<h1>A abrir o convite…</h1></div>');
  if(preview.full)return shell('<div class="card form-card">'+doodle('lock')+'<h1>Esta sala já está cheia</h1><p>Esta sala tem dois participantes. Se já entraste, abre no dispositivo onde começaste a partida.</p><a class="button full" href="/#criar">Criar uma nova sala ♡</a></div>');
  return shell('<div class="card form-card">'+bow+'<span class="eyebrow">UM CONVITE ESPECIAL</span><h1>'+h(preview.host)+' convidou-te! ♡</h1><p>Entra na sala e descubram juntos onde estão os vossos limites.</p><div class="small-info">30 perguntas · '+(preview.mode==='free'?'Modo livre':'Modo sincronizado')+' · '+(preview.timer?preview.timer+'s por pergunta':'Sem cronómetro')+'</div>'+showError()+'<form id="join-form"><label>O teu nome ou apelido<input name="name" maxlength="40" placeholder="Como te podemos chamar?" autocomplete="nickname" required/></label><button class="button full" '+(loading?'disabled':'')+'>Entrar na sala ♡</button></form><a class="back" href="/">Voltar ao início</a></div>');
}
function lobby(){
  const p=state.players.find(x=>x.id===state.playerId),other=state.players.find(x=>x.id!==state.playerId);
  return shell('<div class="room-heading"><span class="eyebrow">'+(other?'VOCÊS ESTÃO JUNTOS':'SALA PRIVADA')+'</span><h1>'+(other?'Dois corações, uma partida.':'À espera do teu amor…')+'</h1><p>'+(other?'Preparem-se para descobrir se os vossos pensamentos estão em sintonia.':'Agora falta só quem amas para começar.')+'</p></div>'+connectionBanner()+showError()+'<div class="lobby-grid"><div class="card lobby-card"><div class="lobby-pair">'+playerCard(p,false,true)+'<span class="lobby-heart">♡</span>'+playerCard(other,true,true)+'</div><h3>'+(other?'Antes de começarem…':'O teu convite está pronto!')+'</h3><p class="muted">30 perguntas · '+(state.mode==='free'?'Modo livre':'Modo sincronizado')+' · '+(state.timer?state.timer+' segundos':'Sem cronómetro')+'</p>'+(other?'<ul class="rules"><li>Respondam com sinceridade.</li><li>Não mostrem as vossas escolhas.</li><li>Respeitem opiniões diferentes.</li><li>Divirtam-se juntos!</li></ul>'+btn(p.ready?'✓ Estou preparado(a)':'Estou preparado(a) ♡','ready','full',p.ready||!connected||!other.connected||pending)+(p.ready?'<p class="waiting-text" role="status">À espera que o teu amor fique preparado…</p>':''):'<div class="waiting-text"><span class="pulse"></span> À espera da ligação do outro jogador</div>')+'</div>'+(other?'<div class="card connection-card">'+doodle('heart','large')+'<h2>Em breve começa!</h2><p>O jogo começa automaticamente quando ambos estiverem preparados.</p></div>':'<div class="card invitation">'+bow+'<h2>Agora falta o teu amor ♡</h2><p>Partilha este convite para jogarem juntos.</p><div class="invite-url" tabindex="0">'+h(inviteLink())+'</div>'+btn('Copiar link','copy','full')+'<div class="share-row">'+btn('WhatsApp','whatsapp','secondary')+btn('Partilhar convite','share','secondary')+'</div><p class="fine">Só duas pessoas podem entrar nesta sala. Partilha o link apenas com quem queres jogar.</p></div>')+'</div>');
}
function gameHeader(){
  const p=state.players.find(x=>x.id===state.playerId),other=state.players.find(x=>x.id!==state.playerId);
  const number=Math.min(30,state.mode==='free'?p.progress+1:state.current+1);
  return '<div class="game-top"><div><span class="eyebrow">♡ A JOGAR EM CONJUNTO</span><h2>'+h(state.couple||'A vossa partida')+'</h2></div><span class="connection-status"><span class="dot '+(connected?'':'offline')+'"></span>'+ (connected?'Ligado':'A reconectar')+'</span></div><div class="player-grid">'+playerCard(p)+playerCard(other,true)+'</div><div class="progress-label"><strong>Pergunta '+String(number).padStart(2,'0')+' de 30</strong><span>'+pct(p.progress)+'% concluído</span></div>'+progress(p.progress)+connectionBanner()+showError();
}
function countdown(){
  return shell(gameHeader()+'<div class="card center countdown-card">'+doodle('heart','large')+'<h1>Vocês estão juntos! ♡</h1><p>A grande descoberta começa em…</p><div class="count-number" id="count-number" aria-live="polite">3</div><p>Respirem, sorriam e respondam com sinceridade.</p></div>','play-shell');
}
function waiting(){
  const complete=state.self.index===total;
  return shell(gameHeader()+'<div class="card center wait-card">'+doodle('lock','large')+'<h1>'+(complete?'Terminaste! ♡':'Resposta guardada ♡')+'</h1><p>'+(complete?'As tuas respostas estão guardadas em segredo. Agora só falta o teu amor terminar.':'Agora vamos esperar pela resposta do teu amor.')+'</p><div class="waiting-text"><span class="pulse"></span> '+(complete?'A preparar a grande revelação…':'O teu amor ainda está a pensar…')+'</div><p class="fine">Nenhuma resposta será revelada antes do final.</p></div>','play-shell');
}
function quiz(){
  const q=state.question;if(!q)return waiting();
  const blocked=!connected||state.pausedAt!==null||pending;
  return shell(gameHeader()+'<div class="card question-card"><div class="question-top"><div><span class="category">'+h(q.category)+'</span><p class="question-title">'+h(q.title)+'</p></div>'+(state.timer?'<div class="timer" id="timer" aria-label="Tempo restante"><span id="timer-number">—</span><small>seg</small></div>':doodle(q.illustration))+'</div><h1>'+h(q.question)+'</h1><p class="muted">O teu coração já decidiu?</p><div class="answers" role="group" aria-label="Escolhe uma resposta">'+Object.entries(options).map(([key,txt])=>'<button type="button" class="answer '+(selected===key?'selected':'')+'" data-choice="'+key+'" aria-pressed="'+(selected===key)+'" '+(blocked?'disabled':'')+'><span class="letter">'+key+'</span><span>'+h(txt)+'</span><span class="choice-heart" aria-hidden="true">'+(selected===key?'♥':'♡')+'</span></button>').join('')+'</div>'+btn(pending?'A guardar…':'Confirmar resposta ♡','confirm','full',!selected||blocked)+'<p class="privacy-note">♢ A tua resposta é secreta até à grande revelação.</p></div>','play-shell');
}
function revelation(){return shell('<div class="card center revelation"><div class="reveal-hearts"><span>♥</span><span>♥</span></div><div class="confetti" aria-hidden="true">✧ ✦ ♡ ✧ ♡ ✦</div><h1>Chegou a hora da verdade… ♡</h1><p>Dois corações. Duas perspectivas. Uma história.</p><div class="waiting-text"><span class="pulse"></span> A preparar a revelação</div></div>');}
function resultMessage(p){if(p===null)return ['Ainda há muito para descobrir','Não existem perguntas respondidas pelos dois para calcular a sintonia.'];if(p>=90)return ['Sintonia incrível ♡','Vocês pensam de forma muito semelhante quando o assunto é fidelidade.'];if(p>=75)return ['Muito em sintonia','Partilham muitas opiniões. Aproveitem para conversar sobre os poucos pontos diferentes.'];if(p>=50)return ['Entre acordos e descobertas','Concordam em várias situações, mas alguns temas merecem uma conversa especial.'];if(p>=25)return ['Dois corações, perspectivas diferentes','Aproveitem para compreender melhor os limites um do outro.'];return ['Hora de uma boa conversa','As vossas perspectivas são bastante diferentes. Isso não impede uma relação saudável. O diálogo é o próximo passo.'];}
function comparison(r){
  const labels={same:'Em sintonia ♡',different:'Perspectivas diferentes',missing:'Não comparável'};
  return '<article class="card comparison"><div class="comparison-top"><span class="category">'+h(r.category)+'</span><span class="result-badge '+r.status+'">'+labels[r.status]+'</span></div><p class="muted">Pergunta '+String(r.id).padStart(2,'0')+' · '+h(r.title)+'</p><h3>'+h(r.question)+'</h3><div class="comparison-answers">'+state.players.map((p,i)=>'<div class="response"><div class="response-name">'+avatar(p,i===1)+'<strong>'+h(p.name)+'</strong></div><p>'+ (r.choices[i]?'<b>'+r.choices[i]+'.</b> '+h(options[r.choices[i]]):'Não respondeu')+'</p></div>').join('')+'</div><div class="reflection"><p>'+h(r.explanation)+'</p><strong>Para conversar ♡</strong><p>'+h(r.reflection)+'</p></div></article>';
}
function results(){
  const r=state.results;if(!r)return revelation();
  const [title,desc]=resultMessage(r.percent);
  const rows=r.rows.filter(x=>(filter==='all'||x.status===filter)&&(category==='all'||x.category===category));
  const names=state.players.map(p=>p.name).join(' & ');
  return shell(connectionBanner()+'<section class="card result-hero"><div class="result-copy">'+bow+'<span class="eyebrow">A GRANDE REVELAÇÃO</span><h1>E então… estão em sintonia?</h1><p class="names">'+h(names)+'</p><h2>'+title+'</h2><p>'+desc+'</p><p class="fine">A percentagem mede apenas a semelhança das vossas opiniões, não a fidelidade ou a qualidade da relação.</p></div><div class="score-area"><div class="score-ring" style="--score:'+ (r.percent??0)+'%"><div><span>'+ (r.percent===null?'—':r.percent+'%')+'</span><small>de sintonia</small><span class="score-heart">♡</span></div></div><strong>'+r.same+' respostas iguais de '+r.comparable+' comparáveis</strong></div></section><div class="summary-grid">'+[['Iguais',r.same],['Diferentes',r.different],['Não comparáveis',r.missing],['Comparáveis',r.comparable]].map(([l,v])=>'<div class="card stat"><strong>'+v+'</strong><span>'+l+'</span></div>').join('')+'</div><section class="card categories"><h2>O mapa da vossa sintonia</h2><p>Vejam como pensam em cada tema.</p>'+r.byCategory.map(c=>'<div class="category-row"><div><strong>'+h(c.category)+'</strong><span>'+(c.percent===null?'Sem comparação':c.percent+'%')+' · '+c.comparable+'/5</span></div>'+progress(c.same,c.comparable||5)+'</div>').join('')+(r.best.length?'<div class="insights"><div><strong>Onde mais concordam ♡</strong><p>'+h(r.best.join(' · '))+'</p></div><div><strong>Onde podem conversar mais</strong><p>'+h(r.talk.join(' · '))+'</p></div></div>':'')+'</section><section class="comparison-section" id="comparacao"><div class="section-heading"><h2>As vossas respostas</h2><p>Comparem as 30 perguntas e conversem sobre as diferenças.</p></div><div class="filter-bar"><label>Resultados<select id="result-filter"><option value="all">Todas as perguntas</option><option value="same">Em sintonia</option><option value="different">Perspectivas diferentes</option><option value="missing">Não respondidas</option></select></label><label>Categoria<select id="category-filter"><option value="all">Todas as categorias</option>'+categories.map(c=>'<option value="'+h(c)+'">'+h(c)+'</option>').join('')+'</select></label></div><p class="fine">'+rows.length+' perguntas encontradas</p><div class="comparison-list">'+(rows.length?rows.map(comparison).join(''):'<div class="card center">Nenhuma pergunta corresponde a este filtro.</div>')+'</div></section><section class="card share-card">'+bow+'<h2>Guardem esta descoberta</h2><p>Partilha apenas o resumo da sintonia, sem nomes ou respostas pessoais.</p><div class="share-row">'+btn('Guardar imagem','save-image','secondary')+btn('Partilhar resultado','share-result','secondary')+btn('Copiar resultado','copy-result','secondary')+btn('WhatsApp','whatsapp-result','secondary')+'</div></section><section class="bottom-cta"><h2>Mais uma vez? ♡</h2><p>Uma nova partida tem respostas novas e uma sala segura.</p>'+showError()+btn(state.votedReplay?'À espera do teu amor…':'Jogar novamente com a mesma pessoa','replay','',state.votedReplay||pending||!connected)+ '<a class="button secondary" href="/#criar">Criar novo convite</a><p class="fine">Os nomes só passam para a nova sala quando ambos aceitarem.</p></section>','results-shell');
}
function render(){
  const before=document.activeElement;
  const selectionId=before?.id;
  const focusChoice=before?.dataset?.choice;
  const scroll=window.scrollY;
  let html;
  if(roomId){
    if(!token)html=joinView();
    else if(!state)html=shell('<div class="card center">'+doodle()+'<h1>'+ (error?'Ligação à sala':'A ligar os corações…')+'</h1>'+showError()+(error?btn('Tentar novamente','retry','full')+'<a class="back" href="/">Voltar ao início</a>':'<p>A carregar a vossa partida.</p>')+'</div>');
    else if(state.status==='waiting')html=lobby();
    else if(state.status==='countdown')html=countdown();
    else if(state.status==='playing')html=state.self.locked||state.self.index>=total?waiting():quiz();
    else html=results();
  }else html=homeMode==='create'?createForm():home();
  app.innerHTML=html;
  if(state?.results){document.querySelector('#result-filter').value=filter;document.querySelector('#category-filter').value=category;}
  if(focusChoice)document.querySelector('[data-choice=+focusChoice+]')?.focus({preventScroll:true});
  if(selectionId&&document.getElementById(selectionId))document.getElementById(selectionId).focus({preventScroll:true});
  if(state?.results&&scroll)window.scrollTo(0,scroll);
  updateClock();
}
function updateClock(){
  if(!state)return;
  const t=state.pausedAt??Date.now()+offset;
  const count=document.querySelector('#count-number');
  if(count)count.textContent=state.pausedAt!==null?'♡':String(Math.max(1,Math.ceil((state.startAt-t)/1000)));
  const timer=document.querySelector('#timer'),num=document.querySelector('#timer-number');
  if(timer&&num&&state.deadline){const seconds=Math.max(0,Math.ceil((state.deadline-t)/1000));num.textContent=seconds;timer.style.setProperty('--time',Math.min(100,100*seconds/state.timer)+'%');timer.classList.toggle('urgent',seconds<=5);}
}
setInterval(updateClock,150);
async function api(path,method='GET',data,auth=false){
  const headers={};if(method==='POST')headers['Content-Type']='application/json';if(auth)headers.Authorization='Bearer '+token;
  const r=await fetch(path,{method,headers,body:method==='POST'?JSON.stringify(data??{}):undefined,cache:'no-store'});
  const value=await r.json();if(!r.ok)throw new Error(value.error||'Não foi possível completar o pedido.');return value;
}
function handleState(next, fresh=false){
  const old=state;
  if(old&&!fresh&&(next.serverNow<old.serverNow||(next.serverNow===old.serverNow&&next.serial<old.serial)))return;
  offset=next.serverNow-Date.now();
  state=next;
  const key=state.question?.id+'-'+state.current+'-'+state.self.index;
  if(key!==currentKey){currentKey=key;selected=state.self.draft;pending=false;}
  else if(!selected&&state.self.draft)selected=state.self.draft;
  if(next.replay){enterRoom(next.replay.roomId,next.replay.token);return;}
  const visualChanged=!old||JSON.stringify({...old,serverNow:0,serial:0})!==JSON.stringify({...next,serverNow:0,serial:0});
  const newlyResults=next.results&&!old?.results;
  if(newlyResults){filter='all';category='all';window.scrollTo(0,0);}
  if(visualChanged)render();else updateClock();
}
async function openEvents(id,key,signal,gen){
  while(!signal.aborted&&gen===generation){
    try{
      const response=await fetch('/api/rooms/'+id+'/events',{headers:{Authorization:'Bearer '+key,Accept:'text/event-stream'},signal,cache:'no-store'});
      if(!response.ok){
        const v=await response.json();
        if([401,403,404].includes(response.status)){error=v.error;state=null;connected=false;render();return;}
        throw new Error(v.error);
      }
      connected=true;error='';render();let first=true;
      const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='';
      while(!signal.aborted){
        const {done,value}=await reader.read();if(done)break;
        buffer+=decoder.decode(value,{stream:true});
        let sep;
        while((sep=buffer.indexOf('\n\n'))>=0){
          const event=buffer.slice(0,sep);buffer=buffer.slice(sep+2);
          const data=event.split('\n').find(l=>l.startsWith('data: '));
          if(!data)continue;
          const payload=JSON.parse(data.slice(6));
          if(signal.aborted||gen!==generation)return;
          if(payload.error){error=payload.error;state=null;connected=false;render();return;}
          handleState(payload,first);first=false;
        }
      }
    }catch(e){if(signal.aborted)return;}
    if(signal.aborted||gen!==generation)return;
    connected=false;pending=false;render();
    await new Promise(resolve=>setTimeout(resolve,1300));
  }
}
function enterRoom(id,key){
  remember(id,key);history.pushState({},'', '/room/'+id);route();
}
async function route(){
  controller?.abort();controller=null;generation++;state=null;selected=null;currentKey='';pending=false;connected=false;preview=null;error='';loading=false;
  const gen=generation;
  roomId=/^\/room\/([A-Za-z0-9_-]{24})\/?$/.exec(location.pathname)?.[1]||null;
  token=roomId?recall(roomId):null;
  homeMode=location.hash==='#criar'?'create':'home';render();
  if(!roomId){if(location.hash==='#como-funciona')requestAnimationFrame(()=>document.querySelector('#como-funciona')?.scrollIntoView());return;}
  if(token){
    controller=new AbortController();openEvents(roomId,token,controller.signal,gen);
  }else{
    try{const p=await api('/api/rooms/'+roomId+'/preview');if(gen!==generation)return;preview=p;}catch(e){if(gen!==generation)return;error=e.message;}render();
  }
}
window.addEventListener('hashchange',route);
window.addEventListener('popstate',route);
app.addEventListener('submit',async e=>{
  e.preventDefault();if(loading)return;
  if(!['create-form','join-form'].includes(e.target.id))return;
  const data=Object.fromEntries(new FormData(e.target));const gen=generation;
  const submit=e.target.querySelector('button[type="submit"],button:not([type])');if(submit){submit.disabled=true;submit.textContent='A ligar…';}
  loading=true;error='';
  try{
    const v=e.target.id==='create-form'?await api('/api/rooms','POST',{name:data.name,couple:data.couple,mode:data.mode,timer:data.timer?Number(data.timer):null,shuffle:data.shuffle==='on'}):await api('/api/rooms/'+roomId+'/join','POST',{name:data.name});
    if(gen===generation)enterRoom(v.roomId,v.token);
  }catch(e){if(gen!==generation)return;error=e.message;showToast(error);loading=false;if(submit){submit.disabled=false;submit.textContent='Tentar novamente ♡';}}
});
async function actionRequest(action,data={}){
  if(pending)return;
  pending=true;error='';const gen=generation;render();
  try{const next=await api('/api/rooms/'+roomId+'/'+action,'POST',data,true);if(gen===generation){pending=false;handleState(next);render();}}
  catch(e){if(gen===generation){pending=false;showToast(e.message);error=e.message;render();}}
}
async function copy(text){try{await navigator.clipboard.writeText(text);showToast('Copiado com sucesso ♡');}catch{const t=document.createElement('textarea');t.value=text;document.body.append(t);t.select();if(document.execCommand('copy'))showToast('Copiado com sucesso ♡');else showToast('Não foi possível copiar. Selecciona e copia o texto.');t.remove();}}
function summaryText(){const r=state.results;return 'Nós fizemos o teste ♡\n'+(r.percent===null?'Sem percentagem comparável':r.percent+'% de sintonia')+'\n'+r.same+' respostas iguais de '+r.comparable+' comparáveis.\nDuas pessoas, duas opiniões e uma história.\nÉ Traição ou Não? ♡';}
function shareAllowed(){return window.confirm('Partilhar apenas a percentagem e o número de respostas iguais? As respostas e os nomes não serão incluídos.');}
function whats(text){window.open('https://wa.me/?text='+encodeURIComponent(text),'_blank','noopener,noreferrer');}
async function nativeShare(text,url){try{if(navigator.share)await navigator.share({title:'É Traição ou Não? ♡',text,...(url?{url}:{})});else await copy(text+(url?'\n'+url:''));}catch(e){if(e.name!=='AbortError')showToast('Não foi possível partilhar.');}}
function resultImage(){
  const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1080;const c=canvas.getContext('2d'),r=state.results;
  c.fillStyle='#FFF1F5';c.fillRect(0,0,1080,1080);c.strokeStyle='#F58BB1';c.lineWidth=5;c.beginPath();c.roundRect(48,48,984,984,60);c.stroke();
  c.textAlign='center';c.fillStyle='#8B2448';c.font='bold 46px sans-serif';c.fillText('É Traição ou Não? ♡',540,145);c.font='34px sans-serif';c.fillText('NÓS FIZEMOS O TESTE',540,226);
  c.strokeStyle='#FFD2E2';c.lineWidth=35;c.beginPath();c.arc(540,535,238,0,Math.PI*2);c.stroke();
  if(r.percent!==null){c.strokeStyle='#EC5D94';c.lineCap='round';c.beginPath();c.arc(540,535,238,-Math.PI/2,-Math.PI/2+2*Math.PI*r.percent/100);c.stroke();}
  c.fillStyle='#50162F';c.font='bold 130px sans-serif';c.fillText(r.percent===null?'—':r.percent+'%',540,548);c.font='40px sans-serif';c.fillText('de sintonia',540,613);
  c.font='bold 38px sans-serif';c.fillText(r.same+' respostas iguais de '+r.comparable,540,850);c.font='29px sans-serif';c.fillText('Duas pessoas, duas opiniões e uma história.',540,915);
  c.fillStyle='#EC5D94';c.font='80px serif';c.fillText('♡',175,385);c.fillText('♡',905,385);
  return new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
}
app.addEventListener('click',async e=>{
  const choice=e.target.closest('[data-choice]');
  if(choice&&!choice.disabled&&state?.question){selected=choice.dataset.choice;error='';render();const q=state.question.id,gen=generation,value=selected;draftQueue=draftQueue.catch(()=>{}).then(async()=>{if(gen!==generation||state?.question?.id!==q||pending)return;try{await api('/api/rooms/'+roomId+'/draft','POST',{questionId:q,answer:value},true);}catch(e){if(gen===generation&&state?.question?.id===q&&!pending)showToast(e.message);}});return;}
  const b=e.target.closest('[data-action]');if(!b||b.disabled)return;
  switch(b.dataset.action){
    case 'ready':return actionRequest('ready');
    case 'confirm':if(selected&&state.question)return actionRequest('answer',{questionId:state.question.id,answer:selected});break;
    case 'replay':return actionRequest('replay');
    case 'copy':return copy(inviteLink());
    case 'share':return nativeShare(inviteMessage());
    case 'whatsapp':return whats(inviteMessage());
    case 'copy-result':if(shareAllowed())return copy(summaryText());break;
    case 'share-result':if(shareAllowed()){const text=summaryText();if(navigator.share&&navigator.canShare){try{const blob=await resultImage();const file=new File([blob],'sintonia.png',{type:'image/png'});if(navigator.canShare({files:[file]})){await navigator.share({title:'É Traição ou Não?',text,files:[file]});return;}}catch(e){if(e.name==='AbortError')return;}}return nativeShare(text);}break;
    case 'whatsapp-result':if(shareAllowed())return whats(summaryText());break;
    case 'save-image':{const blob=await resultImage();if(!blob)return showToast('Não foi possível gerar a imagem.');const u=URL.createObjectURL(blob);const a=document.createElement('a');a.href=u;a.download='sintonia.png';a.click();setTimeout(()=>URL.revokeObjectURL(u),5000);showToast('Imagem preparada ♡');break;}
    case 'retry':return route();
  }
});
app.addEventListener('change',e=>{
  if(e.target.id==='result-filter'){filter=e.target.value;render();}
  if(e.target.id==='category-filter'){category=e.target.value;render();}
});
route();
