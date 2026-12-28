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
