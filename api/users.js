// Users API - 获取在线用户列表
export const config = { runtime: 'edge' };

// 内存存储
let users = new Map();

// 监听用户加入/离开
const channel = new BroadcastChannel('chat-messages');
channel.addEventListener('message', (event) => {
  const data = event.data;
  if (data.type === 'user_joined' && data.user) {
    users.set(data.user.id, data.user);
  } else if (data.type === 'user_left' && data.userId) {
    users.delete(data.userId);
  }
});

export default async function handler(request) {
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type'
      }
    });
  }

  const url = new URL(request.url);

  if (request.method === 'POST') {
    // 注册/更新用户
    try {
      const body = await request.json();
      const { userId, nickname, avatar } = body;

      if (!userId || !nickname) {
        return new Response(JSON.stringify({ error: 'Missing fields' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' }
        });
      }

      const user = { id: userId, nickname, avatar: avatar || '#5288c1', lastSeen: Date.now() };
      users.set(userId, user);

      // 广播用户加入
      channel.postMessage({ type: 'user_joined', user });

      return new Response(JSON.stringify({ success: true, user }), {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
      });
    } catch (error) {
      return new Response(JSON.stringify({ error: error.message }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' }
      });
    }
  }

  // GET - 返回在线用户
  const now = Date.now();
  const onlineUsers = Array.from(users.values())
    .filter(u => now - u.lastSeen < 60000) // 60秒内活跃
    .map(u => ({ id: u.id, nickname: u.nickname, avatar: u.avatar }));

  return new Response(JSON.stringify(onlineUsers), {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-cache'
    }
  });
}
