// Use only the active peer's text; never serialize raw VK payloads or attachments.
function buildGenerationRequest(cache, peer, intention, style) {
  const request = {peer, intention, style, context: ''};
  const messages = Object.values(cache[peer] ?? {})
    .filter(item => String(item.peer_id) === String(peer) && typeof item.text === 'string' && item.text.trim())
    .sort((a, b) => b.date - a.date || b.conversation_message_id - a.conversation_message_id);
  // VK marks messages sent by the signed-in account with out=1. Never infer
  // the owner from an arbitrary participant or the conversation peer.
  const owners = new Set(Object.values(cache[peer] ?? {})
    .filter(item => String(item.peer_id) === String(peer) && item.out === 1 &&
      Number.isSafeInteger(item.from_id) && item.from_id > 0)
    .map(item => String(item.from_id)));
  if (owners.size === 1) request.ownerVkId = [...owners][0];
  const selected = [];
  for (const item of messages) {
    const message = {author: String(item.from_id) === String(peer) ? 'companion' : 'user',
      date: item.date, text: item.text};
    const context = JSON.stringify([message, ...selected]);
    if (context.length > 4000 || new TextEncoder().encode(JSON.stringify({...request, context})).length > 16000) break;
    selected.unshift(message);
    request.context = context;
  }
  return request;
}
if (typeof module !== 'undefined') module.exports = {buildGenerationRequest};
