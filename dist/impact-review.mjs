import {impactRows} from './core/impact-audit.mjs';
import {e,ph} from './views.mjs';
export function impactReview(a){
 if(!a)return '';
 const time=t=>e(ph(t))+' PHT';
 const rows=impactRows(a);
 return '<section class="impact-audit"><h3>Automatic lineup check</h3><p>'+e(a.source)+' · Confirmed XI seen '+time(a.confirmation)+'</p>'+
 '<p>'+(a.before?'Before '+time(a.before.at):'No pre-confirmation snapshot')+'<br>After '+time(a.latest.at)+'</p>'+
 '<p>'+(a.applied?'Both starting elevens matched a published forecast at '+time(a.applied.at)+'.':'No published forecast with both matching elevens verified yet.')+' Other fixtures and news can also move the rankings.</p>'+
 '<ul>'+rows.map(([name,left,right,change])=>'<li><strong>'+name+'</strong><br>'+left+' → '+right+' · '+change+'</li>').join('')+'</ul>'+
 '<small>Published picks only. Changes use displayed precision. A missing check is not an unchanged forecast.</small></section>';
}
