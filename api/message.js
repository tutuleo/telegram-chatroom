// Message API - 发送消息
export const config = { runtime: 'edge' };

const channel = new BroadcastChannel('chat-messages');

// 内存存储（与 events.js 共享同一内存空间）
let messages = [];
const MAX_MESSAGES = 200;

export default async function handler(request) {
  // CORS 预检
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type'
      }
    });
  }

  if (request.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  try {
    const body = await request.json();
    const { userId, nickname, avatar, text, file } = body;

    if (!userId || !nickname) {
      return new Response(JSON.stringify({ error: 'Missing required fields' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const message = {
      id: crypto.randomUUID(),
      userId,
      nickname,
      avatar: avatar || '#5288c1',
      text: text || '',
      file: file || null,
      timestamp: Date.now(),
      type: file ? file.type : 'text'
    };

    // 添加到内存
    messages.push(message);
    if (messages.length > MAX_MESSAGES) {
      messages = messages.slice(-MAX_MESSAGES);
    }

    // 广播给所有连接的客户端
    channel.postMessage({ type: 'message', data: message });

    return new Response(JSON.stringify({ success: true, message }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*'
      }
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}
