import {test,expect} from '@playwright/test';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {parse}=require('../server/services/local-shop.js');
test('shop RSS distinguishes explicit vinyl from CDs and rejects foreign links',()=>{
 const item=(title,url='https://www.somethingelserecords.ca/test.html')=>'<item><title>'+title+'</title><link>'+url+'</link><description></description></item>';
 const rows=parse('<rss><channel>'+item('Artist - Album (Blue Vinyl)')+item('Artist - Other (New CD)')+item('Artist - Fake (Vinyl)','https://example.com/fake')+'</channel></rss>');
 expect(rows).toHaveLength(1);expect(rows[0]).toMatchObject({artist:'Artist',title:'Album',format:'vinyl'});
});
