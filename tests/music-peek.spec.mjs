import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
test('Music Peek opens artist discography and navigates to album', async ({page}) => {
  await page.route('http://peek.test/**', async route => {
    if(route.request().url().includes('/api/radar/artist')) return route.fulfill({json:{name:'Example Artist',mb:{releases:[{title:'Example Album',type:'Album',date:'2020'}]}}});
    return route.fulfill({contentType:'text/html',body:'<button data-artist="Example Artist">Example Artist</button>'});
  });
  await page.goto('http://peek.test/');
  await page.evaluate(()=>{window.CadenceGet={button:()=>'<button data-get>Get album</button>'};});
  await page.addScriptTag({content:readFileSync('public/plugins/music-peek.js','utf8')});
  await page.getByRole('button',{name:'Example Artist'}).hover();
  const peek=page.locator('#music-peek');
  await expect(peek.getByText('Discography')).toBeVisible();
  await expect(peek.getByRole('button',{name:'Get album'})).toBeVisible();
  await peek.getByRole('button',{name:'Example Album'}).click();
  await expect(peek.getByRole('heading',{name:'Example Album'})).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(peek).toBeHidden();
});
