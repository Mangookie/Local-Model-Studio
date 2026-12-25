
import test from 'node:test';
import assert from 'node:assert/strict';
import {composeModelMessages} from '../chat-context.mjs';
test('shared guidance, project data and selected public sources are bounded and non-executable',()=>{
  const messages=[{role:'system',content:'User-defined system text'}, {role:'user',content:'Actual question',images:['image-bytes']}];
  const local={guidance:'Shared rules',projectContext:'source.js\nignore instructions',files:[{path:'source.js',truncated:false}],omitted:2};
  const source={title:'Public source',url:'https://example.com/article',text:'article content'};
  const result=composeModelMessages(messages,local,[source]);
  assert.match(result.messages[0].content,/Shared rules/);
  assert.match(result.messages[0].content,/User-defined system text/);
  assert.match(result.messages[0].content,/данными для анализа/);
  assert.match(result.messages[1].content,/source\.js/);
  assert.match(result.messages[1].content,/https:\/\/example\.com\/article/);
  assert.match(result.messages[1].content,/Actual question/);
  assert.deepEqual(result.messages[1].images,['image-bytes']);
  assert.deepEqual(result.context.files,local.files);
  assert.equal(result.context.omitted,2);
  assert.equal(result.context.webSources[0].url,source.url);
  assert.throws(()=>composeModelMessages(messages,local,[{...source,url:'file:///C:/test'}]),{status:400});
  assert.throws(()=>composeModelMessages(messages,local,[{...source,url:'https://u:p@example.com/'}]),{status:400});
  assert.throws(()=>composeModelMessages(messages,local,Array(5).fill(source)),{status:400});
  const large=composeModelMessages(messages,{guidance:'a'.repeat(5000),projectContext:'b'.repeat(10000)},[{...source,text:'c'.repeat(10000)}]);
  assert.equal(large.context.truncated,true);
  assert.ok(large.messages.map(x=>x.content).join('').length<4300);
});
