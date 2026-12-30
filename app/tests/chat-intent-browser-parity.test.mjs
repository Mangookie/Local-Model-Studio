import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import {explicitMediaIntent} from '../media-intent.mjs';
test('browser media route agrees with server and does not mistake explanations or quotes for requests',async()=>{
 const context={window:{}};vm.runInNewContext((await fs.readFile(new URL('../public/app.js',import.meta.url),'utf8')).split('/* BEGIN CHAT INTENT */')[1].split('/* END CHAT INTENT */')[0],context);
 const route=context.window.StudioChatIntent;
 for(const p of ['Хочу, чтобы ты сделал фото кота','Сделай видео природы','Нарисуй лису','А теперь сделай фото кота','Озвучь: Привет','Перепиши текст с фотографии','Улучши качество фотографии','Расшифруй аудио','Сделай фото чётче','Как создать картинку?','Объясни, как рисовать изображение','Не создавай картинку','Создай промпт для картинки','Напиши строку «создай картинку»','Нарисуй график y=x^2'])assert.equal(route.explicitMediaIntent(p),explicitMediaIntent(p),p);
  for(const p of ['Создай изображение: график на стене. Стиль: Акварель','Озвучь: (голос: Бая) Привет!','Создай видео: движение камеры','Улучши фото (4×):','Распознай текст на фото:','Распознай речь (язык: en):','Сделай видео плавнее:'])assert.equal(route.explicitMediaIntent(p),explicitMediaIntent(p),p);
 assert.equal(route.chartIntent('Сделай график зависимости'),true);
 assert.equal(route.chartIntent('Построй график функции y=x^2'),true);
 assert.equal(route.chartIntent('Не строй график'),false);
 assert.equal(route.autoMediaIntent('Напиши короткий текст, затем создай фото кота'),'image');
 assert.equal(route.autoMediaIntent('Объясни, как сделать фото, потом создай фото'),null);
});

test('natural narrated video requests automatically need a multi-stage workflow without rewriting literal speech',async()=>{
 const context={window:{}};
 vm.runInNewContext((await fs.readFile(new URL('../public/app.js',import.meta.url),'utf8')).split('/* BEGIN CHAT INTENT */')[1].split('/* END CHAT INTENT */')[0],context);
 vm.runInNewContext(await fs.readFile(new URL('../public/media-markers.js',import.meta.url),'utf8'),context);
 const route=context.window.StudioChatIntent;
 const marker=context.window.StudioMediaMarkers;
 for(const p of [
  'Создай ролик 6 секунд, используй Байю для озвучки и DreamShaper для видео',
  'Сделай короткий ролик с озвучкой голосом Бая.',
  'Создай 6-секундный ролик про астрономию и озвучь текст: «Загорается ядро».',
  'Создай видео: туман над озером. Озвучь: (голос: baya) «Доброе утро».',
  'Напиши сценарий, затем сгенерируй видео и озвучь его.',
  'Could you create a 6-second video with voiceover using DreamShaper?',
  'Собери видеоролик со звуковой дорожкой.',
  'Создай видео 4 секунды, потом создай изображение 384×512.'
 ]){assert.equal(route.autoVideoWorkflow(p),true,p);assert.equal(marker.detectIntent(p),null,p);}
 for(const p of [
  'Как создать ролик с озвучкой?', 'Объясни, как создавать ролики со звуком.',
  'Не создавай ролик с озвучкой.', 'Создай промпт для ролика с озвучкой.',
  'Напиши строку «создай видео и озвучь его».',
  'Озвучь: создай ролик и озвучь его.', 'Озвучь: (голос: Бая) Видео.',
  'Создай видео 5 секунд без озвучки.', 'Создай видео, не озвучивай.', 'Create a video without any voiceover.', 'Создай видео: летний лес.',
  'Создай изображение для видеоролика с озвучкой.',
  'Создай озвучку для видео.', 'Сделай видео плавнее.'
 ])assert.equal(route.autoVideoWorkflow(p),false,p);
 assert.equal(marker.detectIntent('Создай видео: летний лес.'),'video');
});
