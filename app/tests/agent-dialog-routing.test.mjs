import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveAgentProject,agentDialogMessages,agentIdentityQuestion,briefAgentCall} from '../agent-dialog-routing.mjs';
const projects=[{id:'math',name:'Математика'},{id:'code',name:'Glaze Shell'},{id:'math2',name:'Математика 2'}];
test('explicit natural project speech, inflection, normal question, manual override and clear',()=>{
 assert.equal(resolveAgentProject('Переключись на проект Математику',projects).projectId,'math');
 assert.equal(resolveAgentProject('Работаем над Математикой',projects).switchOnly,true);
 assert.equal(resolveAgentProject('Открой проект Математика 2',projects).projectId,'math2');
 assert.equal(resolveAgentProject('Открой проект Математика и объясни пример',projects).switchOnly,false);
 assert.equal(resolveAgentProject('Математика интересная наука',projects).projectId,'');
 assert.equal(resolveAgentProject('В этом проекте какие задачи?',projects,{currentId:'code'}).projectId,'code');
 assert.equal(resolveAgentProject('Без проекта ответь на вопрос',projects,{currentId:'code'}).projectId,'');
 assert.equal(resolveAgentProject('Открой проект Glaze Shell',projects).projectId,'code');
 assert.equal(resolveAgentProject('Открой проект Математика и Glaze Shell',projects).kind,'clarify');
 assert.equal(resolveAgentProject('Открой проект Математика',projects.concat({id:'other',name:'Математика'})).kind,'clarify');
 assert.equal(resolveAgentProject('Перейдем к проекту нет такого',projects).kind,'clarify');
 assert.equal(resolveAgentProject('Любой вопрос',projects,{override:'code'}).projectId,'code');
 assert.equal(resolveAgentProject('Любой вопрос',projects,{override:'missing'}).kind,'clarify');
});
test('bounded same-project context, no cross-scope or archived images',()=>{
 const history=[{role:'user',content:'other secret',projectId:'code',turnId:'o'},{role:'assistant',content:'other answer',projectId:'code',turnId:'o',status:'done'}, {role:'user',content:'first',projectId:'math',turnId:'a',images:['private']},{role:'assistant',content:'reply',projectId:'math',turnId:'a',status:'done'}, {role:'user',content:'failed request',projectId:'math',turnId:'b'},{role:'assistant',content:'failure',projectId:'math',turnId:'b',status:'error'}];
 const r=agentDialogMessages(history,'math',{content:'latest',image:'frame',maxMessages:8,maxChars:2000});
 assert.deepEqual(r.messages.slice(1).map(m=>m.content),['first','reply','latest']);assert.deepEqual(r.messages.at(-1).images,['frame']);assert.match(r.messages[0].content,/приложен кадр/);assert.doesNotMatch(r.messages[0].content,/попроси пользователя явно подключить/);assert.ok(!r.messages[1].images);assert.ok(!JSON.stringify(r).includes('other secret'));assert.ok(!JSON.stringify(r).includes('failed request'));
});

test('standalone name lookup and brief calls never intercept compound or detailed requests',()=>{
 assert.equal(agentIdentityQuestion('Привет, как тебя зовут?'),true);
 assert.equal(agentIdentityQuestion('Как тебя зовут и что на экране?'),false);
 assert.equal(agentIdentityQuestion('What is your name?'),true);
 assert.equal(briefAgentCall('Привет, что видишь?'),true);
 assert.equal(briefAgentCall('Объясни подробно код на экране'),false);
 const context=agentDialogMessages([], '', {content:'Привет',personaName:'Исполнитель',voiceBrief:true});assert.match(context.messages[0].content,/Исполнитель/);assert.match(context.messages[0].content,/голосовой разговор/);
});