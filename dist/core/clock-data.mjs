import base from '../data/opening-expansion.json' with {type:'json'};
import extra from '../data/division-clocks.json' with {type:'json'};
import legacy from '../data/opening-history.json' with {type:'json'};
export const clockData={
  names:{...legacy.names,...base.names,...extra.names},
  competitions:Object.fromEntries(Object.entries(extra.competitions).map(([id,g])=>{
    const original=base.competitions[id];
    const rows=[...new Map([...(original?.rows??[]),...g.rows].map(r=>[r[0],r])).values()];
    return [id,{...original,...g,rows}];
  }))
};
