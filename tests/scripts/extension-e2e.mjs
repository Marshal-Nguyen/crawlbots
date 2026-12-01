import {chromium} from '@playwright/test';
import {readFileSync,writeFileSync,mkdtempSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';
const config=JSON.parse(readFileSync('.test-artifacts/browser-auth.json','utf8')),extensionId=readFileSync('.test-artifacts/extension-id','utf8');
const directory=resolve('.test-artifacts/extension-build');
const context=await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(),'crh-extension-')),{headless:true,channel:'chromium',executablePath:process.env.CRH_CHROME_PATH,args:[`--disable-extensions-except=${directory}`,`--load-extension=${directory}`]});
let checks=0,extension;
try{
 const app=await context.newPage();await app.goto('http://localhost:3533');await app.getByLabel('Email',{exact:true}).fill(config.email);await app.getByLabel('Mật khẩu',{exact:true}).fill(config.password);await app.getByRole('button',{name:'Đăng nhập',exact:true}).click();await app.getByRole('button',{name:'Tổng quan',exact:true}).waitFor();
 const tokenResponse=await app.request.post('http://localhost:3533/api/auth/extension-token',{headers:{Origin:'http://localhost:3533'},data:{}});const token=(await tokenResponse.json()).data.token;
 extension=await context.newPage();await extension.goto(`chrome-extension://${extensionId}/index.html`);await extension.getByLabel('Địa chỉ ứng dụng',{exact:true}).fill('http://localhost:3533');await extension.getByLabel('Token extension',{exact:true}).fill(token);await extension.getByRole('button',{name:'Kết nối',exact:true}).click();await extension.getByRole('button',{name:'Trích xuất Trang Tab Hiện tại',exact:true}).waitFor();await extension.getByLabel('Lưu vào Workspace',{exact:true}).selectOption(config.workspaceId);checks++;
 const fixture=await context.newPage();await context.route('https://fixture.example/extension-product?variant=one',route=>route.fulfill({status:200,contentType:'text/html',body:'<html><head><title>Extension Product</title><script type="application/ld+json">{"@type":"Product","name":"Extension fixture product","brand":{"@type":"Brand","name":"QA"},"offers":{"@type":"Offer","price":"49.95","priceCurrency":"USD"}}</script></head><body><h1>Extension fixture product</h1><form><input value="PRIVATE_FORM_VALUE" /></form></body></html>'}));await fixture.goto('https://fixture.example/extension-product?variant=one');
 // The test profile grants only the fixture/API origins. Selecting the product tab emulates popup tab selection.
 const tabId=await extension.evaluate(async()=>{const tabs=await chrome.tabs.query({});return tabs.find(tab=>tab.url?.startsWith('https://fixture.example/extension-product'))?.id;});
 await extension.evaluate(async(id)=>{await chrome.tabs.update(id,{active:true});},tabId);
 await extension.getByRole('button',{name:'Trích xuất Trang Tab Hiện tại',exact:true}).click();await extension.getByLabel('Tiêu đề',{exact:true}).waitFor();assert.equal(await extension.getByLabel('Tiền tệ',{exact:true}).inputValue(),'USD');checks++;
 await extension.getByLabel('Tiêu đề',{exact:true}).fill('Acceptance Extension Edited Product');await extension.getByRole('button',{name:/Lưu vào/}).click();await extension.getByText('Đã lưu thành công vào Workspace!',{exact:true}).waitFor();checks++;
 const result=await app.request.get(`http://localhost:3533/api/products?workspaceId=${config.workspaceId}`);const product=(await result.json()).data.find(row=>row.url==='https://fixture.example/extension-product?variant=one');assert.ok(product);assert.equal(product.observations[0].collectionMethod,'extension');assert.equal(product.title,'Acceptance Extension Edited Product');checks++;
 await extension.screenshot({path:'.test-artifacts/extension-saved.png',fullPage:true});
 await app.reload();await app.getByRole('button',{name:/Sản phẩm Quan sát/}).click();await app.getByText('Acceptance Extension Edited Product',{exact:true}).first().waitFor();checks++;
 const response=await app.request.delete('http://localhost:3533/api/auth/extension-token',{headers:{Origin:'http://localhost:3533'},data:{}});assert.equal(response.status(),200);
 writeFileSync('.test-artifacts/extension-e2e.json',JSON.stringify({checks,fixtureOnly:true,exactOriginsPregranted:true,productId:product.id,testedAt:new Date().toISOString()},null,2));console.log(`${checks} MV3 extension checks passed in an isolated Chromium profile.`);
}catch(error){if(extension)await extension.screenshot({path:'.test-artifacts/extension-failure.png',fullPage:true}).catch(()=>{});console.error('EXTENSION_E2E_FAILED',String(error.message).split('\n')[0]);process.exitCode=1;}finally{await context.close();}
