// ============ 全局状态 ============
const state = {
  user: null,
  eventSource: null,
  messages: [],
  onlineUsers: [],
  lastDate: ''
};

// ============ DOM 元素 ============
const $ = (sel) => document.querySelector(sel);
const dom = {
  loginPage: $('#login-page'),
  app: $('#app'),
  nicknameInput: $('#nickname-input'),
  loginBtn: $('#login-btn'),
  chatList: $('#chat-list'),
  emptyChat: $('#empty-chat'),
  chatHeader: $('#chat-header'),
  headerAvatar: $('#header-avatar'),
  headerName: $('#header-name'),
  headerStatus: $('#header-status'),
  messagesContainer: $('#messages-container'),
  inputArea: $('#input-area'),
  messageInput: $('#message-input'),
  sendBtn: $('#send-btn'),
  attachBtn: $('#attach-btn'),
  imageBtn: $('#image-btn'),
  fileInput: $('#file-input'),
  imageInput: $('#image-input'),
  imagePreview: $('#image-preview'),
  previewImage: $('#preview-image'),
  closePreview: $('#close-preview'),
  onlinePanel: $('#online-panel'),
  onlineUsersList: $('#online-users-list'),
  toggleOnline: $('#toggle-online'),
  searchInput: $('#search-input'),
  dragOverlay: $('#drag-overlay'),
  sidebar: $('#sidebar')
};

// ============ 工具函数 ============
function formatTime(ts) {
  return new Date(ts).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
}

function formatDate(ts) {
  const d = new Date(ts);
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return '今天';
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return '昨天';
  return d.toLocaleDateString('zh-CN', { month: 'long', day: 'numeric' });
}

function formatFileSize(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

function getFileIcon(file) {
  if (file.type === 'image') return { icon: '🖼️', cls: 'image' };
  return { icon: '📄', cls: 'document' };
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function linkify(text) {
  const escaped = escapeHtml(text);
  const urlRegex = /(https?:\/\/[^\s<]+)/g;
  return escaped.replace(urlRegex, '<a href="$1" target="_blank" rel="noopener">$1</a>');
}

function getInitial(nickname) {
  return nickname ? nickname.charAt(0).toUpperCase() : '?';
}

function generateUserId() {
  return 'user_' + Math.random().toString(36).substr(2, 9) + Date.now().toString(36);
}

// ============ 登录 ============
dom.nicknameInput.addEventListener('input', () => {
  dom.loginBtn.disabled = dom.nicknameInput.value.trim().length === 0;
});

dom.nicknameInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && dom.nicknameInput.value.trim()) {
    doLogin();
  }
});

dom.loginBtn.addEventListener('click', doLogin);

function doLogin() {
  const nickname = dom.nicknameInput.value.trim();
  if (!nickname) return;

  const userId = generateUserId();
  const colors = ['#e17076', '#7bc862', '#6ec9cb', '#65aadd', '#ee7aae', '#faa774', '#a695e7'];
  const avatar = colors[userId.charCodeAt(0) % colors.length];

  state.user = { id: userId, nickname, avatar };

  // 注册用户
  fetch('/api/users', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(state.user)
  });

  // 连接 SSE
  connectSSE();

  // 显示聊天界面
  dom.loginPage.style.display = 'none';
  dom.app.style.display = 'block';
  openChat();
}

// ============ SSE 连接 ============
function connectSSE() {
  const url = `/api/events?userId=${encodeURIComponent(state.user.id)}&nickname=${encodeURIComponent(state.user.nickname)}`;

  state.eventSource = new EventSource(url);

  state.eventSource.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data);

      if (data.type === 'init') {
        state.messages = data.messages || [];
        if (data.user) {
          state.user.avatar = data.user.avatar;
        }
        renderMessages();
      } else if (data.type === 'message') {
        state.messages.push(data.data);
        appendMessage(data.data);
        scrollToBottom();
        updateChatList();
      } else if (data.type === 'user_joined') {
        addOnlineUser(data.user);
      } else if (data.type === 'user_left') {
        removeOnlineUser(data.userId);
      }
    } catch (e) {
      console.error('SSE parse error:', e);
    }
  };

  state.eventSource.onerror = (error) => {
    console.error('SSE error:', error);
    // 重连
    setTimeout(() => {
      if (state.user) {
        connectSSE();
      }
    }, 3000);
  };
}

// ============ 打开聊天 ============
function openChat() {
  dom.emptyChat.style.display = 'none';
  dom.chatHeader.style.display = 'flex';
  dom.messagesContainer.style.display = 'flex';
  dom.inputArea.style.display = 'block';

  dom.headerAvatar.style.background = '#5288c1';
  dom.headerAvatar.textContent = '💬';
  dom.headerName.textContent = '💬 通用聊天室';
  dom.headerStatus.textContent = '群聊';

  renderMessages();
  dom.messageInput.focus();
}

