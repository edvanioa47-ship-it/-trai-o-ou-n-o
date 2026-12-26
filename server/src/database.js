import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export function database(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA foreign_keys=ON;
    PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS rooms (id TEXT PRIMARY KEY, payload TEXT NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS answers (
      room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      player_id TEXT NOT NULL, question_id INTEGER NOT NULL,
      answer TEXT CHECK(answer IN ('A','B','C','D') OR answer IS NULL),
      answered_at INTEGER NOT NULL, PRIMARY KEY(room_id, player_id, question_id)
    );
    CREATE TABLE IF NOT EXISTS drafts (
      room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      player_id TEXT NOT NULL, question_id INTEGER NOT NULL,
      answer TEXT NOT NULL CHECK(answer IN ('A','B','C','D')),
      PRIMARY KEY(room_id, player_id, question_id)
    );
  `);
  const save = db.prepare('INSERT INTO rooms VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload, expires=excluded.expires');
  const read = db.prepare('SELECT payload FROM rooms WHERE id=?');
  return {
    db,
    save(room) {save.run(room.id, JSON.stringify(room), room.expiresAt);},
    get(id) {const row=read.get(id); return row ? JSON.parse(row.payload) : null;},
    active() {return db.prepare('SELECT payload FROM rooms WHERE expires>?').all(Date.now()).map(r=>JSON.parse(r.payload));},
    expire(now) {return db.prepare('DELETE FROM rooms WHERE expires<=? RETURNING id').all(now).map(r=>r.id);},
    answers(id) {return db.prepare('SELECT player_id AS playerId, question_id AS questionId, answer FROM answers WHERE room_id=?').all(id);},
    answer(room, player, question, answer, now) {
      db.prepare('INSERT INTO answers VALUES (?,?,?,?,?)').run(room,player,question,answer,now);
      db.prepare('DELETE FROM drafts WHERE room_id=? AND player_id=? AND question_id=?').run(room,player,question);
    },
    draft(room, player, question, answer) {db.prepare('INSERT INTO drafts VALUES (?,?,?,?) ON CONFLICT(room_id,player_id,question_id) DO UPDATE SET answer=excluded.answer').run(room,player,question,answer);},
    getDraft(room,player,question) {return db.prepare('SELECT answer FROM drafts WHERE room_id=? AND player_id=? AND question_id=?').get(room,player,question)?.answer??null;},
    transaction(fn) {db.exec('BEGIN IMMEDIATE'); try {const x=fn(); db.exec('COMMIT'); return x;} catch(e){db.exec('ROLLBACK');throw e;}}
  };
}
