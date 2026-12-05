// Conversation message IDs are unique only within a peer.
function mergeHistory(previous = {}, items = []) {
  const next = {...previous};
  for (const item of items) {
    if (!Number.isSafeInteger(item?.peer_id) || !Number.isSafeInteger(item?.conversation_message_id) ||
        !Number.isFinite(item?.date) || item.date < 0) continue;
    const peer = String(item.peer_id);
    next[peer] ??= {};
    next[peer] = {...next[peer], [item.conversation_message_id]: item};
  }
  return next;
}
if (typeof module !== 'undefined') module.exports = {mergeHistory};