// ============ 消息渲染 ============
function renderMessages() {
  dom.messagesContainer.innerHTML = '';
  state.lastDate = '';

  state.messages.forEach(msg => {
    appendMessageDOM(msg, false);
  });

  scrollToBottom();
}

function appendMessage(msg) {
  appendMessageDOM(msg, true);
}

function appendMessageDOM(msg, animate = true) {
  const dateStr = formatDate(msg.timestamp);
  if (dateStr !== state.lastDate) {
    state.lastDate = dateStr;
    const sep = document.createElement('div');
    sep.className = 'message-date-separator';
    sep.innerHTML = `<span>${dateStr}</span>`;
    dom.messagesContainer.appendChild(sep);
  }

  if (msg.type === 'system') {
    const el = document.createElement('div');
    el.className = 'system-message';
    el.innerHTML = `<span>${escapeHtml(msg.text)}</span>`;
    dom.messagesContainer.appendChild(el);
    return;
  }

  const isOutgoing = msg.userId === state.user.id;
  const wrapper = document.createElement('div');
  wrapper.className = `message-wrapper ${isOutgoing ? 'outgoing' : 'incoming'}`;

  if (animate) {
    wrapper.style.opacity = '0';
    wrapper.style.transform = isOutgoing ? 'translateX(20px)' : 'translateX(-20px)';
    wrapper.style.transition = 'all 0.2s ease';
    requestAnimationFrame(() => {
      wrapper.style.opacity = '1';
      wrapper.style.transform = 'translateX(0)';
    });
  }

  let contentHtml = '';

  if (!isOutgoing) {
    contentHtml += `<div class="sender-name">${escapeHtml(msg.nickname)}</div>`;
  }

  if (msg.file) {
    if (msg.file.type === 'image') {
      contentHtml += `
        <div class="message-image" onclick="previewImage('${msg.file.url}')">
          <img src="${msg.file.url}" alt="${escapeHtml(msg.file.name)}" loading="lazy">
        </div>
      `;
    } else {
      const fi = getFileIcon(msg.file);
      contentHtml += `
        <div class="message-file" onclick="downloadFile('${msg.file.url}', '${escapeHtml(msg.file.name)}')">
          <div class="file-icon ${fi.cls}">${fi.icon}</div>
          <div class="file-info">
            <div class="file-name">${escapeHtml(msg.file.name)}</div>
            <div class="file-size">${formatFileSize(msg.file.size)}</div>
          </div>
        </div>
      `;
    }
  }

  if (msg.text) {
    contentHtml += `<div class="message-text">${linkify(msg.text)}</div>`;
  }

  wrapper.innerHTML = `
    <div class="message-bubble">
      ${contentHtml}
      <div class="message-meta">
        <span class="message-time">${formatTime(msg.timestamp)}</span>
        ${isOutgoing ? '<span class="message-status">✓✓</span>' : ''}
      </div>
    </div>
  `;

  dom.messagesContainer.appendChild(wrapper);
}

function scrollToBottom() {
  requestAnimationFrame(() => {
    dom.messagesContainer.scrollTop = dom.messagesContainer.scrollHeight;
  });
}

// ============ 发送消息 ============
function sendMessage(text, file = null) {
  if (!state.user || (!text.trim() && !file)) return;

  fetch('/api/message', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      userId: state.user.id,
      nickname: state.user.nickname,
      avatar: state.user.avatar,
      text: text.trim(),
      file: file
    })
  });

  dom.messageInput.value = '';
  dom.messageInput.style.height = 'auto';
  dom.sendBtn.disabled = true;
}

dom.messageInput.addEventListener('input', () => {
  dom.messageInput.style.height = 'auto';
  dom.messageInput.style.height = Math.min(dom.messageInput.scrollHeight, 200) + 'px';
  dom.sendBtn.disabled = dom.messageInput.value.trim().length === 0;
});

dom.messageInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendMessage(dom.messageInput.value);
  }
});

dom.sendBtn.addEventListener('click', () => {
  sendMessage(dom.messageInput.value);
});

// ============ 文件上传 ============
dom.attachBtn.addEventListener('click', () => dom.fileInput.click());
dom.imageBtn.addEventListener('click', () => dom.imageInput.click());

async function uploadFiles(files) {
  if (!files.length) return;

  for (const file of files) {
    const formData = new FormData();
    formData.append('file', file);

    try {
      const res = await fetch('/api/upload', {
        method: 'POST',
        body: formData
      });
      const data = await res.json();

      if (data.url) {
        sendMessage('', {
          url: data.url,
          name: data.name,
          size: data.size,
          mimetype: data.mimetype,
          type: data.type
        });
      }
    } catch (err) {
      console.error('上传失败:', err);
      alert('文件上传失败');
    }
  }
}

