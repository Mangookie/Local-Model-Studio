import test from 'node:test';
import assert from 'node:assert/strict';
import {mediaGenerationSettings} from '../media-generation-settings.mjs';
test('image defaults, supported formats and zero seed remain exact',()=>{
 assert.deepEqual(mediaGenerationSettings({}),{width:512,height:512,seed:undefined,negative:undefined});assert.deepEqual(mediaGenerationSettings({width:384,height:512,seed:0,negative_prompt:'blur'}),{width:384,height:512,seed:0,negative:'blur'});assert.equal(mediaGenerationSettings({width:768,height:512,seed:2147483647}).seed,2147483647);
});
test('unsupported settings fail before costly translation or inference',()=>{
 for(const input of [{width:768,height:768},{width:100},{width:'384'},{seed:-1},{seed:1.5},{seed:2147483648},{seed:'2'},{negative_prompt:[]},{negative_prompt:'x'.repeat(2001)}])assert.throws(()=>mediaGenerationSettings(input),{status:400});
});
test('video honors bounded duration, dimensions, fps and seed rather than silently ignoring them',()=>{
 const v=mediaGenerationSettings({width:192,height:256,duration:4,fps:24,seed:7},true);
 assert.deepEqual(v,{width:192,height:256,seed:7,negative:undefined,duration:4,fps:24,generatedFps:8,generatedFrames:32,frames:96});
 assert.equal(mediaGenerationSettings({},true).frames,8);
 for(const bad of [{width:512,height:768},{duration:11},{duration:1.5},{fps:0},{fps:60}])assert.throws(()=>mediaGenerationSettings(bad,true),{status:400});
});
