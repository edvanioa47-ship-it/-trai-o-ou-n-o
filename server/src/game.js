import { randomBytes, randomInt, createHash, timingSafeEqual } from 'node:crypto';
import { questions, options } from '../../shared/questions.js';
import { calculate } from './results.js';

export class GameError extends Error {
  constructor(status,message){super(message);this.status=status;}
}
const fail=(s,m)=>{throw new GameError(s,m);};
const random=(bytes=24)=>randomBytes(bytes).toString('base64url');
const digest=token=>createHash('sha256').update(token).digest('hex');
const validName=(s,optional=false)=>{
  if(typeof s!=='string') {if(optional&&s==null)return '';fail(400,'Introduz um nome válido.');}
  const name=s.trim().replace(/\s+/g,' ');
  if((!optional&&!name)||name.length>40||/[\u0000-\u001f\u007f]/.test(name))fail(400,'O nome deve ter entre 1 e 40 caracteres.');
  return name;
};
const total=questions.length;
const ttl=48*60*60*1000;
const order=shuffle=>{
  const ids=questions.map(q=>q.id);
  if(shuffle)for(let i=ids.length-1;i>0;i--){const j=randomInt(i+1);[ids[i],ids[j]]=[ids[j],ids[i]];}
  return ids;
};
export function createGame(store,{now=Date.now,onChange=()=>{}}={}) {
  const presence=new Map();
  const releasedRooms=new Set();
  let serial=0;
  const isConnected=(id,pid)=>(presence.get(id)?.get(pid)?.size??0)>0;
  const allConnected=r=>r.players.length===2&&r.players.every(p=>isConnected(r.id,p.id));
  function get(id) {
    const r=store.get(id);
    if(!r||r.expiresAt<=now())fail(404,'Este convite já expirou ou não existe.');
    return r;
  }
  function auth(id,token) {
    const r=get(id);
    if(typeof token!=='string'||token.length>128||!token)fail(401,'A tua sessão não foi encontrada neste dispositivo.');
    const hash=Buffer.from(digest(token),'hex');
    const p=r.players.find(p=>timingSafeEqual(Buffer.from(p.tokenHash,'hex'),hash));
    if(!p)fail(403,'Não tens acesso a esta sala.');
    return {r,p};
  }
  function makePlayer(name) {
    const token=random(32);
    return {token,p:{id:random(12),tokenHash:digest(token),name,ready:false,index:0,deadline:null}};
  }
  function newRoom(settings,players) {
    const t=now();
    return {id:random(18),couple:settings.couple,mode:settings.mode,timer:settings.timer,shuffle:settings.shuffle,
      questionIds:order(settings.shuffle),players,status:'waiting',current:0,pausedAt:null,startAt:null,deadline:null,revealAt:null,
      replayVotes:[],replay:null,createdAt:t,expiresAt:t+ttl};
  }
  function changed(r){store.save(r);onChange(r.id);}
  function create(body) {
    const name=validName(body.name), couple=validName(body.couple??'',true);
    const timer=body.timer??null, mode=body.mode??'synchronized';
    if(![null,15,30,60].includes(timer)||!['synchronized','free'].includes(mode))fail(400,'Configuração inválida.');
    const {p,token}=makePlayer(name);
    const r=newRoom({couple,timer,mode,shuffle:body.shuffle===true},[p]);
    changed(r);return {roomId:r.id,token};
  }
  function join(id,body) {
    const r=get(id);
    if(r.players.length>=2||r.status!=='waiting')fail(409,'Esta sala já tem dois jogadores.');
    const {p,token}=makePlayer(validName(body.name));
    r.players.push(p);changed(r);return {roomId:r.id,token};
  }
  const answerMap=r=>new Map(store.answers(r.id).map(a=>[a.playerId+':'+a.questionId,a]));
  function qid(r,p){return r.questionIds[r.mode==='free'?p.index:r.current]??null;}
  function bothFinished(r){return r.players.every(p=>p.index>=total);}
  function deadline(r,p){return r.mode==='free'?p.deadline:r.deadline;}
  function setDeadline(r,p,t){const d=r.timer===null?null:t+r.timer*1000;if(r.mode==='free')p.deadline=d;else r.deadline=d;}
  function advance(r,t) {
    if(bothFinished(r)){r.status='completed';r.revealAt=t+1800;r.deadline=null;r.pausedAt=null;return;}
    if(r.mode==='synchronized'&&r.players.every(p=>p.index>r.current)) {
      r.current++;setDeadline(r,r.players[0],t);
    }
  }
  function record(r,p,choice,t) {
    const id=qid(r,p);
    if(id===null||p.index>=total)return;
    store.answer(r.id,p.id,id,choice,t);p.index++;
    if(r.mode==='free'){if(p.index<total)setDeadline(r,p,t);else p.deadline=null;}
    advance(r,t);
  }
  function synchronize(r,t=now()) {
    if(r.status==='completed')return false;
    const connected=allConnected(r);
    let dirty=false;
    if(r.status==='waiting'&&connected&&r.players.every(p=>p.ready)) {
      r.status='countdown';r.startAt=t+3000;dirty=true;
    }
    if(r.status==='countdown'||r.status==='playing') {
      if(!connected) {
        if(r.pausedAt===null){r.pausedAt=t;dirty=true;}
        return dirty;
      }
      if(r.pausedAt!==null) {
        const elapsed=Math.max(0,t-r.pausedAt);
        if(r.status==='countdown')r.startAt=t+3000;
        if(r.deadline!==null)r.deadline=Math.max(r.deadline+elapsed,t+5000);
        for(const p of r.players)if(p.deadline!==null)p.deadline=Math.max(p.deadline+elapsed,t+5000);
        r.pausedAt=null;dirty=true;
      }
    }
    if(r.status==='countdown'&&t>=r.startAt) {
      r.status='playing';r.current=0;r.startAt=null;
      for(const p of r.players)setDeadline(r,p,t);
      dirty=true;
    }
    if(r.status==='playing'&&r.timer!==null) {
      // In synchronized mode take a snapshot of the question before advancing.
      const initial=r.current;
      for(const p of r.players) {
        if(r.status!=='playing')break;
        if(r.mode==='synchronized'&&r.current!==initial)break;
        const d=deadline(r,p),id=qid(r,p);
        if(id!==null&&p.index<total&&d!==null&&d<=t&&(r.mode==='free'||p.index===r.current)) {
          record(r,p,store.getDraft(r.id,p.id,id),t);dirty=true;
        }
      }
    }
    return dirty;
  }
  function sync(id) {
    let r;
    try{r=get(id);}catch(e){if(e instanceof GameError)return;throw e;}
    const dirty=store.transaction(()=>{const dirty=synchronize(r);if(dirty)store.save(r);return dirty;});
    if(dirty)onChange(id);
  }
  function attach(id,token,stream) {
    const {p}=auth(id,token);
    let peers=presence.get(id);if(!peers)presence.set(id,peers=new Map());
    let streams=peers.get(p.id);if(!streams)peers.set(p.id,streams=new Set());
    streams.add(stream);sync(id);onChange(id);
    return ()=>{streams.delete(stream);if(!streams.size)peers.delete(p.id);if(!peers.size)presence.delete(id);sync(id);onChange(id);};
  }
  function ready(id,token) {
    const {r,p}=auth(id,token);
    if(r.status!=='waiting'||r.players.length!==2)fail(409,'A sala ainda não está pronta.');
    p.ready=true;
    store.transaction(()=>{synchronize(r);store.save(r);});onChange(id);
  }
  function choose(id,token,body,confirm) {
    sync(id);
    const {r,p}=auth(id,token);
    if(r.status!=='playing'||r.pausedAt!==null)fail(409,'A partida está em pausa. Aguarda a ligação dos dois jogadores.');
    if(typeof body.answer!=='string'||!Object.hasOwn(options,body.answer))fail(400,'Escolhe uma opção válida.');
    const question=qid(r,p);
    if(question===null||body.questionId!==question||p.index>=total||(r.mode==='synchronized'&&p.index!==r.current))fail(409,'Esta pergunta já não está disponível.');
    const d=deadline(r,p);
    if(d!==null&&now()>=d){sync(id);fail(409,'O tempo desta pergunta terminou.');}
    store.transaction(()=>{
      if(confirm){record(r,p,body.answer,now());store.save(r);}
      else store.draft(r.id,p.id,question,body.answer);
    });if(confirm)onChange(id);
  }
  function state(id,token) {
    const {r,p}=auth(id,token), map=answerMap(r);
    const released=r.status==='completed'&&now()>=r.revealAt;
    const currentId=qid(r,p);
    const locked=r.mode==='synchronized'&&p.index>r.current&&r.status==='playing';
    const isPlaying=r.status==='playing'&&!locked&&p.index<total;
    return {
      id:r.id, couple:r.couple, mode:r.mode, timer:r.timer, shuffle:r.shuffle, status:r.status,
      current:r.current, total, serverNow:now(), serial:++serial, startAt:r.startAt, pausedAt:r.pausedAt,
      revealAt:r.revealAt, expiresAt:r.expiresAt, deadline:deadline(r,p),
      playerId:p.id, self:{index:p.index,locked,ready:p.ready,draft:isPlaying?store.getDraft(r.id,p.id,currentId):null,
        ownAnswer:locked?map.get(p.id+':'+currentId)?.answer??null:null},
      players:r.players.map(x=>({id:x.id,name:x.name,ready:x.ready,connected:isConnected(r.id,x.id),progress:x.index,completed:x.index>=total})),
      question:r.status==='playing'&&p.index<total&&!locked?(({id,category,title,question,illustration})=>({id,category,title,question,illustration}))(questions.find(q=>q.id===currentId)):null,
      results:released?calculate([...map.values()],r.players,r.questionIds):null,
      replayVotes:r.replayVotes.length,
      votedReplay:r.replayVotes.includes(p.id),
      replay:r.replay?{roomId:r.replay.roomId,token:r.replay.tokens[p.id]}:null
    };
  }
  function replay(id,token) {
    const {r,p}=auth(id,token);
    if(r.status!=='completed'||now()<r.revealAt)fail(409,'Aguarda pelos resultados.');
    if(!r.replayVotes.includes(p.id))r.replayVotes.push(p.id);
    store.transaction(()=>{
      if(r.replayVotes.length===2&&!r.replay) {
        const pairs=r.players.map(x=>makePlayer(x.name));
        const next=newRoom(r,pairs.map(x=>x.p));
        store.save(next);
        r.replay={roomId:next.id,tokens:Object.fromEntries(r.players.map((x,i)=>[x.id,pairs[i].token]))};
      }
      store.save(r);
    });onChange(id);
  }
  function tick() {
    for(const r of store.active()) {
      if(r.status==='waiting'||r.status==='countdown'||r.status==='playing')sync(r.id);
      // Send final results once the server's reveal time passes.
      if(r.status==='completed'&&r.revealAt<=now()&&!releasedRooms.has(r.id)){releasedRooms.add(r.id);onChange(r.id);}
    }
    for(const id of store.expire(now())){releasedRooms.delete(id);onChange(id);}
  }
  return {create,join,auth,attach,state,ready,choose,replay,tick,preview(id){const r=get(id);return {full:r.players.length>=2,host:r.players[0].name,couple:r.couple,mode:r.mode,timer:r.timer};}};
}
