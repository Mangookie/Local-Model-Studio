import test from 'node:test';
import assert from 'node:assert/strict';
import {explicitSpeechText} from '../speech-text.mjs';
import {directMediaKind} from '../assistant-router.mjs';
test('literal TTS extracts only explicitly supplied content and skips planner',()=>{for(const text of ['Озвучь: Привет, это тест.','Озвучь «Привет, это тест.»','Прочитай вслух текст: Привет, это тест.']){assert.equal(explicitSpeechText(text),'Привет, это тест.');assert.equal(directMediaKind({mode:'quick',prompt:text}),'speech')}assert.equal(directMediaKind({mode:'deep',prompt:'Озвучь: Привет'}),'speech');assert.equal(directMediaKind({mode:'quick',prompt:'Напиши фразу и озвучь её'}),null);assert.equal(explicitSpeechText('Напиши фразу и озвучь её'),'');assert.equal(directMediaKind({mode:'quick',planOnly:true,prompt:'Озвучь: Привет'}),null)});
