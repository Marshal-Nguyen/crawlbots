import {chromium} from '@playwright/test';
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const config=JSON.parse(readFileSync('.test-artifacts/browser-auth.json','utf8'));
const browser=await chromium.launch({headless:true,channel:'chromium',executablePath:process.env.CRH_CHROME_PATH});
// CRH_IGNORE_HTTPS_ERRORS only for a local proxy with Caddy's internal CA.
const page=await browser.newPage({viewport:{width:1440,height:1000},ignoreHTTPSErrors:process.env.CRH_IGNORE_HTTPS_ERRORS==='true'});
let checks=0;
try{
 await page.goto(process.env.CRH_BASE_URL||'http://localhost:3533');await page.getByRole('button',{name:'Đăng nhập',exact:true}).waitFor();
 await page.screenshot({path:'.test-artifacts/production-login.png'});
 await page.getByLabel('Email',{exact:true}).fill(config.email);await page.getByLabel('Mật khẩu',{exact:true}).fill(config.password);
 await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();await page.getByRole('button',{name:'Tổng quan',exact:true}).waitFor();checks++;
 assert.equal(/DỮ LIỆU DEMO|mô phỏng|mẫu \(Demo\)/i.test(await page.locator('body').innerText()),false);checks++;
 await page.getByRole('button',{name:/Sản phẩm Quan sát/}).click();await page.getByRole('button',{name:'Thêm Sản phẩm',exact:true}).click();
 await page.locator('#prod-title-input').fill('Acceptance UI Product');await page.locator('#prod-brand-input').fill('QA');await page.locator('#prod-sale-price').fill('29.99');await page.locator('#prod-url-input').fill('https://fixture.example/ui-production?variant=one');
 await page.getByRole('button',{name:'Tạo Sản phẩm',exact:true}).click();await page.locator('#prod-title-input').waitFor({state:'hidden'});
 await page.reload();await page.getByText('Acceptance UI Product',{exact:true}).first().waitFor();checks++;
 await page.getByRole('button',{name:'Tạo workspace mới',exact:true}).click();await page.getByLabel('Tên workspace',{exact:true}).fill('Acceptance Empty Workspace');await page.getByRole('button',{name:'Tạo workspace',exact:true}).click();await page.getByText(/Chưa có sản phẩm để đánh giá\.|Workspace mới chưa có dữ liệu sản phẩm/).first().waitFor();checks++;
 await page.screenshot({path:'.test-artifacts/production-empty-desktop.png',fullPage:true});
 await page.setViewportSize({width:390,height:844});await page.screenshot({path:'.test-artifacts/production-empty-mobile.png',fullPage:true});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);checks++;
 await page.getByRole('button',{name:'Đăng xuất',exact:true}).click();await page.getByRole('button',{name:'Đăng nhập',exact:true}).waitFor();checks++;
 writeFileSync('.test-artifacts/production-browser.json',JSON.stringify({checks,testedAt:new Date().toISOString()},null,2));console.log(`${checks} real Chromium UI checks passed.`);
}catch(error){await page.screenshot({path:'.test-artifacts/browser-failure.png',fullPage:true});console.error('BROWSER_ACCEPTANCE_FAILED',String(error.message).split('\n')[0]);process.exitCode=1;}finally{await browser.close();}