dom.fileInput.addEventListener('change', (e) => {
  uploadFiles(e.target.files);
  e.target.value = '';
});

dom.imageInput.addEventListener('change', (e) => {
  uploadFiles(e.target.files);
  e.target.value = '';
});

// ============ 拖拽上传 ============
let dragCounter = 0;

document.addEventListener('dragenter', (e) => {
  e.preventDefault();
  dragCounter++;
  dom.dragOverlay.classList.add('active');
});

document.addEventListener('dragleave', (e) => {
  e.preventDefault();
  dragCounter--;
  if (dragCounter === 0) {
    dom.dragOverlay.classList.remove('active');
  }
});

document.addEventListener('dragover', (e) => e.preventDefault());

document.addEventListener('drop', (e) => {
  e.preventDefault();
  dragCounter = 0;
  dom.dragOverlay.classList.remove('active');
  if (e.dataTransfer.files.length) {
    uploadFiles(e.dataTransfer.files);
  }
});

// ============ 图片预览 ============
window.previewImage = function(url) {
  dom.previewImage.src = url;
  dom.imagePreview.classList.add('active');
};

window.downloadFile = function(url, name) {
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
};

dom.closePreview.addEventListener('click', () => {
  dom.imagePreview.classList.remove('active');
});

dom.imagePreview.addEventListener('click', (e) => {
  if (e.target === dom.imagePreview) {
    dom.imagePreview.classList.remove('active');
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    dom.imagePreview.classList.remove('active');
  }
});

// ============ 在线用户 ============
dom.toggleOnline.addEventListener('click', (e) => {
  e.stopPropagation();
  dom.onlinePanel.classList.toggle('active');
  if (dom.onlinePanel.classList.contains('active')) {
    fetchOnlineUsers();
  }
});

document.addEventListener('click', (e) => {
  if (!dom.onlinePanel.contains(e.target) && e.target !== dom.toggleOnline) {
    dom.onlinePanel.classList.remove('active');
  }
});

async function fetchOnlineUsers() {
  try {
    const res = await fetch('/api/users');
    const users = await res.json();
    state.onlineUsers = users;
    renderOnlinePanel();
    dom.headerStatus.textContent = `${users.length} 人在线`;
  } catch (e) {
    console.error('获取在线用户失败:', e);
  }
}

function addOnlineUser(user) {
  if (!state.onlineUsers.some(u => u.id === user.id)) {
    state.onlineUsers.push(user);
    renderOnlinePanel();
    dom.headerStatus.textContent = `${state.onlineUsers.length} 人在线`;
  }
}

function removeOnlineUser(userId) {
  state.onlineUsers = state.onlineUsers.filter(u => u.id !== userId);
  renderOnlinePanel();
  dom.headerStatus.textContent = `${state.onlineUsers.length} 人在线`;
}

function renderOnlinePanel() {
  dom.onlineUsersList.innerHTML = '';
  state.onlineUsers.forEach(user => {
    if (user.id === state.user.id) return;
    const item = document.createElement('div');
    item.className = 'user-item';
    item.innerHTML = `
      <div class="avatar" style="background:${user.avatar}">
        ${getInitial(user.nickname)}
        <div class="online-dot"></div>
      </div>
      <div class="user-name">${escapeHtml(user.nickname)}</div>
    `;
    dom.onlineUsersList.appendChild(item);
  });
}

// ============ 聊天列表 ============
function updateChatList() {
  const lastMsg = state.messages.length > 0 ? state.messages[state.messages.length - 1] : null;

  dom.chatList.innerHTML = `
    <div class="chat-item active">
      <div class="avatar" style="background:#5288c1">💬</div>
      <div class="chat-info">
        <div class="chat-top">
          <div class="chat-name">💬 通用聊天室</div>
          <div class="chat-time">${lastMsg ? formatTime(lastMsg.timestamp) : ''}</div>
        </div>
        <div class="chat-preview">${lastMsg ? escapeHtml(lastMsg.text || (lastMsg.file ? `📎 ${lastMsg.file.name}` : '')) : '暂无消息'}</div>
      </div>
    </div>
  `;
}

// 定期获取在线用户
setInterval(() => {
  if (state.user) {
    fetchOnlineUsers();
  }
}, 30000);

// 粘贴图片
dom.messageInput.addEventListener('paste', (e) => {
  const items = e.clipboardData.items;
  for (let item of items) {
    if (item.type.startsWith('image/')) {
      e.preventDefault();
      const file = item.getAsFile();
      if (file) {
        uploadFiles([file]);
      }
      break;
    }
  }
});
