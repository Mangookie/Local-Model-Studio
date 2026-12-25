import test from 'node:test';
import assert from 'node:assert/strict';
import {upscalePlan} from '../upscale-settings.mjs';
test('photographic x4plus always uses native tiles; 2x resamples finished image',()=>{assert.deepEqual(upscalePlan(2),{scale:2,nativeScale:4,resizeFilter:'scale=iw/2:ih/2:flags=lanczos'});assert.deepEqual(upscalePlan(4),{scale:4,nativeScale:4,resizeFilter:null});assert.equal(upscalePlan().nativeScale,4)});
