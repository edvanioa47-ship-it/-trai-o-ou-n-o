import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { database } from './database.js';
import { createGame, GameError } from './game.js';

const root=new URL('../../',import.meta.url);
const path=process.env.DB_PATH||fileURLToPath(new URL('data/game.sqlite',root));
const store=database(path);
const streams=new Map();
const limits=new Map();
const game=createGame(store,{onChange:publish});
const staticFiles={
  '/client.js':['client/public/client.js','text/javascript; charset=utf-8'],
  '/styles.css':['client/public/styles.css','text/css; charset=utf-8'],
  '/hero.svg':['client/public/hero.svg','image/svg+xml'],
  '/favicon.svg':['client/public/favicon.svg','image/svg+xml'],
  '/shared/questions.js':['shared/questions.js','text/javascript; charset=utf-8'],
  '/':['client/public/index.html','text/html; charset=utf-8']
};
function headers(res) {
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  res.setHeader('X-Frame-Options','DENY');
}
function respond(res,status,value){
  if(res.writableEnded)return;
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
  res.end(JSON.stringify(value));
}
async function body(req) {
  if(!String(req.headers['content-type']||'').startsWith('application/json'))throw new GameError(415,'Pedido inválido.');
  let b='';
  for await(const chunk of req){b+=chunk;if(Buffer.byteLength(b)>8192)throw new GameError(413,'Pedido demasiado grande.');}
  try{const x=JSON.parse(b);if(typeof x!=='object'||x===null||Array.isArray(x))throw 0;return x;}catch{throw new GameError(400,'Pedido inválido.');}
}
function token(req){return /^Bearer (\S+)$/.exec(req.headers.authorization||'')?.[1]||'';}
function rate(req,action,max,ms=60000){
  const key=(req.socket.remoteAddress||'unknown')+':'+action, now=Date.now();
  let v=limits.get(key);if(!v||v.until<now){v={count:0,until:now+ms};limits.set(key,v);}
  if(++v.count>max)throw new GameError(429,'Demasiadas tentativas. Aguarda um pouco.');
}
function send(stream) {
  try {
    const payload=game.state(stream.id,stream.token);
    if(!stream.res.write('event: state\ndata: '+JSON.stringify(payload)+'\n\n'))stream.res.end();
  }catch(e){
    stream.res.write('event: error\ndata: '+JSON.stringify({error:e instanceof GameError?e.message:'Ligação interrompida.'})+'\n\n');
    stream.res.end();
  }
}
function publish(id){for(const s of streams.get(id)||[])send(s);}
const server=createServer(async(req,res)=>{
  headers(res);
  try {
    const u=new URL(req.url,'http://localhost');
    const p=u.pathname;
    if(p.startsWith('/api/')) {
      if(req.method==='POST'&&req.headers['sec-fetch-site']==='cross-site')throw new GameError(403,'Origem não permitida.');
      if(req.method==='GET'&&p==='/api/health')return respond(res,200,{ok:true});
      if(req.method==='POST'&&p==='/api/rooms') {rate(req,'create',20,3600000);return respond(res,201,game.create(await body(req)));}
      const m=/^\/api\/rooms\/([A-Za-z0-9_-]{24})\/(preview|join|state|events|ready|draft|answer|replay)$/.exec(p);
      if(!m)throw new GameError(404,'Pedido não encontrado.');
      const [,id,action]=m;
      if(action==='preview'&&req.method==='GET') {rate(req,'preview',120);return respond(res,200,game.preview(id));}
      if(action==='join'&&req.method==='POST') {rate(req,'join',40);return respond(res,201,game.join(id,await body(req)));}
      const bearer=token(req);
      game.auth(id,bearer);
      if(action==='state'&&req.method==='GET')return respond(res,200,game.state(id,bearer));
      if(action==='events'&&req.method==='GET') {
        // Authentication stays in the header, never in the invitation URL.
        let set=streams.get(id);if(!set)streams.set(id,set=new Set());
        if(set.size>=12)throw new GameError(429,'Demasiadas ligações nesta sala.');
        res.writeHead(200,{'Content-Type':'text/event-stream; charset=utf-8','Connection':'keep-alive','X-Accel-Buffering':'no'});
        res.flushHeaders();
        const stream={id,token:bearer,res};
        set.add(stream);
        const detach=game.attach(id,bearer,stream);
        res.on('close',()=>{set.delete(stream);if(!set.size)streams.delete(id);detach();});
        send(stream);return;
      }
      if(req.method==='POST') {
        const b=await body(req);
        if(action==='ready')game.ready(id,bearer);
        else if(action==='draft'||action==='answer')game.choose(id,bearer,b,action==='answer');
        else if(action==='replay')game.replay(id,bearer);
        else throw new GameError(405,'Método inválido.');
        return respond(res,200,game.state(id,bearer));
      }
      throw new GameError(405,'Método inválido.');
    }
    if(req.method!=='GET'&&req.method!=='HEAD')throw new GameError(405,'Método inválido.');
    const file=staticFiles[p]||(/^\/room\/[A-Za-z0-9_-]{24}\/?$/.test(p)?staticFiles['/']:null);
    if(!file)throw new GameError(404,'Página não encontrada.');
    const bytes=await readFile(new URL(file[0],root));
    res.writeHead(200,{'Content-Type':file[1], 'Content-Length':bytes.length});
    res.end(req.method==='HEAD'?undefined:bytes);
  } catch(e) {
    if(!res.headersSent)respond(res,e instanceof GameError?e.status:500,{error:e instanceof GameError?e.message:'Algo correu mal. Tenta novamente.'});
    else if(!res.writableEnded)res.end();
    if(!(e instanceof GameError))console.error('Server error:',e.message);
  }
});
const timer=setInterval(()=>{try{game.tick();}catch(e){console.error('Game tick:',e.message);}},250);
const heart=setInterval(()=>{
  for(const set of streams.values())for(const s of set){if(!s.res.write(': heartbeat\n\n'))s.res.end();}
  for(const [k,v] of limits)if(v.until<Date.now())limits.delete(k);
},12000);
const port=Number(process.env.PORT||3000);
server.listen(port,'0.0.0.0',()=>console.log('É Traição ou Não? — servidor na porta '+server.address().port));
function shutdown(){clearInterval(timer);clearInterval(heart);for(const set of streams.values())for(const s of set)s.res.end();server.close(()=>{store.db.close();process.exit(0);});}
process.on('SIGINT',shutdown);process.on('SIGTERM',shutdown);
