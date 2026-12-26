import test from 'node:test';
import assert from 'node:assert/strict';
import { database } from '../server/src/database.js';
import { createGame } from '../server/src/game.js';
import { calculate } from '../server/src/results.js';
import { questions } from '../shared/questions.js';

function setup(settings={}){
  let t=Date.now();
  const store=database(':memory:');
  const g=createGame(store,{now:()=>t});
  const a=g.create({name:'Jogador A',...settings});
  const b=g.join(a.roomId,{name:'Jogador B'});
  const id=a.roomId;
  const sa=()=>g.state(id,a.token),sb=()=>g.state(id,b.token);
  const connectA=()=>g.attach(id,a.token,{}),connectB=()=>g.attach(id,b.token,{});
  let da=connectA(),db=connectB();
  function advance(ms){t+=ms;g.tick();}
  function start(){g.ready(id,a.token);g.ready(id,b.token);assert.equal(sa().status,'countdown');advance(3000);assert.equal(sa().status,'playing');}
  function answer(player,option='A'){const frame=player===a?sa():sb();g.choose(id,player.token,{questionId:frame.question.id,answer:option},true);}
  return {store,g,a,b,id,sa,sb,start,advance,answer,disconnectB:()=>db(),reconnectB:()=>{db=connectB();},close(){da();db();store.db.close();}};
}
test('30 supplied questions, six balanced categories and educational content',()=>{
  assert.equal(questions.length,30);assert.equal(new Set(questions.map(q=>q.category)).size,6);
  assert.equal(new Set(questions.map(q=>q.id)).size,30);
  for(const q of questions)assert.ok(q.question&&q.explanation&&q.reflection&&q.illustration);
});
test('synchronized: private choices, identical questions, duplicate and third player blocked, 100% actual result',()=>{
  const f=setup();const {g,a,b,id,sa,sb,answer,start,advance}=f;
  assert.throws(()=>g.join(id,{name:'Terceiro'}),/dois jogadores/);
  assert.throws(()=>g.state(id,'bad-token'),/acesso/);
  start();
  for(let i=0;i<30;i++){
    const q=sa().question.id;
    assert.equal(q,sb().question.id);
    answer(a,'C');
    assert.equal(sa().results,null);assert.equal(sb().results,null);
    assert.equal(sa().self.ownAnswer,'C');assert.equal(sb().self.ownAnswer,null);
    assert.equal(sb().players.find(p=>p.id!==sb().playerId).progress,i+1);
    assert.ok(!Object.hasOwn(sb().players[0],'tokenHash'));
    assert.throws(()=>g.choose(id,a.token,{questionId:q,answer:'A'},true),/disponível/);
    answer(b,'C');
  }
  assert.equal(sa().status,'completed');assert.equal(sa().results,null);advance(1800);
  assert.equal(sa().results.percent,100);assert.equal(sb().results.same,30);
  assert.deepEqual(sa().results.rows,sb().results.rows);
  g.replay(id,a.token);assert.equal(sa().replay,null);
  g.replay(id,b.token);assert.notEqual(sa().replay.roomId,id);assert.notEqual(sa().replay.token,sb().replay.token);
  assert.equal(g.state(sa().replay.roomId,sa().replay.token).players.length,2);
  assert.equal(g.state(sa().replay.roomId,sa().replay.token).self.index,0);
  f.close();
});
test('free mode: no premature revelation, 0% computed, shuffled order shared',()=>{
  const f=setup({mode:'free',shuffle:true});const {a,b,sa,sb,answer,start,advance}=f;
  start();const seen=[];
  for(let i=0;i<30;i++){seen.push(sa().question.id);answer(a,'A');}
  assert.equal(sa().self.index,30);assert.equal(sb().self.index,0);assert.equal(sa().results,null);
  for(let i=0;i<30;i++){assert.equal(sb().question.id,seen[i]);answer(b,'B');}
  advance(1800);assert.equal(sa().results.percent,0);assert.equal(sa().results.different,30);
  f.close();
});
test('server clock, draft autosubmission, unanswered exclusion and reconnection pause',()=>{
  const f=setup({timer:15});const {g,a,b,id,sa,sb,start,advance,answer,disconnectB,reconnectB}=f;
  start();
  const q=sa().question.id;
  g.choose(id,a.token,{questionId:q,answer:'D'},false);
  assert.equal(sb().self.draft,null);
  disconnectB();assert.notEqual(sa().pausedAt,null);const old=sa().deadline;
  advance(30000);assert.equal(sa().current,0);
  assert.throws(()=>g.choose(id,a.token,{questionId:q,answer:'D'},true),/pausa/);
  reconnectB();assert.ok(sa().deadline>=old+30000);advance(15000);
  assert.equal(sa().current,1);
  const rows=f.store.answers(id);assert.equal(rows.find(x=>x.playerId===sa().playerId).answer,'D');assert.equal(rows.find(x=>x.playerId===sb().playerId).answer,null);
  for(let i=1;i<30;i++){answer(a,'B');answer(b,'B');}
  advance(1800);assert.equal(sa().results.percent,100);assert.equal(sa().results.comparable,29);assert.equal(sa().results.missing,1);
  f.close();
});
test('no comparable questions means no percentage, category ties retained',()=>{
  const players=[{id:'a'},{id:'b'}],ids=questions.map(q=>q.id);
  assert.equal(calculate([],players,ids).percent,null);
  const all=ids.flatMap(questionId=>players.map(p=>({questionId,playerId:p.id,answer:'A'})));
  const r=calculate(all,players,ids);assert.equal(r.best.length,6);assert.equal(r.talk.length,6);
});
test('invalid, expired and persisted sessions',()=>{
  const f=setup();assert.throws(()=>f.g.create({name:' '}),/nome/);
  assert.throws(()=>f.g.create({name:'A',timer:12}),/Configuração/);
  assert.throws(()=>f.g.preview('bad'),/expirou/);
  f.start();f.answer(f.a,'D');
  const restarted=createGame(f.store);
  assert.equal(restarted.state(f.id,f.a.token).self.ownAnswer,'D');
  assert.equal(restarted.state(f.id,f.b.token).self.ownAnswer,null);
  f.advance(49*60*60*1000);
  assert.throws(()=>f.g.preview(f.id),/expirou/);
  f.close();
});
