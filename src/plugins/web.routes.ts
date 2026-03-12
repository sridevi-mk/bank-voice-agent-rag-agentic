import { FastifyPluginAsync } from 'fastify';

const WEB_APP_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Bank Voice Agent</title>
    <script src="https://cdn.tailwindcss.com"></script>
    <script>
      tailwind.config = {
        theme: {
          extend: {
            fontFamily: {
              sans: ['Inter', 'Segoe UI', 'system-ui', 'sans-serif'],
            },
            colors: {
              brand: {
                50: '#ecfdf5',
                400: '#34d399',
                500: '#10b981',
                700: '#059669',
                900: '#064e3b',
              },
            },
          },
        },
      };
    </script>
    <style>
      body::before,
      body::after {
        content: '';
        position: fixed;
        pointer-events: none;
        border-radius: 9999px;
        filter: blur(70px);
        opacity: 0.35;
      }
      body::before {
        width: 450px;
        height: 450px;
        top: -180px;
        left: -140px;
        background: rgb(16, 185, 129);
      }
      body::after {
        width: 380px;
        height: 380px;
        right: -160px;
        bottom: -120px;
        background: rgb(59, 130, 246);
      }
    </style>
  </head>
  <body class="min-h-screen bg-slate-950 text-slate-100 antialiased relative overflow-hidden">
    <main class="relative z-10 mx-auto w-full max-w-[1120px] p-4 sm:p-8">
      <div class="rounded-3xl border border-slate-700/40 bg-slate-900/70 shadow-[0_25px_70px_rgba(3,7,18,0.55)] backdrop-blur">
        <div class="flex flex-col gap-6 p-6 sm:p-8">
          <div class="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 class="mt-2 text-2xl sm:text-3xl font-semibold text-white">Bank Voice Agent</h1>
              <p class="mt-1 text-sm text-slate-300">Choose Voice Agent or Text Agent and continue in the same backend workflow.</p>
            </div>
          </div>

          <div id="modeSelection" class="rounded-2xl border border-slate-700/45 bg-slate-900/70 p-4 sm:p-5">
            <h2 class="text-lg font-semibold text-white">Select your interaction mode</h2>
            <p class="mt-1 text-sm text-slate-300">Pick one mode to continue the demo session.</p>
            <div class="mt-4 flex flex-wrap gap-3">
              <button id="chooseVoiceBtn" class="rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400">Voice Agent</button>
              <button id="chooseTextBtn" class="rounded-xl border border-slate-600 bg-slate-800 px-4 py-2 text-sm font-semibold text-slate-100 transition hover:bg-slate-700">Text Agent</button>
            </div>
          </div>

          <div class="grid grid-cols-1 xl:grid-cols-[1fr_320px] gap-5">
            <section class="rounded-2xl border border-slate-700/45 bg-slate-900/70 p-4 sm:p-5">
              <div class="mb-4 flex items-center justify-between">
                <h2 class="text-lg font-semibold text-white">Conversation</h2>
                <div class="flex items-center gap-2">
                  <span id="modeBadge" class="rounded-full border border-slate-600/60 px-3 py-1 text-xs text-slate-200">No mode selected</span>
                  <button id="changeModeBtn" class="rounded-full border border-slate-600 px-3 py-1 text-xs text-slate-200 hidden">Change mode</button>
                </div>
              </div>

              <div id="chat" class="h-[360px] overflow-y-auto rounded-xl border border-slate-700/50 bg-slate-950/70 p-3 sm:p-4 space-y-3"></div>

              <div id="textInputArea" class="mt-4 flex gap-2">
                <input id="manualInput" type="text" placeholder="Type intent (fallback)" autocomplete="off" class="w-full rounded-xl border border-slate-600 bg-slate-950/80 px-3 py-2 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                <button id="sendTextBtn" class="rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400">Send</button>
              </div>

              <div id="voiceControls" class="mt-4 flex flex-wrap gap-2">
                <button id="startBtn" class="rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400">Start listening</button>
                <button id="stopBtn" class="rounded-xl bg-amber-400 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-amber-300 disabled:opacity-50 disabled:cursor-not-allowed" disabled>Stop listening</button>
              </div>

              <div id="sessionControls" class="mt-2">
                <button id="clearBtn" class="rounded-xl border border-slate-600 bg-slate-800 px-4 py-2 text-sm font-semibold text-slate-100 transition hover:bg-slate-700">Clear chat history</button>
              </div>

              <div id="status" class="mt-4 rounded-xl border border-slate-700 bg-slate-900/80 p-3 text-sm text-slate-200"><strong class="text-white">Status:</strong> Pick a mode to continue.</div>
              <div id="debug" class="mt-2 rounded-xl border border-dashed border-slate-700/80 bg-slate-900/80 p-3 text-xs leading-relaxed text-slate-300"></div>

              <div id="recordingIndicator" class="mt-3 h-2 w-full overflow-hidden rounded-full border border-slate-600/80 bg-slate-800">
                <span id="waveDot" class="h-2 w-2 rounded-full bg-emerald-400 opacity-0 block transform-gpu scale-0 transition-all"></span>
              </div>
              <p id="modeHint" class="mt-3 text-xs text-slate-400">Waiting for mode selection.</p>
            </section>

            <aside class="rounded-2xl border border-slate-700/45 bg-slate-900/70 p-4 sm:p-5 space-y-4">
              <section class="rounded-xl border border-slate-700/50 bg-slate-950/60 p-4">
                <h3 class="mb-2 text-sm font-semibold text-white">Quick prompts</h3>
                <div id="quickChips" class="flex flex-wrap gap-2">
                  <button class="chip rounded-full border border-emerald-400/50 bg-emerald-500/10 px-3 py-1 text-xs text-emerald-100 hover:bg-emerald-500/20">Check balance for account 001</button>
                  <button class="chip rounded-full border border-emerald-400/50 bg-emerald-500/10 px-3 py-1 text-xs text-emerald-100 hover:bg-emerald-500/20">Show transactions for account 001</button>
                  <button class="chip rounded-full border border-emerald-400/50 bg-emerald-500/10 px-3 py-1 text-xs text-emerald-100 hover:bg-emerald-500/20">Transfer 100 from account 001 to Alice</button>
                  <button class="chip rounded-full border border-emerald-400/50 bg-emerald-500/10 px-3 py-1 text-xs text-emerald-100 hover:bg-emerald-500/20">block card card-001</button>
                  <button class="chip rounded-full border border-emerald-400/50 bg-emerald-500/10 px-3 py-1 text-xs text-emerald-100 hover:bg-emerald-500/20">help</button>
                  <button class="chip rounded-full border border-indigo-300/50 bg-indigo-500/10 px-3 py-1 text-xs text-indigo-100 hover:bg-indigo-500/20">RAG: from the unstructured onboarding notes, what KYC documents are required?</button>
                  <button class="chip rounded-full border border-indigo-300/50 bg-indigo-500/10 px-3 py-1 text-xs text-indigo-100 hover:bg-indigo-500/20">RAG: from the account setup PDF, what is the overdraft fee policy?</button>
                </div>
              </section>
              <section class="rounded-xl border border-slate-700/50 bg-slate-950/60 p-4">
                <h3 class="mb-2 text-sm font-semibold text-white">System endpoints</h3>
                <p class="text-xs text-slate-300">Web path: <span class="font-mono text-slate-200">/web</span></p>
                <p class="mt-1 text-xs text-slate-300">Voice API: <span class="font-mono text-slate-200">/voice/turn</span></p>
                <div class="mt-3">
                  <button id="resetDemoDataBtn" class="w-full rounded-xl border border-rose-400/60 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-100 transition hover:bg-rose-500/20">Reset test data</button>
                  <p class="mt-2 text-xs text-slate-400">Useful to start every test from fresh bank balances and transactions.</p>
                </div>
              </section>
            </aside>
          </div>
        </div>
      </div>
    </main>

    <script>
      const statusEl = document.getElementById('status');
      const debugEl = document.getElementById('debug');
      const chatEl = document.getElementById('chat');
      const recordingIndicator = document.getElementById('recordingIndicator');
      const waveDot = document.getElementById('waveDot');
      const startBtn = document.getElementById('startBtn');
      const stopBtn = document.getElementById('stopBtn');
      const clearBtn = document.getElementById('clearBtn');
      const manualInput = document.getElementById('manualInput');
      const sendTextBtn = document.getElementById('sendTextBtn');
      const quickChips = document.getElementById('quickChips');
      const modeSelection = document.getElementById('modeSelection');
      const chooseVoiceBtn = document.getElementById('chooseVoiceBtn');
      const chooseTextBtn = document.getElementById('chooseTextBtn');
      const changeModeBtn = document.getElementById('changeModeBtn');
      const modeBadge = document.getElementById('modeBadge');
      const modeHint = document.getElementById('modeHint');
      const voiceControls = document.getElementById('voiceControls');
      const textInputArea = document.getElementById('textInputArea');
      const sessionControls = document.getElementById('sessionControls');
      const resetDemoDataBtn = document.getElementById('resetDemoDataBtn');
      const operatorToken = localStorage.getItem('bank_voice_operator_token') || '';

      const speechCtor = window.SpeechRecognition || window.webkitSpeechRecognition;
      const SpeechRecognition = speechCtor || null;
      const recognition = SpeechRecognition ? new SpeechRecognition() : null;

      let selectedMode = '';
      let sessionId = localStorage.getItem('bank_voice_session') || 'WEB-' + Date.now();
      localStorage.setItem('bank_voice_session', sessionId);
      const from = '+10000000000';
      const callSid = sessionId;
      let latestLiveTranscript = '';
      let latestFinalTranscript = '';
      let lastSentTranscript = '';
      let hasSpeechDetected = false;
      let isSending = false;
      let msgId = 0;

      const sanitize = (value) => String(value ?? '').trim();

      const setStatus = (text, toneClass = '') => {
        if (!statusEl) return;
        statusEl.className = 'mt-4 rounded-xl border border-slate-700 bg-slate-900/80 p-3 text-sm text-slate-200';
        if (toneClass) {
          statusEl.className = statusEl.className + ' ' + toneClass;
        }
        statusEl.innerHTML = '<strong class="text-white">Status:</strong> ' + sanitize(text);
      };

      const setDebug = (text) => {
        if (debugEl) {
          debugEl.textContent = sanitize(text) || 'No diagnostics yet.';
        }
      };

      const setDiag = (text) => {
        if (debugEl) {
          debugEl.textContent = sanitize(text) || 'No diagnostics yet.';
        }
      };

      const setRecordingState = (active) => {
        if (active) {
          recordingIndicator.classList.add('border-emerald-400');
          waveDot.className = 'inline-block h-2 w-2 rounded-full bg-emerald-400 opacity-100 animate-pulse transition-transform';
        } else {
          recordingIndicator.classList.remove('border-emerald-400');
          waveDot.className = 'inline-block h-2 w-2 rounded-full bg-emerald-400 opacity-0 transition-all transform scale-0';
        }
      };

      const updateModeHint = () => {
        if (selectedMode === 'voice') {
          modeHint.textContent = 'Voice mode active. Use Start listening or use text as secondary fallback.';
          setStatus('Mode selected: Voice Agent. Click Start listening and speak your request.');
        } else if (selectedMode === 'text') {
          modeHint.textContent = 'Text mode active. Type your request below.';
          setStatus('Mode selected: Text Agent. Type your request and press Send.');
        } else {
          modeHint.textContent = 'Waiting for mode selection.';
        }
      };

      const applyMode = (mode) => {
        selectedMode = mode;
        if (mode === 'voice') {
          voiceControls.classList.remove('hidden');
          textInputArea.classList.remove('hidden');
          if (sessionControls) {
            sessionControls.classList.remove('hidden');
          }
          setStatus('Mode selected: Voice Agent. Click Start listening and allow microphone permission.');
          modeHint.textContent = 'Voice mode selected. Speak after pressing Start listening.';
          if (!SpeechRecognition) {
            setStatus('Voice mode requested, but Speech API is not available.', 'text-rose-200');
            setDebug('SpeechRecognition API unavailable in browser.');
          }
        } else {
          voiceControls.classList.add('hidden');
          textInputArea.classList.remove('hidden');
          if (sessionControls) {
            sessionControls.classList.remove('hidden');
          }
          setStatus('Mode selected: Text Agent. Type your request and press Send.');
          modeHint.textContent = 'Text mode selected. You can still use quick prompts.';
        }

        modeBadge.textContent = mode === 'voice' ? 'Voice Agent' : 'Text Agent';
        changeModeBtn.classList.remove('hidden');
        modeSelection.classList.add('hidden');
      };

      const clearAndShowModeSelector = () => {
        selectedMode = '';
        voiceControls.classList.add('hidden');
        textInputArea.classList.add('hidden');
        if (sessionControls) {
          sessionControls.classList.remove('hidden');
        }
        setStatus('Pick a mode to continue.');
        modeHint.textContent = 'Waiting for mode selection.';
        modeBadge.textContent = 'No mode selected';
        modeSelection.classList.remove('hidden');
        changeModeBtn.classList.add('hidden');
        latestLiveTranscript = '';
        latestFinalTranscript = '';
        lastSentTranscript = '';
      };

      const markSpeechDetected = () => {
        if (!hasSpeechDetected) {
          hasSpeechDetected = true;
          setStatus('Speech detected. Keep speaking or press Stop.');
        }
      };

      const addLine = (type, text) => {
        const line = document.createElement('div');
        const who = type === 'user' ? 'You' : 'Agent';
        line.id = 'msg-' + (++msgId);
        line.className =
          'rounded-xl border p-3 ' +
          (type === 'user'
            ? 'ml-auto border-blue-400/30 bg-blue-500/10 max-w-[90%]'
            : 'mr-auto border-emerald-400/30 bg-emerald-500/10 max-w-[92%]');

        const whoLine = document.createElement('div');
        whoLine.className = 'text-[11px] text-slate-400';
        whoLine.textContent = who;
        const bodyLine = document.createElement('div');
        bodyLine.className = 'text-sm text-slate-100 mt-1';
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
        } catch (_error) {}
        return 'No readable response.';
      };

      const sendToVoice = async (transcript) => {
        const body = new URLSearchParams();
        body.set('SpeechResult', transcript);
        body.set('CallSid', callSid);
        body.set('From', from);
        const started = Date.now();
        const response = await fetch('/voice/turn', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: body.toString(),
        });
        const latency = Date.now() - started;
        setDiag('Session ' + sessionId + ' | API latency ' + latency + 'ms | HTTP ' + response.status);
        const xmlText = await response.text();
        return extractSay(xmlText);
      };

      const sendToText = async (transcript) => {
        const response = await fetch('/text/turn', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: transcript,
            sessionId: sessionId,
            CallSid: callSid,
            From: from,
          }),
        });
        const json = await response.json();
        return sanitize(json?.reply || 'No readable response.');
      };

      const sendSpeechTranscript = async (transcript, includeStatus = true) => {
        const text = sanitize(transcript);
        if (!text || text === lastSentTranscript || isSending) {
          return;
        }
        isSending = true;
        lastSentTranscript = text;
        try {
          addLine('user', text);
          if (includeStatus) {
            setStatus('You said: ' + text);
          }
          const reply = selectedMode === 'text' ? await sendToText(text) : await sendToVoice(text);
          addLine('agent', reply);
          if (includeStatus) {
            setStatus('Response received. Tap Start listening for next action.');
          }
        } catch (_error) {
          addLine('agent', 'Error contacting service. Check server is running.');
          setStatus('Failed contacting backend.', 'text-rose-200');
        } finally {
          isSending = false;
        }
      };

      const flushSpeechOnStop = async () => {
        const pendingText = sanitize(latestFinalTranscript || latestLiveTranscript);
        if (!pendingText) {
          setStatus('No speech captured. Speak clearly and retry.', 'text-amber-200');
          setDebug('No transcript found on stop event.');
          return;
        }
        await sendSpeechTranscript(pendingText, false);
      };

      const startListening = async () => {
        if (!SpeechRecognition) {
          setStatus('Speech recognition unavailable.', 'text-rose-200');
          return;
        }
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          setStatus('Browser does not expose getUserMedia.', 'text-rose-200');
          return;
        }
        try {
          await navigator.mediaDevices.getUserMedia({ audio: true });
          recognition.start();
          setStatus('Listening...', '');
          startBtn.disabled = true;
          stopBtn.disabled = false;
          setRecordingState(true);
        } catch (_error) {
          setStatus('Unable to start recognition. Check permission.', 'text-rose-200');
          setDebug('Microphone permission denied or unavailable.');
        }
      };

      const stopListening = () => {
        if (!recognition) return;
        recognition.stop();
        setStatus('Stopped, finalizing...');
        startBtn.disabled = false;
        stopBtn.disabled = true;
        setRecordingState(false);
      };

      const clearChatHistory = async () => {
        chatEl.innerHTML = '';
        latestLiveTranscript = '';
        latestFinalTranscript = '';
        lastSentTranscript = '';
        hasSpeechDetected = false;
        isSending = false;
        msgId = 0;
        setStatus('Chat history cleared.');
        setRecordingState(false);
        setDebug('Chat state reset for this browser session.');

        const headers = { 'Content-Type': 'application/json' };
        if (operatorToken) {
          headers['x-operator-token'] = operatorToken;
        }

        try {
          const response = await fetch('/ops/clear-session', {
            method: 'POST',
            headers,
            body: JSON.stringify({ sessionKey: sessionId }),
          });

          if (!response.ok) {
            if (response.status === 401) {
              setDebug('Clear chat request blocked by operator auth.');
            } else {
              setDebug('Unable to clear backend session state.');
            }
          }
        } catch (_error) {
          setDebug('Unable to notify backend while clearing session.');
        }
      };

      const postResetRequest = async () => {
        if (!resetDemoDataBtn) return;

        const confirmReset = window.confirm(
          'Reset bank test data to defaults? This will clear accounts, cards, transactions, and chat turns.',
        );
        if (!confirmReset) {
          return;
        }

        resetDemoDataBtn.disabled = true;
        const originalText = resetDemoDataBtn.textContent;
        if (originalText) {
          resetDemoDataBtn.textContent = 'Resetting...';
        }

        try {
          setStatus('Resetting demo data...');
          const headers = { 'Content-Type': 'application/json' };
          if (operatorToken) {
            headers['x-operator-token'] = operatorToken;
          }

          const response = await fetch('/ops/reset-demo-data', {
            method: 'POST',
            headers,
            body: '{}',
          });

          if (!response.ok) {
            const payload = await response.text();
            let message = 'Reset request failed.';
            try {
              const parsed = JSON.parse(payload);
              if (parsed && parsed.message) {
                message = String(parsed.message);
              }
            } catch (_error) {}
            setStatus('Reset failed: ' + message, 'text-rose-200');
            setDebug(message);
            return;
          }

          const result = await response.json();
          addLine('agent', result.message || 'Demo data reset to defaults.');
          setStatus('Demo data reset successfully.');
          setDebug('Use cases are ready for a fresh round of testing.');
          latestLiveTranscript = '';
          latestFinalTranscript = '';
          lastSentTranscript = '';
          hasSpeechDetected = false;
        } catch (_error) {
          setStatus('Reset request failed. Is server running?', 'text-rose-200');
          setDebug('Unable to call /ops/reset-demo-data.');
        } finally {
          if (originalText) {
            resetDemoDataBtn.textContent = originalText;
          }
          resetDemoDataBtn.disabled = false;
        }
      };

      if (recognition) {
        recognition.lang = 'en-US';
        recognition.interimResults = true;
        recognition.continuous = false;
        recognition.maxAlternatives = 1;

        recognition.onresult = async (event) => {
          let finalTranscript = '';
          let liveTranscript = '';
          if (!event.results || event.results.length === 0) return;
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const result = event.results[i];
            const text = result && result[0] ? sanitize(result[0].transcript) : '';
            if (!text) continue;
            if (result.isFinal) {
              finalTranscript += text + ' ';
            } else {
              liveTranscript += text + ' ';
            }
          }

          const finalText = sanitize(finalTranscript);
          const liveText = sanitize(liveTranscript);
          if (!finalText && !liveText) return;

          markSpeechDetected();
          if (liveText) {
            latestLiveTranscript = liveText;
            setDebug('Interim: ' + liveText);
            setStatus('Capturing speech...', '');
          }

          if (finalText) {
            latestFinalTranscript = finalText;
            latestLiveTranscript = finalText;
            lastSentTranscript = '';
            setStatus('Final text: ' + finalText);
            await sendSpeechTranscript(finalText);
          } else {
            setStatus('Speech detected. Waiting for final result...', 'text-amber-200');
          }
        };

        recognition.onstart = () => {
          latestLiveTranscript = '';
          latestFinalTranscript = '';
          lastSentTranscript = '';
          hasSpeechDetected = false;
          setStatus('Microphone connected. Speak now.');
          setDebug('Speech recognition engine started.');
        };

        recognition.onend = async () => {
          if (latestLiveTranscript || latestFinalTranscript) {
            await flushSpeechOnStop();
          } else if (!hasSpeechDetected) {
            setDebug('Recognition ended without captured speech.');
            setStatus('No speech detected. Try again.', 'text-amber-200');
          }
        };

        recognition.onerror = (event) => {
          if (event.error === 'network') {
            setDebug('SpeechRecognition network error: STT endpoint unavailable. Try text fallback.');
          } else if (event.error === 'not-allowed') {
            setDebug('Microphone blocked. Update browser permissions.');
          } else {
            setDebug('SpeechRecognition error: ' + event.error);
          }
          setStatus('Recognition error: ' + event.error, 'text-rose-200');
          startBtn.disabled = false;
          stopBtn.disabled = true;
          setRecordingState(false);
        };

        recognition.onspeechstart = () => {
          markSpeechDetected();
          setDebug('Speech activity started.');
        };
        recognition.onspeechend = () => {
          setStatus('Speech ended, finalizing.');
          setDebug('Speech activity ended.');
        };
        recognition.onsoundstart = () => setDebug('Audio stream detected.');
        recognition.onsoundend = () => setDebug('Audio stream ended.');
        recognition.onnomatch = () => setStatus('No words recognized. Speak again.', 'text-amber-200');
      }

      const handleTextSubmit = async () => {
        const text = sanitize(manualInput.value);
        if (!text) {
          setStatus('Type a message first.', 'text-amber-200');
          return;
        }
        manualInput.value = '';
        await sendSpeechTranscript(text, true);
      };

      const initFromMode = () => {
        if (!speechCtor) {
          clearAndShowModeSelector();
          setStatus('Speech API unavailable in this browser. Choose Text Agent.', 'text-rose-200');
        } else {
          clearAndShowModeSelector();
        }
      };

      chooseVoiceBtn.addEventListener('click', () => applyMode('voice'));
      chooseTextBtn.addEventListener('click', () => applyMode('text'));
      changeModeBtn.addEventListener('click', clearAndShowModeSelector);

      startBtn.addEventListener('click', startListening);
      stopBtn.addEventListener('click', stopListening);
      clearBtn.addEventListener('click', () => {
        void clearChatHistory();
      });
      sendTextBtn.addEventListener('click', handleTextSubmit);
      manualInput.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') handleTextSubmit();
      });

      if (quickChips) {
        quickChips.addEventListener('click', (event) => {
          const target = event.target;
          if (!(target instanceof HTMLElement)) return;
          if (!target.classList.contains('chip')) return;
          const value = sanitize(target.textContent);
          if (!value) return;
          manualInput.value = value;
          handleTextSubmit();
        });
      }

      if (resetDemoDataBtn) {
        resetDemoDataBtn.addEventListener('click', postResetRequest);
      }

      updateModeHint();
      initFromMode();
      setDiag('Session: ' + sessionId + ' | API: /voice/turn');
      setStatus('Pick a mode to continue.');
    </script>
  </body>
</html>`;

export const registerWebRoutes: FastifyPluginAsync = async (app) => {
  app.get('/web', async (_request, reply) => {
    reply.header('Content-Type', 'text/html; charset=utf-8');
    return WEB_APP_HTML;
  });
};

