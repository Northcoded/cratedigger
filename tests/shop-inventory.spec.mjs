import { test, expect } from '@playwright/test';
import shop from '../server/services/local-shop.js';
test('inventory baseline, price history, confirmed removal and restock',()=>{
 const x={url:'https://www.somethingelserecords.ca/example.html',artist:'Example',title:'Record',price:'C$30.00',format:'vinyl'};
 let s=shop.reconcile(null,[x],1);
 expect(s.events).toHaveLength(0);
 s=shop.reconcile(s,[{...x,price:'C$25.00'}],2);
 expect(s.events[0].type).toBe('price-drop');
 s=shop.reconcile(s,[],3);
 expect(s.rows[x.url].removed).toBe(false);
 s=shop.reconcile(s,[],4);
 expect(s.rows[x.url].removed).toBe(true);
 s=shop.reconcile(s,[x],5);
 expect(s.events[0].type).toBe('restock');
 expect(s.rows[x.url].prices.length).toBe(3);
});
