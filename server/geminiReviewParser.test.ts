import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHinglishSystemInstruction,
  parseReviewAssistantJson,
} from './geminiReviewParser.ts';

test('parseReviewAssistantJson parses clean JSON and markdown-fenced JSON responses', () => {
  const sample = {
    reply: 'Ekdum fresh 5 Hinglish review options ready hain!',
    reviews: [
      {
        title: 'Ekdum Mast',
        tone: 'Warm',
        text: 'Yahan ki service aur quality ekdum lajawab hai. Staff bahut polite hai aur vibe dil khush kar deti hai!',
      },
      {
        title: 'Paisa Vasool',
        tone: 'Crisp',
        text: 'Full paisa vasool experience raha doston ke saath. Har kisi ko ek baar zaroor visit karna chahiye!',
      },
    ],
  };

  const plainParsed = parseReviewAssistantJson(JSON.stringify(sample));
  assert.equal(plainParsed.reply, sample.reply);
  assert.equal(plainParsed.reviews.length, 2);
  assert.equal(plainParsed.reviews[0].title, 'Ekdum Mast');

  const fencedParsed = parseReviewAssistantJson(`\`\`\`json\n${JSON.stringify(sample, null, 2)}\n\`\`\``);
  assert.equal(fencedParsed.reply, sample.reply);
  assert.equal(fencedParsed.reviews.length, 2);

  const wrappedParsed = parseReviewAssistantJson(`Here is the JSON:\n${JSON.stringify(sample)}\nHope this helps!`);
  assert.equal(wrappedParsed.reviews.length, 2);
});

test('parseReviewAssistantJson rejects empty or invalid payloads cleanly', () => {
  assert.throws(() => parseReviewAssistantJson(''), /Empty model response/i);
  assert.throws(() => parseReviewAssistantJson('{"reply": "truncated'), SyntaxError);
  assert.throws(() => parseReviewAssistantJson('[]'), /JSON object/i);
});

test('buildHinglishSystemInstruction enforces target business focus, Hinglish, and anti-platform rules', () => {
  const namedInstruction = buildHinglishSystemInstruction('Chai Point');
  assert.match(namedInstruction, /Hinglish/i);
  assert.match(namedInstruction, /Roman/i);
  assert.match(namedInstruction, /NEVER repeat/i);
  assert.match(namedInstruction, /Chai Point/);
  assert.match(namedInstruction, /NEVER write reviews about RaxQR Studio/i);

  const genericInstruction = buildHinglishSystemInstruction('');
  assert.doesNotMatch(genericInstruction, /for ""/);
  assert.match(genericInstruction, /NEVER write reviews about RaxQR Studio/i);
});
