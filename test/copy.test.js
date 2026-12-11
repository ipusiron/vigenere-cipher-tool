import test from 'node:test';
import assert from 'node:assert/strict';
import { copyToClipboard, clearMainResult, handleKeyInput } from '../js/features/main-tab.js';

function setup(t, writeText, fallback) {
  const elements = new Map();
  const element = (id) => {
    if (!elements.has(id)) {
      const classes = new Set();
      elements.set(id, {
        value: id === 'outputText' ? 'BD' : '', dataset: {},
        classList: { add: (...names) => names.forEach(n => classes.add(n)),
          remove: (...names) => names.forEach(n => classes.delete(n)), contains: n => classes.has(n) },
        focus() {}, select() {}, setSelectionRange(start, end) { this.selection = [start, end]; }, replaceChildren() {}
      });
    }
    return elements.get(id);
  };
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { writeText } } });
  globalThis.document = { getElementById: element, execCommand: fallback, querySelectorAll: () => [] };
  t.mock.method(globalThis, 'setTimeout', () => 1);
  t.mock.method(globalThis, 'clearTimeout', () => {});
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'navigator', previous);
    else delete globalThis.navigator;
    delete globalThis.document;
  });
  return element;
}

for (const failure of ['false', 'throw']) {
  test(`clipboard rejection and fallback ${failure} report failure`, async t => {
    const element = setup(t, async () => { throw new Error('denied'); }, () => {
      if (failure === 'throw') throw new Error('unavailable');
      return false;
    });
    await copyToClipboard();
    assert.equal(element('copyToast').dataset.messageKey, 'main.copyFailed');
    assert.ok(element('copyToast').classList.contains('show'));
    assert.deepEqual(element('outputText').selection, [0, 2]);
  });
}

test('successful clipboard and successful fallback report success', async t => {
  let copied;
  let fallbackCalls = 0;
  const element = setup(t, async value => { copied = value; }, () => { fallbackCalls++; return true; });
  await copyToClipboard();
  assert.equal(copied, 'BD');
  assert.equal(fallbackCalls, 0);
  assert.equal(element('copyToast').dataset.messageKey, 'main.copyToast');
  navigator.clipboard.writeText = async () => { throw new Error('denied'); };
  await copyToClipboard();
  assert.equal(fallbackCalls, 1);
  assert.equal(element('copyToast').dataset.messageKey, 'main.copyToast');
});

for (const outcome of ['resolve', 'reject']) {
  test(`stale clipboard ${outcome} neither copies nor announces a new result`, async t => {
    let settle;
    let fallbackCalls = 0;
    const element = setup(t, () => new Promise((resolve, reject) => {
      settle = outcome === 'resolve' ? resolve : reject;
    }), () => { fallbackCalls++; return true; });
    const pending = copyToClipboard();
    clearMainResult();
    element('outputText').value = 'NEW';
    settle();
    await pending;
    assert.equal(fallbackCalls, 0);
    assert.ok(!element('copyToast').classList.contains('show'));
  });
}

test('key editing counts only ASCII letters before the cursor', t => {
  const element = setup(t, async () => {}, () => true);
  const key = element('key');
  key.value = 'ABßCﬃD';
  key.selectionStart = 2;
  handleKeyInput({ target: key });
  assert.equal(key.value, 'ABCD');
  assert.deepEqual(key.selection, [2, 2]);
});
