const editor = document.getElementById('editor');
const roomChip = document.getElementById('room-chip');
const charCountEl = document.getElementById('char-count');
const copyBtn = document.getElementById('copy-link');
const snackbar = document.getElementById('snackbar');

const params = new URLSearchParams(window.location.search);
let roomId = params.get('room');

if (!roomId) {
  roomId = crypto.randomUUID().slice(0, 8);
  params.set('room', roomId);
  window.history.replaceState({}, '', `${window.location.pathname}?${params.toString()}`);
}

roomChip.textContent = `Room · ${roomId}`;

const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
const wsUrl = `${wsProtocol}//${window.location.host}/?room=${encodeURIComponent(roomId)}`;
const socket = new WebSocket(wsUrl);

let isSynced = false;
let isApplyingRemote = false;
let debounceTimer = null;
let snackbarTimer = null;

function updateCharCount() {
  const len = editor.value.length;
  charCountEl.textContent = `${len} ${len === 1 ? 'char' : 'chars'}`;
}

function showSnackbar(message) {
  snackbar.textContent = message;
  snackbar.classList.add('show');
  clearTimeout(snackbarTimer);
  snackbarTimer = setTimeout(() => {
    snackbar.classList.remove('show');
  }, 2400);
}

function applyRemoteContent(nextContent) {
  if (editor.value === nextContent) return;

  const start = editor.selectionStart;
  const end = editor.selectionEnd;

  isApplyingRemote = true;
  editor.value = nextContent;
  editor.selectionStart = Math.min(start, editor.value.length);
  editor.selectionEnd = Math.min(end, editor.value.length);
  isApplyingRemote = false;
  updateCharCount();
}

async function sendAsyncEdit(content) {
  if (socket.readyState !== WebSocket.OPEN || !isSynced) return;

  socket.send(JSON.stringify({
    type: 'async-edit',
    content,
  }));
}

socket.addEventListener('close', () => {
  isSynced = false;
});

socket.addEventListener('message', (event) => {
  const msg = JSON.parse(event.data);

  if (msg.type === 'sync' && typeof msg.content === 'string') {
    applyRemoteContent(msg.content);
    isSynced = true;
  } else if (msg.type === 'async-edit' && typeof msg.content === 'string') {
    applyRemoteContent(msg.content);
  }
});

editor.addEventListener('input', () => {
  updateCharCount();
  if (isApplyingRemote || !isSynced) return;

  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    sendAsyncEdit(editor.value);
  }, 80);
});

editor.addEventListener('keydown', (e) => {
  if (e.key === 'Tab') {
    e.preventDefault();
    const start = editor.selectionStart;
    const end = editor.selectionEnd;
    editor.value = `${editor.value.slice(0, start)}  ${editor.value.slice(end)}`;
    editor.selectionStart = editor.selectionEnd = start + 2;
    editor.dispatchEvent(new Event('input'));
  }
});

copyBtn.addEventListener('click', async () => {
  const shareUrl = window.location.href;

  if (navigator.share) {
    try {
      await navigator.share({
        title: `CodeSync · Room ${roomId}`,
        url: shareUrl,
      });
      return;
    } catch {
    }
  }

  try {
    await navigator.clipboard.writeText(shareUrl);
    showSnackbar('Share link copied to clipboard');
  } catch {
    showSnackbar('Unable to copy link');
  }
});