import test from 'node:test';
import assert from 'node:assert/strict';
import {interpolationPlan,interpolationFrameCount,NO_UPSCALE_FILTER} from '../interpolation-settings.mjs';
test('native eight-frame source reaches 24 without pre-duplicating to 12',()=>{
 const plan=interpolationPlan({avg_frame_rate:'8/1'});assert.equal(plan.sampleFps,8);assert.equal(plan.targetFps,24);assert.equal(interpolationFrameCount(8,plan.sampleFps),24);assert.ok(plan.filter.includes(NO_UPSCALE_FILTER));assert.match(plan.filter,/min\(640,iw\)/);
});
test('12 FPS doubles frame count and 20 FPS is sampled within resource budget',()=>{
 assert.equal(interpolationFrameCount(12,interpolationPlan({avg_frame_rate:'12/1'}).sampleFps),24);assert.equal(interpolationPlan({avg_frame_rate:'20/1'}).sampleFps,12);assert.equal(interpolationFrameCount(120,12),240);
});
test('already smooth video is not downgraded and corrupt frame rates are rejected',()=>{
 for(const fps of ['24/1','30/1','24000/1001','0/0','invalid'])assert.throws(()=>interpolationPlan({avg_frame_rate:fps}),{status:400});assert.throws(()=>interpolationFrameCount(1,8),{status:400});assert.equal(interpolationPlan({avg_frame_rate:'0/0',r_frame_rate:'8/1'}).inputFps,8);
});