const {test} = require('node:test');
const assert = require('node:assert/strict');
const {mergeHistory} = require('../src/extension/history-cache.js');
test('overlapping pages update unique messages and isolate peers', () => {
  const item = {peer_id: 1, conversation_message_id: 2, date: 1700000000, text: 'sample'};
  const previous = mergeHistory({}, [item]);
  const next = mergeHistory(previous, [item, {...item, text: 'edited'}, {...item, peer_id: 3}, {...item, conversation_message_id: 1, date: 1600000000}]);
  assert.equal(Object.keys(next[1]).length, 2);
  assert.equal(next[1][2].text, 'edited');
  assert.equal(previous[1][2].text, 'sample');
  assert.equal(Object.keys(next[3]).length, 1);
  assert.equal(Math.min(...Object.values(next[1]).map(x => x.date)), 1600000000);
});
test('malformed messages are ignored', () => {
  assert.deepEqual(mergeHistory({}, [null, {}, {peer_id: 1, date: 1}]), {});
});
