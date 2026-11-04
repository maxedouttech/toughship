import test from 'node:test';import assert from 'node:assert/strict';import {readdir,readFile} from 'node:fs/promises';import path from 'node:path';
test('first-party app scripts and messages are valid UTF-8 without replacement characters',async()=>{
 const decoder=new TextDecoder('utf-8',{fatal:true});let checked=0;
 async function visit(root){for(const entry of await readdir(root,{withFileTypes:true})){const filename=path.join(root,entry.name);if(entry.isDirectory()){if(!entry.name.endsWith('-vendor'))await visit(filename);}else if(/\.(?:mjs|js|css|html|ps1|cmd|json)$/.test(filename)){let text;try{text=decoder.decode(await readFile(filename));}catch{assert.fail(filename+' is not valid UTF-8');}assert.equal(text.includes('\uFFFD'),false,filename);checked++;}}}
 for(const root of ['dist','lib','windows','scripts','tests'])await visit(root);assert.ok(checked>400);
});
