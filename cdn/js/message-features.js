    // ===== ЗАКРЕПЛЁННЫЕ СООБЩЕНИЯ =====
    let currentPinnedMessage = null;

    function getCurrentChatScope() {
        if (!currentChat) return null;
        if (currentChatType === 'personal') return { scope: 'personal', scopeId: currentChat.chat_id };
        if (currentChatType === 'group') return { scope: 'group', scopeId: currentChat.id };
        if (currentChatType === 'channel') return { scope: 'channel', scopeId: currentChat.id };
        return null;
    }

    function showPinnedForCurrentChat() {
        const c = getCurrentChatScope();
        const banner = document.getElementById('pinnedBanner');
        if (!c) { if (banner) banner.style.display = 'none'; currentPinnedMessage = null; return; }
        fetch(`/api/pinned_message/${c.scope}/${c.scopeId}`)
            .then(r => r.json())
            .then(d => {
                if (d.pinned_message) {
                    currentPinnedMessage = d.pinned_message;
                    renderPinnedBanner(d.pinned_message);
                } else {
                    currentPinnedMessage = null;
                    const b = document.getElementById('pinnedBanner');
                    if (b) b.style.display = 'none';
                }
            })
            .catch(() => { currentPinnedMessage = null; });
    }

    function renderPinnedBanner(msg) {
        const banner = document.getElementById('pinnedBanner');
        if (!banner) return;
        const text = (msg.content || '').replace(/\n/g, ' ').substring(0, 60) ||
            (msg.file_type ? (msg.file_name || 'Медиафайл') : '');
        banner.innerHTML = `<i class="fas fa-thumbtack"></i>` +
            `<span class="pinned-text"><b>Закреплённое:</b> ${escapeHtml(text)}</span>` +
            `<button onclick="unpinFromBanner(event)" style="background:none;border:none;color:var(--text-secondary);cursor:pointer;font-size:14px;"><i class="fas fa-times"></i></button>`;
        banner.style.display = 'flex';
        banner.onclick = (e) => {
            if (e.target.closest('button')) return;
            scrollToMessage(msg.id);
        };
    }

    function unpinFromBanner(e) {
        e.stopPropagation();
        const c = getCurrentChatScope();
        if (!c) return;
        fetch('/api/unpin_message', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ scope: c.scope, scope_id: c.scopeId })
        }).then(r => r.json()).then(d => {
            if (d.success) {
                currentPinnedMessage = null;
                const banner = document.getElementById('pinnedBanner');
                if (banner) banner.style.display = 'none';
                showToast('Сообщение откреплено');
            }
        });
    }

    function scrollToMessage(messageId) {
        const el = document.querySelector(`.message[data-message-id="${messageId}"]`);
        if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } else {
            showToast('Сообщение ещё не загружено');
        }
    }

    function pinCurrentMessage() {
        const msg = currentContextMessage;
        const c = getCurrentChatScope();
        if (!msg || !c) return;
        const wasPinned = currentPinnedMessage && String(currentPinnedMessage.id) === String(msg.id);
        const url = wasPinned ? '/api/unpin_message' : '/api/pin_message';
        const body = wasPinned
            ? { scope: c.scope, scope_id: c.scopeId }
            : { scope: c.scope, scope_id: c.scopeId, message_id: msg.id };
        fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        }).then(r => r.json()).then(d => {
            if (d.success) {
                showToast(wasPinned ? 'Сообщение откреплено' : 'Сообщение закреплено');
                showPinnedForCurrentChat();
            } else if (d.error) {
                showToast(d.error);
            }
        });
    }

    // ===== САМОУНИЧТОЖАЮЩИЕСЯ СООБЩЕНИЯ =====
    let selfBurnSeconds = null; // самоуничтожение временно отключено

    function closeBurnMenu() {
        const menu = document.getElementById('burnMenu');
        if (menu) menu.remove();
        document.removeEventListener('click', closeBurnMenu);
    }

    function toggleBurnMenu(event) {
        event.stopPropagation();
        const existing = document.getElementById('burnMenu');
        if (existing) { existing.remove(); return; }
        const btn = document.getElementById('burnBtn');
        const rect = btn.getBoundingClientRect();
        const menu = document.createElement('div');
        menu.id = 'burnMenu';
        menu.style.cssText = 'position:fixed;z-index:9999;background:var(--modal-bg);border:1px solid var(--modal-border);border-radius:12px;box-shadow:0 8px 24px rgba(0,0,0,.2);padding:6px;font-family:inherit;';
        menu.style.top = (rect.top - 200) + 'px';
        menu.style.right = (window.innerWidth - rect.left) + 'px';
        const options = [
            { label: '5 секунд', value: 5 },
            { label: '30 секунд', value: 30 },
            { label: '1 минута', value: 60 },
            { label: '1 час', value: 3600 },
            { label: '24 часа', value: 86400 },
            { label: 'Выкл', value: null }
        ];
        options.forEach(o => {
            const item = document.createElement('div');
            item.style.cssText = 'padding:8px 14px;cursor:pointer;border-radius:8px;font-size:13px;color:var(--text-primary);';
            item.onmouseover = () => { item.style.background = 'var(--bg-hover)'; };
            item.onmouseout = () => { item.style.background = 'transparent'; };
            item.textContent = (selfBurnSeconds === o.value ? '✓ ' : '') + o.label;
            item.onclick = () => {
                selfBurnSeconds = o.value;
                updateBurnButton();
                closeBurnMenu();
                showToast(selfBurnSeconds ? `Следующие сообщения исчезнут через ${o.label.toLowerCase()}` : 'Таймер выключен');
            };
            menu.appendChild(item);
        });
        document.body.appendChild(menu);
        setTimeout(() => document.addEventListener('click', closeBurnMenu), 50);
    }

    function updateBurnButton() {
        const btn = document.getElementById('burnBtn');
        if (!btn) return;
        if (selfBurnSeconds) {
            btn.style.background = '#ff453a';
            btn.style.color = '#fff';
        } else {
            btn.style.background = '';
            btn.style.color = '';
        }
    }

    // ===== МЕНЮ СКРЕПКИ =====
    function toggleAttachMenu(event) {
        event.stopPropagation();
        const menu = document.getElementById('attachMenu');
        if (!menu) return;
        if (menu.style.display === 'block') {
            closeAttachMenu();
            return;
        }
        const btn = document.getElementById('attachBtn');
        const rect = btn.getBoundingClientRect();
        menu.style.display = 'block';
        const menuRect = menu.getBoundingClientRect();
        let top = rect.bottom + 8;
        if (top + menuRect.height > window.innerHeight) top = rect.top - menuRect.height - 8;
        menu.style.top = top + 'px';
        menu.style.left = rect.left + 'px';
        document.addEventListener('click', closeAttachMenuOnce);
    }

    function closeAttachMenuOnce(e) {
        const menu = document.getElementById('attachMenu');
        if (!menu) return;
        if (!menu.contains(e.target) && e.target.id !== 'attachBtn' && !e.target.closest('#attachBtn')) {
            menu.style.display = 'none';
            document.removeEventListener('click', closeAttachMenuOnce);
        }
    }

    function pickMediaFiles() {
        closeAttachMenu();
        document.getElementById('mediaFileInput').click();
    }

    function pickAnyFile() {
        closeAttachMenu();
        document.getElementById('docsFileInput').click();
    }

    function closeAttachMenu() {
        const menu = document.getElementById('attachMenu');
        if (menu) menu.style.display = 'none';
        document.removeEventListener('click', closeAttachMenuOnce);
    }

    function bindAttachInputs() {
        const media = document.getElementById('mediaFileInput');
        const docs = document.getElementById('docsFileInput');
        if (media) media.onchange = (e) => handlePickedFiles(e.target.files);
        if (docs) docs.onchange = (e) => handlePickedFiles(e.target.files);
    }

    function handlePickedFiles(files) {
        if (!files || files.length === 0) return;
        const list = Array.from(files);
        // Фото/видео сначала открываем в полноэкранном редакторе (как в Telegram).
        // Остальные файлы (документы) — в старое окно предпросмотра.
        const mediaOnly = list.every(f => /^(image|video)\//.test(f.type || '') ||
            /\.(jpe?g|png|gif|webp|bmp|heic|avif|mp4|webm|mov|m4v|avi|mkv|3gp)$/i.test(f.name || ''));
        document.getElementById('mediaFileInput').value = '';
        document.getElementById('docsFileInput').value = '';
        if (mediaOnly && typeof openMediaEditor === 'function') {
            openMediaEditor(list);
            return;
        }
        pendingFiles = list;
        showFilePreview(pendingFiles);
    }

    // ===== ПРЕВЬЮ ССЫЛОК =====
    function extractUrls(text) {
        const re = /https?:\/\/[^\s<>"'()\[\]]+/g;
        const matches = (text || '').match(re) || [];
        return [...new Set(matches.map(u => u.replace(/[.,;:!?]+$/, '')))];
    }

    function fetchLinkPreview(url, force) {
        return fetch(`/api/link_preview?url=${encodeURIComponent(url)}${force ? '&force=1' : ''}`)
            .then(r => r.json())
            .then(d => d.preview || null);
    }

    function previewIsEmpty(p) {
        return !p || (!p.title && !p.image_url && !p.description);
    }

    // Рисует карточку превью внутри контейнера сообщения
    function renderLinkPreview(container, url, p) {
        const div = document.createElement('div');
        div.className = 'link-preview';
        let inner = '';
        if (p.image_url) inner += `<img src="${escapeAttr(p.image_url)}" onerror="this.remove()">`;
        inner += `<div class="link-preview-info">` +
            (p.title ? `<div class="link-preview-title">${escapeHtml(p.title)}</div>` : '') +
            (p.description ? `<div class="link-preview-desc">${escapeHtml(p.description)}</div>` : '') +
            (p.site_name ? `<div class="link-preview-site">${escapeHtml(p.site_name)}</div>` : `<div class="link-preview-site">${escapeHtml(url.split('/')[2])}</div>`) +
            `</div>` +
            // Кэш превью живёт 24 часа — кнопка обновляет его досрочно
            `<button type="button" class="link-preview-refresh" title="Обновить превью"><i class="fas fa-rotate"></i></button>`;
        div.innerHTML = inner;
        div.onclick = (e) => {
            if (e.target.closest('.link-preview-refresh')) {
                e.stopPropagation();
                refreshLinkPreview(container, url);
                return;
            }
            window.open(url, '_blank');
        };
        container.appendChild(div);
        return div;
    }

    // Превью ссылки само НЕ подгружается — только кнопка под текстом.
    // Раньше карточка появлялась автоматически и уезжала за край.
    function injectLinkPreview(container, url) {
        if (container.querySelector('.link-preview')) return;
        removeLinkPreviewButton(container, url);
        fetchLinkPreview(url, false)
            .then(p => {
                if (previewIsEmpty(p)) {
                    // превью не нашлось — вернём кнопку, чтобы можно было повторить
                    attachLinkPreviewButton(container, url);
                    return;
                }
                if (container.querySelector('.link-preview')) return;
                renderLinkPreview(container, url, p);
            })
            .catch(() => { attachLinkPreviewButton(container, url); });
    }

    // Обновление превью по кнопке. Старая карточка остаётся на месте, пока
    // не пришли новые данные: если сеть недоступна, превью не пропадает.
    function refreshLinkPreview(container, url) {
        if (!container) return;
        const card = container.querySelector('.link-preview');
        const btn = card ? card.querySelector('.link-preview-refresh') : null;
        const restore = () => {
            if (!btn) return;
            btn.classList.remove('spinning');
            btn.disabled = false;
        };
        if (btn) {
            btn.classList.add('spinning');
            btn.disabled = true;
        }
        fetchLinkPreview(url, true)
            .then(p => {
                if (previewIsEmpty(p)) { restore(); return; }
                if (card) card.remove();
                renderLinkPreview(container, url, p);
            })
            .catch(restore);
    }

    // Кнопки превью ссылок отключены (v0.64.0): ссылки в тексте
    // сообщения сами являются кликабельными <a> (fmtLinkify).
    function attachLinkPreviewButton(container, url) {
        return;
    }

    function removeLinkPreviewButton(container, url) {
        const msg = container.closest('.message') || container;
        msg.querySelectorAll('.link-preview-btn').forEach(b => b.remove());
    }

    function loadLinkPreviews(container) {
        return;
    }

    function escapeAttr(value) {
        return String(value).replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    // ===== ГОЛОСОВЫЕ СООБЩЕНИЯ =====
    let mediaRecorder = null;
    let mediaChunks = [];
    let micStream = null;
    let recordingStartTime = null;

    function toggleVoiceRecording(e) {
        e.stopPropagation();
        if (mediaRecorder && mediaRecorder.state === 'recording') {
            stopVoiceRecording();
        } else {
            startVoiceRecording();
        }
    }

    async function startVoiceRecording() {
        if (!currentChat) return;
        let stream;
        try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        } catch (err) {
            showToast('Нет доступа к микрофону');
            return;
        }
        micStream = stream;
        mediaChunks = [];
        const mime = MediaRecorder.isTypeSupported('audio/webm')
            ? 'audio/webm'
            : (MediaRecorder.isTypeSupported('audio/mp4') ? 'audio/mp4' : '');
        mediaRecorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
        mediaRecorder.ondataavailable = (ev) => {
            if (ev.data && ev.data.size > 0) mediaChunks.push(ev.data);
        };
        mediaRecorder.start();
        recordingStartTime = Date.now();
        updateMicUI(true);
        showToast('Идёт запись — нажмите ещё раз, чтобы отправить');
    }

    function stopVoiceRecording() {
        if (!mediaRecorder) return;
        mediaRecorder.stop();
        const duration = Math.max(1, Math.round((Date.now() - recordingStartTime) / 1000));
        updateMicUI(false);
        mediaRecorder.onstop = () => {
            if (micStream) {
                micStream.getTracks().forEach(t => t.stop());
                micStream = null;
            }
            const blob = new Blob(mediaChunks, { type: mediaRecorder.mimeType || 'audio/webm' });
            if (blob.size > 0) {
                sendVoiceBlob(blob, duration);
            }
            mediaRecorder = null;
        };
    }

    function updateMicUI(recording) {
        const btn = document.getElementById('micBtn');
        if (!btn) return;
        if (recording) {
            btn.style.background = '#ff453a';
            btn.style.color = '#fff';
            const icon = btn.querySelector('i');
            if (icon) icon.className = 'fas fa-stop';
        } else {
            btn.style.background = '';
            btn.style.color = '';
            const icon = btn.querySelector('i');
            if (icon) icon.className = 'fas fa-microphone';
        }
    }

    function sendVoiceBlob(blob, duration) {
        if (!currentChat) return;
        const fd = new FormData();
        if (currentChatType === 'personal') {
            if (!currentChat.chat_id) { showToast('Нет id чата'); return; }
            fd.append('chat_id', currentChat.chat_id);
        } else if (currentChatType === 'group') {
            fd.append('group_id', currentChat.id);
        } else if (currentChatType === 'channel') {
            fd.append('channel_id', currentChat.id);
        }
        const ext = (blob.type === 'audio/mp4') ? 'm4a' : 'ogg';
        fd.append('files', blob, `voice_${Date.now()}.${ext}`);
        fd.append('content', '');
        fd.append('voice_duration', duration);
        fetch('/api/send_message', { method: 'POST', body: fd })
            .then(r => r.json())
            .then(d => {
                if (d.success && d.messages) {
                    d.messages.forEach(msg => displayMessage(msg));
                    loadChatsList();
                } else if (d.error) {
                    showToast(d.error);
                }
            })
            .catch(() => showToast('Не удалось отправить голосовое сообщение'));
    }

    // ===== ОПРОСЫ =====
    function openPollCreator() {
        if (!currentChat) { showToast('Сначала откройте чат'); return; }
        showModal('Новый опрос', `
            <div style="display:flex;flex-direction:column;gap:12px;">
                <input id="pollQuestion" class="tg-input" placeholder="Вопрос">
                <div id="pollOptionsList" style="display:flex;flex-direction:column;gap:8px;">
                </div>
                <button class="tg-dashed-btn" onclick="addPollOption()">+ Добавить вариант</button>
                <label style="display:flex;align-items:center;gap:8px;font-size:13px;color:var(--modal-fg-muted);">
                    <input type="checkbox" id="pollAnonymous" style="accent-color:var(--modal-accent);"> Анонимный опрос
                </label>
                <button class="tg-btn tg-btn-primary tg-btn-block" onclick="createPollFromModal()">Создать опрос</button>
            </div>
        `);
        addPollOption();
        addPollOption();
    }

    function addPollOption() {
        const list = document.getElementById('pollOptionsList');
        if (!list) return;
        if (list.querySelectorAll('.poll-opt').length >= 6) { showToast('Максимум 6 вариантов'); return; }
        const inp = document.createElement('input');
        inp.className = 'tg-input poll-opt';
        inp.placeholder = `Вариант ${list.querySelectorAll('.poll-opt').length + 1}`;
        list.appendChild(inp);
    }

    function createPollFromModal() {
        const question = document.getElementById('pollQuestion') ? document.getElementById('pollQuestion').value.trim() : '';
        const inputs = Array.from(document.querySelectorAll('#pollOptionsList .poll-opt'))
            .map(i => i.value.trim()).filter(Boolean);
        const isAnonymous = (document.getElementById('pollAnonymous') || {}).checked || false;
        if (!question || inputs.length < 2) {
            showToast('Заполните вопрос и минимум 2 варианта');
            return;
        }
        const payload = { question: question, options: inputs.slice(0, 6), is_anonymous: isAnonymous };
        if (currentChatType === 'personal') {
            if (!currentChat.chat_id) { showToast('Нет id чата'); return; }
            payload.chat_id = currentChat.chat_id;
        } else if (currentChatType === 'group') {
            payload.group_id = currentChat.id;
        } else if (currentChatType === 'channel') {
            payload.channel_id = currentChat.id;
        }
        fetch('/api/create_poll', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        })
        .then(r => r.json())
        .then(d => {
            closeModalWithRoute();
            if (d.success && d.message) {
                displayMessage(d.message);
                loadChatsList();
            } else {
                showToast(d.error || 'Не удалось создать опрос');
            }
        })
        .catch(() => showToast('Не удалось создать опрос'));
    }

    function pluralVotes(n) {
        const n10 = n % 10, n100 = n % 100;
        if (n10 === 1 && n100 !== 11) return 'голос';
        if (n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)) return 'голоса';
        return 'голосов';
    }

    function renderPollHTML(poll) {
        const total = poll.total || 0;
        const closed = poll.is_closed;
        const myVote = poll.my_vote;
        const showResults = closed || myVote !== null;
        const options = (poll.options || []).map((opt, i) => {
            const count = (poll.counts && poll.counts[i]) || 0;
            const pct = total > 0 ? Math.round(count / total * 100) : 0;
            let bar;
            if (showResults) {
                bar = `<div style="position:relative;background:#3a3a3c;border-radius:8px;overflow:hidden;margin-top:6px;font-size:13px;">
                    <div style="position:absolute;top:0;left:0;bottom:0;width:${pct}%;background:#0a84ff;opacity:0.75;"></div>
                    <div style="position:relative;padding:9px 10px;display:flex;justify-content:space-between;align-items:center;color:#fff;">
                        <span>${escapeHtml(opt)}</span><span>${count} · ${pct}%</span>
                    </div>
                </div>`;
            } else {
                bar = `<div onclick="voteForPoll(${poll.id}, ${i})" style="background:none;border:1px solid #3a3a3c;border-radius:8px;padding:10px;margin-top:6px;font-size:13px;text-align:center;color:#0a84ff;cursor:pointer;">${escapeHtml(opt)}</div>`;
            }
            if (!closed && myVote === i) {
                bar += `<div style="font-size:11px;color:#30d158;margin-top:4px;"><i class="fas fa-check"></i> Ваш выбор</div>`;
            }
            return bar;
        }).join('');

        return `<div class="poll-box" data-poll-id="${poll.id}">
            <div style="font-size:14px;font-weight:600;margin-bottom:2px;">${escapeHtml(poll.question)}</div>
            <div style="font-size:11px;color:var(--text-secondary);margin-bottom:8px;">${poll.is_anonymous ? 'Анонимный опрос' : 'Открытый опрос'} · ${total} ${pluralVotes(total)}</div>
            ${options}
            ${closed ? '<div style="font-size:11px;color:var(--text-secondary);margin-top:8px;">Опрос завершён</div>' : ''}
            ${!closed && myVote !== null ? '<div onclick="closePollNow(' + poll.id + ')" style="font-size:11px;color:#ff9f0a;margin-top:6px;cursor:pointer;">Завершить опрос</div>' : ''}
        </div>`;
    }

    function voteForPoll(pollId, index) {
        fetch('/api/vote_poll', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ poll_id: pollId, option_index: index })
        })
        .then(r => r.json())
        .then(d => {
            if (d.success) {
                refreshPollBlock(pollId);
            } else {
                showToast(d.error || 'Не удалось проголосовать');
            }
        })
        .catch(() => showToast('Не удалось проголосовать'));
    }

    function closePollNow(pollId) {
        fetch('/api/close_poll', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ poll_id: pollId })
        })
        .then(r => r.json())
        .then(d => { if (d.success) refreshPollBlock(pollId); })
        .catch(() => {});
    }

    function refreshPollBlock(pollId) {
        fetch(`/api/poll/${pollId}`)
            .then(r => r.json())
            .then(d => {
                if (!d.poll) return;
                const small = document.createElement('div');
                small.innerHTML = renderPollHTML(d.poll);
                const fresh = small.firstElementChild;
                document.querySelectorAll(`[data-poll-id="${pollId}"]`).forEach(box => {
                    if (box !== fresh) box.replaceWith(fresh.cloneNode(true));
                });
            })
            .catch(() => {});
    }

    function sendMessage() {
        const input = document.getElementById('messageInput');
        const content = input.value.trim();
        const fileInput = document.getElementById('fileInput');
        const hasFile = fileInput.files.length > 0;

        if (!content && !hasFile) return;
        if (!currentChat) return;

        const fd = new FormData();

        if (currentChatType === 'personal') {
            if (currentChat.chat_id) {
                fd.append('chat_id', currentChat.chat_id);
            } else {
                console.error('No chat_id available');
                return;
            }
        } else if (currentChatType === 'group') {
            fd.append('group_id', currentChat.id);
        } else if (currentChatType === 'channel') {
            fd.append('channel_id', currentChat.id);
        }

        fd.append('content', content || '');

        const replyToId = currentReplyMessage ? currentReplyMessage.id : null;

        if (replyToId) {
            fd.append('reply_to_id', replyToId);
        }

        if (selfBurnSeconds) {
            fd.append('expire_after', selfBurnSeconds);
        }

        // Показываем сообщение мгновенно (оптимистичная отправка)
        if (content && !hasFile) {
            displayMessage({
                id: null,
                is_temp: true,
                sender_id: currentUser.id,
                content: content,
                created_at: new Date().toISOString(),
                is_read: false
            });
        }

        if (hasFile) {
            for (let i = 0; i < fileInput.files.length; i++) {
                fd.append('files', fileInput.files[i]);
            }
            fileInput.value = '';
        }

        input.value = '';
        input.style.height = 'auto';
        cancelReply();

        document.getElementById('sendBtn').disabled = true;

        fetch('/api/send_message', { method: 'POST', body: fd })
            .then(r => {
                if (!r.ok) throw new Error('HTTP ' + r.status);
                return r.json();
            })
            .then(d => {
                document.getElementById('sendBtn').disabled = false;
                // Убираем временное сообщение
                document.querySelectorAll('.message.temp-message').forEach(el => el.remove());
                if (d.success && d.messages && d.messages.length) {
                    d.messages.forEach(msg => displayMessage(msg));
                    loadChatsList();
                } else if (d.success) {
                    // Страховка: если сервер не вернул сообщение — перечитаем чат
                    refreshMessages();
                    loadChatsList();
                } else {
                    showToast(d.error || 'Не удалось отправить');
                    refreshMessages();
                }
            })
            .catch((err) => {
                document.getElementById('sendBtn').disabled = false;
                document.querySelectorAll('.message.temp-message').forEach(el => el.remove());
                showToast('Ошибка при отправке');
            });
    }

    function setupMessageInput() {
        const inp = document.getElementById('messageInput');

        inp.addEventListener('input', function() {
            this.style.height = 'auto';
            this.style.height = Math.min(this.scrollHeight, 120) + 'px';
            document.getElementById('sendBtn').disabled = !this.value.trim();

            if (currentChat && currentChatType === 'personal') {
                if (typingTimeout) clearTimeout(typingTimeout);
                socket.emit('typing', { room: `chat_${currentChat.chat_id}` });
                typingTimeout = setTimeout(() => {}, 1000);
            }
        });

        inp.addEventListener('keydown', function(e) {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                if (!document.getElementById('sendBtn').disabled) {
                    sendMessage();
                }
            }
        });
    }

    function cancelReply() {
        currentReplyMessage = null;
        document.getElementById('replyPreview').style.display = 'none';
        document.getElementById('replyPreviewName').textContent = '';
        document.getElementById('replyPreviewText').textContent = '';
    }

    function subscribeChannel(inviteLink) {
        fetch('/api/subscribe/channel/' + inviteLink)
            .then(r => r.json())
            .then(d => {
                if (d.success) {
                    loadChannelsList();
                    openChat(d.channel_id, 'channel');
                    document.getElementById('searchResults').classList.remove('active');
                    alert('Вы подписались на канал!');
                } else {
                    alert('Ошибка при подписке: ' + (d.error || 'неизвестная ошибка'));
                }
            })
            .catch(err => {
                console.error('Subscribe error:', err);
                alert('Ошибка соединения с сервером');
            });
    }

    function joinGroup(inviteLink) {
        fetch(`/api/join_group/${inviteLink}`)
            .then(r => r.json())
            .then(d => {
                if (d.pending_request) {
                    closeModal('tempModal');
                    document.getElementById('searchResults').classList.remove('active');
                    alert(d.error || 'Заявка отправлена. Владелец группы рассмотрит её.');
                    return;
                }
                if (d.success) {
                    loadGroupsList();
                    openChat(d.group_id, 'group');
                    closeModal('tempModal');
                    document.getElementById('searchResults').classList.remove('active');
                } else {
                    alert(d.error || 'Не удалось присоединиться к группе');
                }
            })
            .catch(err => {
                console.error('Join error:', err);
                alert('Ошибка соединения с сервером');
            });
    }

    // ===== ГЛОБАЛЬНЫЙ ПОИСК (люди + группы + каналы + сообщения) =====
    let globalSearchRequestId = 0;
    window.globalSearchResults = [];
    window.globalSearchGroups = [];
    window.recentSearchItems = [];

    // Подсветка совпадений: экранируем текст, затем оборачиваем находки.
    function globalSearchHighlight(text, query) {
        const s = String(text || '');
        const q = String(query || '');
        if (!q) return escapeHtml(s);
        const lower = s.toLocaleLowerCase();
        const needle = q.toLocaleLowerCase();
        let out = '', pos = 0, idx = lower.indexOf(needle);
        while (idx !== -1) {
            out += escapeHtml(s.slice(pos, idx));
            out += '<mark class="search-highlight">' + escapeHtml(s.slice(idx, idx + q.length)) + '</mark>';
            pos = idx + q.length;
            idx = lower.indexOf(needle, pos);
        }
        return out + escapeHtml(s.slice(pos));
    }

    function globalSearchSnippet(m, query) {
        let text = m.content || '';
        if (!text && m.file_name) text = '📎 ' + m.file_name;
        if (!text) text = '[Медиафайл]';
        text = String(text).replace(/\s+/g, ' ').trim();
        const needle = String(query || '').toLowerCase();
        const idx = needle ? text.toLowerCase().indexOf(needle) : -1;
        if (idx > 90) {
            text = '…' + text.slice(idx - 40, idx + 120) + '…';
        } else if (text.length > 160) {
            text = text.slice(0, 160) + '…';
        }
        return globalSearchHighlight(text, query);
    }

    function globalSearchTime(value) {
        try {
            const d = new Date(value);
            if (isNaN(d.getTime())) return '';
            return d.toLocaleString('ru', {
                day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit'
            });
        } catch (e) { return ''; }
    }

    function closeGlobalSearch() {
        globalSearchRequestId++;
        const input = document.getElementById('globalSearch');
        const r = document.getElementById('searchResults');
        if (input) input.value = '';
        if (r) { r.innerHTML = ''; r.classList.remove('active'); }
    }

    // Переход к найденному сообщению: открываем чат, просим окно истории
    // вокруг нужного id и после отрисовки подсвечиваем сообщение.
    function openGlobalSearchResult(index) {
        const m = (window.globalSearchResults || [])[index];
        if (!m) return;
        const input = document.getElementById('globalSearch');
        window.pendingGlobalMessage = {
            id: m.id,
            chat_id: m.chat_id,
            open_id: m.open_id,
            chat_type: m.chat_type,
            query: (input ? input.value : '').trim()
        };
        closeGlobalSearch();
        openChat(m.open_id, m.chat_type);
    }

    function openGlobalSearchChat(index) {
        const g = (window.globalSearchGroups || [])[index];
        if (!g) return;
        closeGlobalSearch();
        openChat(g.open_id, g.type);
    }

    function toggleGlobalSearchMore(btn) {
        const group = btn && btn.closest('.search-msg-group');
        if (!group) return;
        const expanded = group.classList.toggle('expanded');
        btn.textContent = expanded ? 'Свернуть' : ('Показать ещё ' + group.querySelectorAll('.search-msg-extra').length);
    }

    function focusPendingGlobalMessage() {
        const p = window.pendingGlobalMessage;
        if (!p) return;
        window.pendingGlobalMessage = null;
        setTimeout(() => {
            const el = document.querySelector('.message[data-message-id="' + p.id + '"]');
            if (!el) {
                if (typeof showToast === 'function') showToast('Сообщение не загружено');
                return;
            }
            el.scrollIntoView({ behavior: 'auto', block: 'center' });
            el.classList.add('chat-search-active');
            if (p.query) {
                const textEl = el.querySelector('.message-text');
                if (textEl && typeof highlightTextMatches === 'function') {
                    highlightTextMatches(textEl, p.query);
                }
            }
            setTimeout(() => {
                el.classList.remove('chat-search-active');
                const textEl = el.querySelector('.message-text');
                if (textEl && typeof clearTextHighlights === 'function') clearTextHighlights(textEl);
            }, 6000);
        }, 150);
    }

    function joinGroupById(groupId) {
        fetch('/api/join_group/id/' + groupId)
            .then(r => r.json())
            .then(d => {
                if (d.success) {
                    closeGlobalSearch();
                    if (typeof loadGroupsList === 'function') loadGroupsList();
                    openChat(groupId, 'group');
                } else if (typeof showToast === 'function') {
                    showToast(d.error || 'Не удалось вступить в группу');
                }
            })
            .catch(() => { if (typeof showToast === 'function') showToast('Ошибка соединения'); });
    }

    function subscribeChannelById(channelId) {
        fetch('/api/subscribe/channel/id/' + channelId)
            .then(r => r.json())
            .then(d => {
                if (d.success) {
                    closeGlobalSearch();
                    if (typeof loadChannelsList === 'function') loadChannelsList();
                    openChat(channelId, 'channel');
                } else if (typeof showToast === 'function') {
                    showToast(d.error || 'Не удалось подписаться');
                }
            })
            .catch(() => { if (typeof showToast === 'function') showToast('Ошибка соединения'); });
    }

    function applyRecentSearch(index) {
        const item = (window.recentSearchItems || [])[index];
        if (!item) return;
        const input = document.getElementById('globalSearch');
        if (input) input.value = item.search_query;
        searchAll();
    }

    function searchAll() {
        const q = document.getElementById('globalSearch').value.trim();
        const r = document.getElementById('searchResults');

        if (q.length < 2) {
            globalSearchRequestId++;
            r.classList.remove('active');
            return;
        }

        const requestId = ++globalSearchRequestId;
        r.innerHTML = '<div class="search-result-item">Поиск...</div>';
        r.classList.add('active');

        fetch(`/api/search_all?q=${encodeURIComponent(q)}`)
            .then(res => res.json())
            .then(d => {
                if (requestId !== globalSearchRequestId) return;
                let h = '';

                if (d.users && d.users.length) {
                    h += '<div class="recent-header">Пользователи</div>';
                    d.users.forEach(u => {
                        h += `
                            <div class="search-result-item" onclick="openChat(${u.id}, 'personal'); closeGlobalSearch();">
                                <div class="search-result-avatar">
                                    ${u.is_banned ? `<span>❄</span>` : (u.avatar ? `<img src="/${u.avatar}">` : `<span>${(u.username || '?')[0].toUpperCase()}</span>`)}
                                </div>
                                <div class="search-result-info">
                                    <div class="search-result-name">${u.is_banned ? escapeHtml('Удалённый аккаунт') + '<span class="snow-emoji">❄</span>' : premiumNameHTML(u.display_name || u.username, u.id)}</div>
                                    <div class="search-result-type">@${escapeHtml(u.username)} | ${escapeHtml(u.phone || '')}</div>
                                </div>
                            </div>
                        `;
                    });
                }

                if (d.groups && d.groups.length) {
                    h += '<div class="recent-header">Группы</div>';
                    d.groups.forEach(g => {
                        h += `
                            <div class="search-result-item" onclick="event.stopPropagation(); ${g.is_member ? `openChat(${g.id}, 'group'); closeGlobalSearch();` : `joinGroupById(${g.id});`}">
                                <div class="search-result-avatar group">
                                    <span>👥</span>
                                </div>
                                <div class="search-result-info">
                                    <div class="search-result-name">${escapeHtml(g.name)}${g.username ? ` <span class="search-result-username">@${escapeHtml(g.username)}</span>` : ''}</div>
                                    <div class="search-result-type">${g.member_count || 0} участников</div>
                                </div>
                                ${g.is_member ? '' : '<button class="modal-btn modal-btn-primary" style="padding:6px 12px;font-size:12px;" onclick="event.stopPropagation(); joinGroupById(' + g.id + ')">Вступить</button>'}
                            </div>
                        `;
                    });
                }

                if (d.channels && d.channels.length) {
                    h += '<div class="recent-header">Каналы</div>';
                    d.channels.forEach(c => {
                        h += `
                            <div class="search-result-item" onclick="event.stopPropagation(); ${c.is_subscribed ? `openChat(${c.id}, 'channel'); closeGlobalSearch();` : `subscribeChannelById(${c.id});`}">
                                <div class="search-result-avatar channel">
                                    <span>📢</span>
                                </div>
                                <div class="search-result-info">
                                    <div class="search-result-name">${escapeHtml(c.name)}${c.username ? ` <span class="search-result-username">@${escapeHtml(c.username)}</span>` : ''}</div>
                                    <div class="search-result-type">${c.subscriber_count || 0} подписчиков</div>
                                </div>
                                ${c.is_subscribed ? '' : '<button class="modal-btn modal-btn-primary" style="padding:6px 12px;font-size:12px;" onclick="event.stopPropagation(); subscribeChannelById(' + c.id + ')">Подписаться</button>'}
                            </div>
                        `;
                    });
                }

                // Сообщения всех чатов, сгруппированные по чату (как в Telegram).
                const msgs = d.messages || [];
                window.globalSearchResults = msgs;
                if (msgs.length) {
                    h += '<div class="recent-header">Сообщения <span class="search-result-count">' + msgs.length + '</span></div>';
                    const groups = [];
                    const byKey = {};
                    msgs.forEach((m, i) => {
                        m._gi = i;
                        const key = m.chat_type + ':' + m.chat_id;
                        if (!byKey[key]) {
                            byKey[key] = {
                                type: m.chat_type, id: m.chat_id, open_id: m.open_id,
                                title: m.chat_title || 'Чат', avatar: m.chat_avatar, items: []
                            };
                            groups.push(byKey[key]);
                        }
                        byKey[key].items.push(m);
                    });
                    window.globalSearchGroups = groups;

                    groups.forEach((g, gi) => {
                        const avatar = g.avatar
                            ? `<img src="/${escapeHtml(g.avatar).replace(/"/g, '%22')}">`
                            : `<span>${g.type === 'group' ? '👥' : g.type === 'channel' ? '📢' : escapeHtml((g.title || '?')[0].toUpperCase())}</span>`;
                        h += '<div class="search-msg-group" data-group-index="' + gi + '">';
                        h += `<div class="search-msg-group-title" onclick="openGlobalSearchChat(${gi})">
                            <div class="search-result-avatar ${g.type}">${avatar}</div>
                            <div class="search-result-info">
                                <div class="search-result-name">${escapeHtml(g.title)}</div>
                                <div class="search-result-type">${g.items.length} ${g.items.length === 1 ? 'сообщение' : 'сообщений'}</div>
                            </div>
                            <i class="fas fa-chevron-right search-msg-arrow"></i>
                        </div>`;
                        g.items.forEach((m, mi) => {
                            const author = m.sender_is_banned ? 'Удалённый аккаунт'
                                : (m.display_name || m.username || 'Пользователь');
                            h += `<div class="search-result-item search-msg-item${mi >= 3 ? ' search-msg-extra' : ''}" onclick="openGlobalSearchResult(${m._gi})">
                                <div class="search-result-info">
                                    <div class="search-result-name">${escapeHtml(author)}${m.is_mine ? ' <span class="search-msg-you">вы</span>' : ''}</div>
                                    <div class="search-result-type">${globalSearchSnippet(m, q)}</div>
                                </div>
                                <div class="search-msg-date">${escapeHtml(globalSearchTime(m.created_at))}</div>
                            </div>`;
                        });
                        if (g.items.length > 3) {
                            h += '<button class="search-msg-more" onclick="toggleGlobalSearchMore(this)">Показать ещё ' + (g.items.length - 3) + '</button>';
                        }
                        h += '</div>';
                    });
                    if (msgs.length >= 120) {
                        h += '<div class="search-result-note">Показаны первые 120 совпадений — уточните запрос</div>';
                    }
                }

                r.innerHTML = h || '<div class="search-result-item">Ничего не найдено</div>';
                r.classList.add('active');
            })
            .catch(err => {
                if (requestId !== globalSearchRequestId) return;
                console.error('Search error:', err);
                r.innerHTML = '<div class="search-result-item">Ошибка поиска</div>';
                r.classList.add('active');
            });
    }

    function showRecentSearches() {
        const requestId = globalSearchRequestId;
        fetch('/api/recent_searches')
            .then(r => r.json())
            .then(s => {
                // Пока грузились недавние запросы, пользователь мог начать
                // печатать — не затираем свежие результаты поиска.
                if (requestId !== globalSearchRequestId) return;
                if (s && s.length) {
                    window.recentSearchItems = s;
                    let h = '<div class="recent-header">Недавние поиски</div>';
                    s.forEach((i, idx) => {
                        h += `
                            <div class="search-result-item" onclick="applyRecentSearch(${idx})">
                                <div class="search-result-avatar">
                                    <i class="fas fa-search"></i>
                                </div>
                                <div class="search-result-info">
                                    <div class="search-result-name">${escapeHtml(i.search_query)}</div>
                                </div>
                            </div>
                        `;
                    });
                    document.getElementById('searchResults').innerHTML = h;
                    document.getElementById('searchResults').classList.add('active');
                }
            });
    }

    function openNewChatModal() {
        let h = `
            <input type="text" id="newChatSearch" class="modal-input" placeholder="Поиск по номеру или имени..." oninput="searchForNewChat()">
            <div id="newChatResults"></div>
        `;
        showModal('Новый чат', h);
        document.getElementById('newChatSearch').focus();
    }

    function searchForNewChat() {
        const q = document.getElementById('newChatSearch').value.trim();
        if (q.length < 2) {
            document.getElementById('newChatResults').innerHTML = '';
            return;
        }

        fetch(`/api/search_users?q=${encodeURIComponent(q)}`)
            .then(r => r.json())
            .then(u => {
                document.getElementById('newChatResults').innerHTML = u.map(i => `
                    <div class="search-result-item" onclick="openChat(${i.id}, 'personal'); closeModal('tempModal');">
                        <div class="search-result-avatar">
                            ${i.is_banned ? `<span>❄</span>` : (i.avatar ? `<img src="/${i.avatar}">` : `<span>${(i.username || '?')[0].toUpperCase()}</span>`)}
                        </div>
                        <div class="search-result-info">
                            <div class="search-result-name">${i.is_banned ? escapeHtml('Удалённый аккаунт') + '<span class="snow-emoji">❄</span>' : premiumNameHTML(i.display_name || i.username, i.id)}</div>
                            <div class="search-result-type">@${escapeHtml(i.username)} | ${i.phone}</div>
                        </div>
                    </div>
                `).join('');
            });
    }

    // ===== ИСТОРИЯ РЕДАКТИРОВАНИЯ СООБЩЕНИЯ =====
    // Показывает цепочку правок: сначала исходный текст, потом каждая версия.
    function showMessageEditsHistory(messageId) {
        if (!messageId) return;
        showModal('История редактирования', `
            <div id="msgEditsBody">
                <div class="msg-edits-loading"><i class="fas fa-circle-notch fa-spin"></i> Загрузка...</div>
            </div>
        `);
        fetch('/api/message_edits/' + messageId)
            .then((r) => r.json())
            .then((d) => {
                const box = document.getElementById('msgEditsBody');
                if (!box) return;
                if (d.error) {
                    box.className = 'msg-edits-empty';
                    box.innerHTML = '<i class="fas fa-lock"></i><div>' + escapeHtml(d.error) + '</div>';
                    return;
                }
                const edits = d.edits || [];
                if (!edits.length) {
                    box.className = 'msg-edits-empty';
                    box.innerHTML = '<i class="fas fa-pen"></i>'
                        + '<div>Сообщение не редактировалось</div>'
                        + '<div class="msg-edits-hint">История появится после первого редактирования</div>';
                    return;
                }
                box.className = '';
                let html = '<div class="msg-edits-list">';
                edits.forEach((e, i) => {
                    const who = e.display_name
                        ? (e.display_name + (e.username ? ' @' + e.username : ''))
                        : ('id ' + (e.editor_id || '?'));
                    html += `
                    <div class="msg-edit-step">
                        <div class="msg-edit-head">
                            <span class="msg-edit-idx">${i + 1}</span>
                            <span class="msg-edit-who">${escapeHtml(who)}</span>
                            <span class="msg-edit-time">${escapeHtml(formatEditTime(e.created_at))}</span>
                        </div>
                        <div class="msg-edit-old">
                            <div class="msg-edit-label">Было</div>
                            <div class="msg-edit-text">${escapeHtml(e.old_content || '(без текста)')}</div>
                        </div>
                        <div class="msg-edit-arrow"><i class="fas fa-arrow-down"></i></div>
                        <div class="msg-edit-new">
                            <div class="msg-edit-label">Стало</div>
                            <div class="msg-edit-text">${escapeHtml(e.new_content || '(без текста)')}</div>
                        </div>
                    </div>`;
                });
                html += '</div>';
                box.innerHTML = html;
            })
            .catch(() => {
                const box = document.getElementById('msgEditsBody');
                if (box) box.className = 'msg-edits-empty',
                    box.textContent = 'Не удалось загрузить историю';
            });
    }

    function formatEditTime(value) {
        if (!value) return '';
        try {
            const d = new Date(value);
            if (isNaN(d.getTime())) return '';
            return d.toLocaleString('ru', {
                day: '2-digit', month: '2-digit',
                hour: '2-digit', minute: '2-digit'
            });
        } catch (e) { return ''; }
    }

