// SSE Events Endpoint - Vercel Edge Function
export const config = { runtime: 'edge' };

// 使用 Vercel 的 BroadcastChannel 进行跨 Edge 实例通信
const channel = new BroadcastChannel('chat-messages');

// 内存存储（每个 Edge 实例独立）
let messages = [];
let users = new Map();
const MAX_MESSAGES = 200;

export default async function handler(request) {
  const url = new URL(request.url);
  const userId = url.searchParams.get('userId');
  const nickname = url.searchParams.get('nickname') || '匿名用户';

  if (!userId) {
    return new Response(JSON.stringify({ error: 'Missing userId' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  // 生成用户颜色
  const colors = ['#e17076', '#7bc862', '#6ec9cb', '#65aadd', '#ee7aae', '#faa774', '#a695e7'];
  const avatar = colors[userId.charCodeAt(0) % colors.length];

  // 注册用户
  users.set(userId, { id: userId, nickname, avatar, lastSeen: Date.now() });

  // 设置 SSE 响应
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      // 发送初始消息历史
      const initData = {
        type: 'init',
        messages: messages.slice(-50),
        user: { id: userId, nickname, avatar }
      };
      controller.enqueue(encoder.encode(`data: ${JSON.stringify(initData)}\n\n`));

      // 监听广播消息
      const messageHandler = (event) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event.data)}\n\n`));
        } catch (e) {
          // 连接已关闭
        }
      };

      channel.addEventListener('message', messageHandler);

      // 心跳保活
      const heartbeat = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(': heartbeat\n\n'));
          users.set(userId, { ...users.get(userId), lastSeen: Date.now() });
        } catch (e) {
          clearInterval(heartbeat);
          channel.removeEventListener('message', messageHandler);
          users.delete(userId);
        }
      }, 30000);

      // 清理函数
      request.signal.addEventListener('abort', () => {
        clearInterval(heartbeat);
        channel.removeEventListener('message', messageHandler);
        users.delete(userId);
        // 广播用户离开
        channel.postMessage({
          type: 'user_left',
          userId,
          nickname,
          timestamp: Date.now()
        });
      });
    }
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*'
    }
  });
}

// 导出消息处理函数供其他 API 使用
export function addMessage(msg) {
  messages.push(msg);
  if (messages.length > MAX_MESSAGES) {
    messages = messages.slice(-MAX_MESSAGES);
  }
  channel.postMessage({ type: 'message', data: msg });
  return msg;
}

export function getMessages() {
  return messages;
}

export function getUsers() {
  return Array.from(users.values());
}
