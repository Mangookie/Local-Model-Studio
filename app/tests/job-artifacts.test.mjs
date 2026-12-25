import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {jobArtifactNames} from '../job-artifacts.mjs';
test('artifact deletion derives only exact parent and completed media child receipts',()=>{const id=randomUUID(),child=randomUUID(),other=randomUUID();const results=jobArtifactNames({id,kind:'workflow',result:{steps:[{task:'speech',state:'done',result:{file:child+'.wav'}},{task:'image',state:'done',result:{file:'../'+other+'.png'}},{task:'chat',state:'done',result:{file:other+'.wav'}},{task:'video',state:'failed',result:{file:other+'.mp4'}},{task:'speech',state:'done',result:{file:other+'-input.wav'}}]}});assert.deepEqual(results,[id+'.png',id+'.wav',id+'.txt',id+'.mp4',child+'.wav']);assert.deepEqual(jobArtifactNames({id:'../file'}),[])});
