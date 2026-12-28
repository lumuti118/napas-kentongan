export function breathPhase(r){if(!Number.isFinite(r)||r<=0)return'waiting';if(r<8)return'slow-deep';if(r<=16)return'calm';return'fast'}
export function strikeCount(s){let n=0,a=true;for(const x of s){if(a&&x>=10){n++;a=false}if(x<8)a=true}return n}
export function score(s){const c=s.filter(x=>x>=8&&x<=16).length;return{strikes:strikeCount(s),calmRatio:s.length?c/s.length:0}}
