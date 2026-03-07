import { FastifyPluginAsync } from 'fastify';

const WEB_APP_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Bank Voice Agent</title>
    <style>
      :root {
        --bg: #0b1020;
        --panel: #121a35;
        --line: #26345f;
        --text: #f1f5ff;
        --subtle: #a9b4d6;
        --accent: #66cc99;
      }

      body {
        margin: 0;
        min-height: 100vh;
        font-family: 'Segoe UI', Arial, sans-serif;
        background: radial-gradient(circle at top, #18254a, var(--bg));
        color: var(--text);
        display: grid;
        place-items: center;
        padding: 20px;
      }

      .container {
        width: min(760px, 100%);
        background: color-mix(in oklab, var(--panel), black 20%);
        border: 1px solid var(--line);
        border-radius: 16px;
        padding: 24px;
        box-shadow: 0 14px 40px rgba(0, 0, 0, 0.35);
      }

      h1 {
        margin: 0 0 14px;
        font-size: 24px;
        letter-spacing: 0.4px;
      }

      .row {
        display: flex;
        gap: 12px;
        margin: 12px 0;
        flex-wrap: wrap;
      }

      button {
        border: none;
        border-radius: 999px;
        padding: 10px 16px;
        cursor: pointer;
        font-weight: 600;
      }

      #startBtn { background: var(--accent); color: #082416; }
      #stopBtn { background: #f4c542; color: #4a3200; }
      button:disabled { opacity: 0.5; cursor: not-allowed; }

      .status {
        min-height: 28px;
        color: var(--subtle);
        font-size: 14px;
      }

      .panel {
        background: #0b1330;
        border: 1px solid #1f2c58;
        border-radius: 12px;
        padding: 12px;
        min-height: 320px;
        overflow: auto;
      }

      .msg {
        margin: 8px 0;
        padding: 10px 12px;
        border-radius: 10px;
      }

      .user {
        background: #1f335e;
        border: 1px solid #355099;
      }

      .agent {
        background: #19324d;
        border: 1px solid #2f5985;
      }

      .meta {
        color: #7b8fc7;
        font-size: 12px;
      }
    </style>
  </head>
  <body>
    <main class="container">
      <h1>Bank Voice Agent (Web)</h1>
      <p>Use your mic and the assistant will use the same backend logic as /voice/turn.</p>
      <div class="row">
        <button id="startBtn">Start listening</button>
        <button id="stopBtn" disabled>Stop listening</button>
        <button id="clearBtn">Clear chat</button>
      </div>
      <div class="status" id="status">Initializing microphone...</div>
      <div class="status" id="debug" style="font-size: 12px; color: #8ea0d9; min-height: 36px;"></div>
      <div class="row" style="margin-top: 8px;">
        <input id="manualInput" type="text" placeholder="Fallback: type your intent here (ex: check balance)" style="flex: 1; min-width: 260px; padding: 10px; border-radius: 10px; border: 1px solid #2f3f72; background: #0b1330; color: #f1f5ff;" />
        <button id="sendTextBtn">Send text</button>
      </div>
      <div class="panel" id="chat"></div>
    </main>

    <script>
      const statusEl = document.getElementById('status');
      const debugEl = document.getElementById('debug');
      const chatEl = document.getElementById('chat');
      const startBtn = document.getElementById('startBtn');
      const stopBtn = document.getElementById('stopBtn');
      const clearBtn = document.getElementById('clearBtn');
      const manualInput = document.getElementById('manualInput');
      const sendTextBtn = document.getElementById('sendTextBtn');

      const speechCtor = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!speechCtor) {
        statusEl.textContent = 'SpeechRecognition API is not available in this browser. Try Chrome.';
      }

      const SpeechRecognition = speechCtor ? speechCtor : null;
      const recognition = SpeechRecognition ? new SpeechRecognition() : null;

      let sessionId = localStorage.getItem('bank_voice_session') || 'WEB-' + Date.now();
      localStorage.setItem('bank_voice_session', sessionId);
      const from = '+10000000000';
      const callSid = sessionId;
      let latestLiveTranscript = '';
      let latestFinalTranscript = '';
      let lastSentTranscript = '';
      let hasSpeechDetected = false;
      let isSending = false;

      if (recognition) {
        recognition.lang = 'en-US';
        recognition.interimResults = true;
        recognition.continuous = false;
        recognition.maxAlternatives = 1;
      }

      const sanitize = (value) => String(value ?? '').trim();

      const updateStatus = (text) => {
        statusEl.textContent = text;
      };

      const updateDebug = (text) => {
        if (debugEl) {
          debugEl.textContent = text;
        }
      };

      const markSpeechDetected = () => {
        if (!hasSpeechDetected) {
          hasSpeechDetected = true;
          updateStatus('Speech detected.');
        }
      };

      const addLine = (type, text) => {
        const line = document.createElement('div');
        line.className = 'msg ' + type;
        const who = type === 'user' ? 'You' : 'Agent';
        const whoLine = document.createElement('div');
        whoLine.className = 'meta';
        whoLine.textContent = who;
        const bodyLine = document.createElement('div');
        bodyLine.textContent = sanitize(text);
        line.appendChild(whoLine);
        line.appendChild(bodyLine);
        chatEl.appendChild(line);
        chatEl.scrollTop = chatEl.scrollHeight;
      };

      const extractSay = (xmlText) => {
        try {
          const parsed = new DOMParser().parseFromString(xmlText, 'application/xml');
          const say = parsed.getElementsByTagName('Say');
          if (say.length > 0) {
            return sanitize(say[0].textContent);
          }
        } catch (_) {
          // ignore
        }
        return 'No readable response.';
      };

      const sendToVoice = async (transcript) => {
        const body = new URLSearchParams();
        body.set('SpeechResult', transcript);
        body.set('CallSid', callSid);
        body.set('From', from);

        const response = await fetch('/voice/turn', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: body.toString(),
        });

        const xmlText = await response.text();
        const reply = extractSay(xmlText);
        addLine('agent', reply);
      };

      const sendSpeechTranscript = async (transcript, includeStatus = true) => {
        const text = sanitize(transcript);
        if (!text || text === lastSentTranscript || isSending) {
          return;
        }
        isSending = true;
        try {
          addLine('user', text);
          lastSentTranscript = text;
          if (includeStatus) {
            updateStatus('You said: ' + text);
          }
          await sendToVoice(text);
          if (includeStatus) {
            updateStatus('Response received.');
          }
        } catch (_error) {
          addLine('agent', 'Error contacting agent service. Check server is running.');
          updateStatus('Failed contacting backend.');
        } finally {
          isSending = false;
        }
      };

      const flushSpeechOnStop = async () => {
        const pendingText = sanitize(latestFinalTranscript || latestLiveTranscript);
        if (!pendingText) {
          updateStatus('No speech captured. Try speaking clearly and press start again.');
          return;
        }
        await sendSpeechTranscript(pendingText, false);
      };

      const startListening = async () => {
        if (!recognition) {
          updateStatus('SpeechRecognition unavailable.');
          return;
        }
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          updateStatus('Browser does not expose getUserMedia. Use Chrome/Edge on localhost.');
          return;
        }
        try {
          await navigator.mediaDevices.getUserMedia({ audio: true });
          updateDebug('Microphone permission granted.');
          recognition.start();
          updateStatus('Listening... speak into the mic.');
          startBtn.disabled = true;
          stopBtn.disabled = false;
        } catch (error) {
          updateStatus('Unable to start recognition. Retry mic permission or refresh.');
          updateDebug('Microphone permission denied or unavailable.');
        }
      };

      const stopListening = () => {
        if (!recognition) {
          return;
        }
        recognition.stop();
        updateStatus('Stopped.');
        startBtn.disabled = false;
        stopBtn.disabled = true;
      };

      recognition && (recognition.onresult = async (event) => {
        let finalTranscript = '';
        let liveTranscript = '';

        if (!event.results || event.results.length === 0) {
          return;
        }

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          const text = result && result[0] ? sanitize(result[0].transcript) : '';
          if (!text) {
            continue;
          }
          if (result.isFinal) {
            finalTranscript += text + ' ';
          } else {
            liveTranscript += text + ' ';
          }
        }

        const finalText = sanitize(finalTranscript);
        const liveText = sanitize(liveTranscript);
        if (!finalText && !liveText) {
          return;
        }

        markSpeechDetected();

        if (liveText) {
          latestLiveTranscript = liveText;
          updateDebug('Interim: ' + liveText);
        }

        if (finalText) {
          latestFinalTranscript = finalText;
          latestLiveTranscript = finalText;
          lastSentTranscript = '';
          updateStatus('You said: ' + finalText);
          await sendSpeechTranscript(finalText);
        } else {
          updateStatus('Speech detected, waiting for final result...');
        }
      });

      recognition && (recognition.onstart = () => {
        updateStatus('Microphone connected. Speak now.');
        hasSpeechDetected = false;
        latestLiveTranscript = '';
        latestFinalTranscript = '';
        lastSentTranscript = '';
        updateDebug('Speech recognition engine started.');
      });

      recognition && (recognition.onend = () => {
        if (latestLiveTranscript || latestFinalTranscript) {
          flushSpeechOnStop().catch(() => {});
        } else if (!hasSpeechDetected) {
          updateDebug('Speech recognition ended without recognized speech.');
          updateStatus('No speech detected. Try again.');
        }
        startBtn.disabled = false;
        stopBtn.disabled = true;
      });

      recognition && (recognition.onerror = (event) => {
        updateStatus('Recognition error: ' + event.error);
        if (event.error === 'network') {
          updateDebug('SpeechRecognition network error: browser STT endpoint unreachable. Use text mode or run from Chrome with internet access.');
        } else if (event.error === 'not-allowed') {
          updateDebug('Microphone access blocked. Check site permissions and reload.');
        } else {
          updateDebug('SpeechRecognition error: ' + event.error);
        }
        startBtn.disabled = false;
        stopBtn.disabled = true;
      });

      recognition && (recognition.onspeechend = () => {
        updateStatus('Speech ended, processing...');
      });

      recognition && (recognition.onspeechstart = () => {
        markSpeechDetected();
      });

      recognition && (recognition.onnomatch = () => {
        updateStatus('No words recognized. Speak again.');
      });

      recognition && (recognition.onsoundstart = () => {
        markSpeechDetected();
        updateDebug('Audio stream detected.');
      });

      recognition && (recognition.onsoundend = () => {
        updateDebug('Audio stream ended.');
      });

      recognition && (recognition.onaudiostart = () => {
        updateStatus('Audio input active.');
      });

      recognition && (recognition.onaudioend = () => {
        updateStatus('Audio input ended.');
      });

      const handleTextSubmit = async () => {
        const text = sanitize(manualInput.value);
        if (!text) {
          updateStatus('Type a message first.');
          return;
        }
        addLine('user', text);
        manualInput.value = '';
        updateStatus('Sending text...');
        try {
          await sendToVoice(text);
          updateStatus('Response received.');
        } catch (_error) {
          addLine('agent', 'Error contacting agent service. Check server is running.');
          updateStatus('Failed contacting backend.');
        }
      };

      startBtn.addEventListener('click', startListening);
      stopBtn.addEventListener('click', stopListening);
      clearBtn.addEventListener('click', () => (chatEl.innerHTML = ''));
      sendTextBtn.addEventListener('click', handleTextSubmit);
      manualInput.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          handleTextSubmit();
        }
      });

      updateStatus(SpeechRecognition
        ? 'Ready. Click "Start listening" and allow mic permission.'
        : 'Speech API not available.');
    </script>
  </body>
</html>`;

export const registerWebRoutes: FastifyPluginAsync = async (app) => {
  app.get('/web', async (_request, reply) => {
    reply.header('Content-Type', 'text/html; charset=utf-8');
    return WEB_APP_HTML;
  });
};
