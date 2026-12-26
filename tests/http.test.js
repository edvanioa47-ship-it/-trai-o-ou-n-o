import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
const wait=ms=>new Promise(r=>setTimeout(r,ms));

test('HTTP API and two independent real-time streams, all 30 rounds', {timeout:20000},async()=>{
  const process=spawn(globalThis.process.execPath,['server/src/index.js'],{cwd:new URL('..',import.meta.url),env:{...globalThis.process.env,PORT:'0',DB_PATH:':memory:'},stdio:['ignore','pipe','pipe']});
  let origin;
  try{
    origin=await new Promise((resolve,reject)=>{ process.stdout.on('data',d=>{const m=/porta (\d+)/.exec(d.toString());if(m)resolve('http://127.0.0.1:'+m[1]);});process.on('exit',code=>reject(new Error('server exited '+code)));});
    async function json(path,data,token){
      const r=await fetch(origin+path,{method:data===undefined?'GET':'POST',headers:{...(data!==undefined?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})},body:data===undefined?undefined:JSON.stringify(data)});
      return {status:r.status,value:await r.json()};
    }
    const a=(await json('/api/rooms',{name:'A'})).value;
    const path='/api/rooms/'+a.roomId+'/';
    const b=(await json(path+'join',{name:'B'})).value;
    assert.equal((await json(path+'join',{name:'C'})).status,409);
    assert.equal((await json(path+'state')).status,401);
    const frames=new Map(), controllers=[];
    function open(user){
      const ac=new AbortController();controllers.push(ac);
      return (async()=>{
        try{
          const res=await fetch(origin+path+'events',{headers:{Authorization:'Bearer '+user.token},signal:ac.signal});
          assert.equal(res.status,200);
          let buf='';
          for await(const chunk of res.body){
            buf+=Buffer.from(chunk).toString();
            let i;while((i=buf.indexOf('\n\n'))>=0){const e=buf.slice(0,i);buf=buf.slice(i+2);const line=e.split('\n').find(x=>x.startsWith('data: '));if(line)frames.set(user.token,JSON.parse(line.slice(6)));}
          }
        }catch(e){if(!ac.signal.aborted)throw e;}
      })();
    }
    const streams=[open(a),open(b)];
    const latest=who=>frames.get(who.token);
    async function until(test){for(let i=0;i<150;i++){if(test())return;await wait(35);}throw new Error('Timed out');}
    try{
      await until(()=>latest(a)?.players.every(x=>x.connected)&&latest(b)?.players.every(x=>x.connected));
      await json(path+'ready',{},a.token);await json(path+'ready',{},b.token);
      await until(()=>latest(a)?.status==='playing'&&latest(b)?.status==='playing');
      for(let i=0;i<30;i++){
        await until(()=>latest(a)?.current===i&&latest(b)?.current===i);
        const id=latest(a).question.id;assert.equal(latest(b).question.id,id);
        assert.equal((await json(path+'answer',{questionId:id,answer:'C'},a.token)).status,200);
        await until(()=>latest(b)?.players.find(p=>p.id!==latest(b).playerId).progress===i+1);
        assert.equal(latest(b).results,null);assert.equal(latest(b).self.ownAnswer,null);
        assert.equal((await json(path+'answer',{questionId:id,answer:i%2?'D':'C'},b.token)).status,200);
      }
      await until(()=>latest(a)?.results&&latest(b)?.results);
      assert.equal(latest(a).results.percent,50);assert.equal(latest(b).results.rows.length,30);
    }finally{controllers.forEach(c=>c.abort());await Promise.all(streams);}
  }finally{process.kill('SIGTERM');await once(process,'exit');}
});
