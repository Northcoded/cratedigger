import {test,expect} from '@playwright/test';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {parse}=require('../server/services/local-shop.js');
test('shop RSS distinguishes explicit vinyl from CDs and rejects foreign links',()=>{
 const item=(title,url='https://www.somethingelserecords.ca/test.html')=>'<item><title>'+title+'</title><link>'+url+'</link><description></description></item>';
 const rows=parse('<rss><channel>'+item('Artist - Album (Blue Vinyl)')+item('Artist - Other (New CD)')+item('Artist - Fake (Vinyl)','https://example.com/fake')+'</channel></rss>');
 expect(rows).toHaveLength(1);expect(rows[0]).toMatchObject({artist:'Artist',title:'Album',format:'vinyl'});
});

test('shop keeps pressing-specific CAD prices, grades, notes and album subtitles separate', () => {
  const { catalogue } = require('../server/services/local-shop.js');
  const host = 'https://www.somethingelserecords.ca/';
  const product = (id, money) => `<div class="product col"><a href="${host}${id}.html"><img data-original="https://cdn.shoplightspeed.com/${id}.jpg"></a><span class="money">${money}</span></div>`;
  const prices = catalogue(product('b','C$46.99') + product('a','C$14.99') + product('c','US$88.00'));
  const item = (id, details) => `<item><title><![CDATA[Band - Album (Soundtrack) ${details}]]></title><link>${host}${id}.html</link></item>`;
  const rows = parse(item('a', "('76 CA Reissue) (VG, light crackle/VG+, wol)") + item('b','(7 LP Box Set)') + item('c','(VG++/NM-)') + item('d','(VG+)'), prices);
  expect(rows[0]).toMatchObject({ title:'Album (Soundtrack)', country:'CA', pressingYear:'76', tags:['Reissue'], price:'C$14.99',
    grades:[{grade:'VG',note:'light crackle'}, {grade:'VG+',note:'wol'}], cover:'https://cdn.shoplightspeed.com/a.jpg' });
  expect(rows[1]).toMatchObject({ format:'vinyl', price:'C$46.99', tags:['7 LP Box Set'] });
  expect(rows[2].grades.map(g => g.grade)).toEqual(['VG++','NM-']);
  expect(rows[2].price).toBeUndefined();
  expect(rows[3].price).toBeUndefined();
  expect(rows[3].grades).toEqual([{grade:'VG+',note:''}]);
});
