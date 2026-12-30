import test from 'node:test';import assert from 'node:assert/strict';import '../public/speech-normalization.js';
const {normalize,speakMath}=globalThis.StudioSpeechNormalization;
test('Taylor equation in RU retains derivative, center, enclosing exponent and fraction grouping',()=>{
 const s=normalize(String.raw`Формула Тейлора: $f^{(n)}(a)$, (x-a)^n и $\frac{f^{(n)}(a)}{n!}$.`,'ru');
 assert.match(s,/производная порядка эн функции эф в точке а/);
 assert.match(s,/открывается скобка икс минус а закрывается скобка в степени эн/);
 assert.match(s,/дробь, числитель производная порядка эн функции эф в точке а, знаменатель эн факториал, конец дроби/);
});
test('Plain linked equation and Unicode primes/superscripts',()=>{assert.equal(normalize("Формула: f'(x) = x^2 + 1; f″(a), x³.",'ru'),'Формула: эф штрих от икс равно икс в квадрате плюс 1; эф два штриха от а, икс в кубе.');assert.equal(normalize('f^(n)(a)','en'),'derivative of order n of function f at a')});
test('English fraction, negative power, comparison, and root',()=>{const s=normalize(String.raw`Use $\frac{a+b}{c-d}$, $x^{-2}$, $x\le y$, $\sqrt[3]{x}$.`,'en');assert.match(s,/fraction, numerator a plus b, denominator c minus d, end fraction/);assert.match(s,/x to the power of minus 2/);assert.match(s,/x less than or equal to y/);assert.match(s,/root of degree 3 of x, end root/)});
test('Normal language and dates preserved, no readout of fenced source code',()=>{assert.equal(normalize('Это нормальный текст, well-known API, 12/24/2026 и Windows 11.','ru'),'Это нормальный текст, well-known API, 12/24/2026 и Windows 11.');const input='Пример:\n\x60\x60\x60csharp\nConsole.WriteLine(12345);\n\x60\x60\x60\nПродолжаем.';const s=normalize(input,'ru');assert.match(s,/Фрагмент кода находится в чате/);assert.match(s,/Продолжаем/);assert.doesNotMatch(s,/12345/);assert.equal(normalize('Use Markdown **bold** and [link](https://example.com).','en'),'Use Markdown bold and link.')});
test('Inline code punctuation and auto language',()=>{assert.match(normalize('Метод \x60Console.WriteLine(x);\x60.'),/Console точка Write Line открывается скобка x закрывается скобка/);assert.equal(normalize('English: x-a.'),'English: x minus a.')});
test('Bounded nested equations cannot overflow the runtime',()=>{const s=speakMath('('.repeat(200)+'x'+')'.repeat(200),'en');assert.match(s,/complex formula is in the chat/);assert.equal(typeof normalize(null),'string')});

test('Currency amounts keep their original meaning',()=>{assert.equal(normalize('Цена $5 и $10.','ru'),'Цена $5 и $10.');assert.equal(normalize('The cost is $5 and $10.','en'),'The cost is $5 and $10.')});