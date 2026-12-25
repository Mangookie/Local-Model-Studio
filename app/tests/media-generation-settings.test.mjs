import test from 'node:test';
import assert from 'node:assert/strict';
import {mediaGenerationSettings} from '../media-generation-settings.mjs';
test('image defaults, supported formats and zero seed remain exact',()=>{
 assert.deepEqual(mediaGenerationSettings({}),{width:512,height:512,seed:undefined,negative:undefined});assert.deepEqual(mediaGenerationSettings({width:384,height:512,seed:0,negative_prompt:'blur'}),{width:384,height:512,seed:0,negative:'blur'});assert.equal(mediaGenerationSettings({width:768,height:512,seed:2147483647}).seed,2147483647);
});
test('unsupported settings fail before costly translation or inference',()=>{
 for(const input of [{width:768,height:768},{width:100},{width:'384'},{seed:-1},{seed:1.5},{seed:2147483648},{seed:'2'},{negative_prompt:[]},{negative_prompt:'x'.repeat(2001)}])assert.throws(()=>mediaGenerationSettings(input),{status:400});
});
test('video remains fixed at experimental 256x256 with explicit seed',()=>assert.deepEqual(mediaGenerationSettings({width:512,height:768,seed:7},true),{width:256,height:256,seed:7,negative:undefined}));