import { questions, categories } from '../../shared/questions.js';

export function calculate(answers, players, questionIds) {
  const lookup = new Map(answers.map(a=>[a.playerId+':'+a.questionId,a.answer]));
  const rows=questionIds.map(id=>{
    const q=questions.find(x=>x.id===id);
    const choices=players.map(p=>lookup.get(p.id+':'+id)??null);
    const status=choices.some(a=>a===null)?'missing':choices[0]===choices[1]?'same':'different';
    return {...q,choices,status};
  });
  function stats(rows) {
    const same=rows.filter(r=>r.status==='same').length;
    const different=rows.filter(r=>r.status==='different').length;
    const comparable=same+different;
    return {same,different,comparable,missing:rows.length-comparable,percent:comparable?Math.round(100*same/comparable):null};
  }
  const byCategory=categories.map(category=>({category,...stats(rows.filter(r=>r.category===category))}));
  const available=byCategory.filter(c=>c.percent!==null);
  const highest=available.length?Math.max(...available.map(c=>c.percent)):null;
  const lowest=available.length?Math.min(...available.map(c=>c.percent)):null;
  return {...stats(rows),rows,byCategory,best:available.filter(c=>c.percent===highest).map(c=>c.category),talk:available.filter(c=>c.percent===lowest).map(c=>c.category)};
}
