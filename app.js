/* forsy c · 日语 N3 学习站 — 纯前端，数据在浏览器本地 */
(function () {
  'use strict';

  var DAY = 86400000;
  var INTERVALS = [0, 1, 3, 7, 14, 30, 60];
  var POS_NAMES = {
    n: '名词', 'n-suf': '名词后缀', 'n-pref': '名词前缀', 'n-adv': '名词性副词', 'n-t': '名词',
    vs: 'サ变', vi: '自动词', vt: '他动词', v1: '一段动词', v5: '五段动词',
    v5u: '五段动词', v5k: '五段动词', v5m: '五段动词', v5g: '五段动词',
    v5t: '五段动词', v5s: '五段动词', v5b: '五段动词', v5n: '五段动词', 'v5aru': '五段动词',
    'v5k-s': '五段动词', 'v2': '二段动词', 'v4': '四段动词',
    adj: '形容词', 'adj-i': '形容词', 'adj-na': '形容动词', 'adj-no': '连体词',
    'adj-t': '形容动词', adv: '副词', 'adv-to': '副词', conj: '接续词', pn: '代词',
    num: '数词', ctr: '量词', pref: '前缀', suf: '后缀', 'aux': '助动词', 'aux-v': '助动词',
    exp: '惯用语', int: '感叹词', misc: '其他'
  };

  var TABS = [
    ['learn', '学习'],
    ['review', '复习'],
    ['search', '查词'],
    ['random', '随机一组'],
    ['wrong', '错题本'],
    ['mnemonic', '小妙招'],
    ['quotes', '台词']
  ];

  var vocab = [];
  var quotes = [];
  var state = {
    tab: 'learn',
    user: null,
    prog: null,
    authMode: 'login',
    learnWord: null,
    reviewWord: null,
    reviewRevealed: false,
    randomList: [],
    mnemWord: null,
    searchQuery: ''
  };

  function $(sel) { return document.querySelector(sel); }
  function $$(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }

  function loadJSON(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return fallback;
      var parsed = JSON.parse(raw);
      return parsed === null ? fallback : parsed;
    } catch (e) {
      return fallback;
    }
  }

  function saveJSON(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* 存储满了就先不存 */ }
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function ruby(s) {
    return escapeHtml(s).replace(/\{([^|{}]+)\|([^{}]+)\}/g, '<ruby>$1<rt>$2</rt></ruby>');
  }

  function hashPass(pass, salt) {
    var str = salt + '::' + pass + '::forsyc';
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16);
  }

  function wordById(id) {
    for (var i = 0; i < vocab.length; i++) if (vocab[i].id === id) return vocab[i];
    return null;
  }

  function randInt(n) {
    return Math.floor(Math.random() * n);
  }

  function toast(text) {
    var el = $('#toast');
    if (!el) return;
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.classList.remove('show'); }, 1600);
  }

  function progressFields(p) {
    if (!p || typeof p !== 'object') p = {};
    if (!p.words) p.words = {};
    if (!p.wrong) p.wrong = {};
    if (!p.notes) p.notes = {};
    return p;
  }

  function getWordState(id) {
    return state.prog.words[id] || { seen: 0, level: 0, due: 0, wrong: 0 };
  }

  function saveProg() { saveJSON('forsyc.prog.' + state.user, state.prog); }

  function recordReview(id, q) {
    var now = Date.now();
    var s = state.prog.words[id] || { seen: 0, level: 0, due: 0, wrong: 0 };
    s.seen += 1;
    if (q === 0) {
      s.level = 0;
      s.due = now;
      s.wrong += 1;
      state.prog.wrong[id] = true;
    } else {
      s.level = Math.min((s.level || 0) + (q === 2 ? 2 : 1), 6);
      s.due = now + INTERVALS[s.level] * DAY;
      delete state.prog.wrong[id];
    }
    state.prog.words[id] = s;
    saveProg();
  }

  function dueIds() {
    var now = Date.now();
    var ids = [];
    for (var id in state.prog.words) {
      var s = state.prog.words[id];
      if (s && s.seen > 0 && (s.due || 0) <= now) ids.push(id);
    }
    return ids;
  }

  function speak(text) {
    if (!('speechSynthesis' in window)) { toast('这个浏览器不支持朗读'); return; }
    try {
      window.speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(text);
      u.lang = 'ja-JP';
      u.rate = 0.9;
      var vs = window.speechSynthesis.getVoices() || [];
      for (var i = 0; i < vs.length; i++) {
        if (vs[i].lang && vs[i].lang.toLowerCase().indexOf('ja') === 0) { u.voice = vs[i]; break; }
      }
      window.speechSynthesis.speak(u);
    } catch (e) {
      toast('朗读失败了');
    }
  }

  function emptyHTML(emoji, title, text) {
    return '<div class="empty"><span class="big-emoji">' + emoji + '</span><strong>' + title + '</strong>' + escapeHtml(text) + '</div>';
  }

  function speakBtn(text) {
    return '<button class="btn icon" data-action="speak" data-text="' + escapeHtml(text) + '" aria-label="朗读" title="朗读">🔊</button>';
  }

  function posHTML(w) {
    var pos = w.pos || [];
    var out = '';
    for (var i = 0; i < pos.length && i < 3; i++) {
      out += '<span class="pos">' + escapeHtml(POS_NAMES[pos[i]] || pos[i]) + '</span>';
    }
    return out ? '<div class="pos-row">' + out + '</div>' : '';
  }

  function examplesHTML(w) {
    var exs = w.examples || [];
    var out = '';
    for (var i = 0; i < exs.length && i < 3; i++) {
      var ex = exs[i];
      out += '<div class="example"><p class="ja">' + ruby(ex.furigana || ex.ja) + '</p>' +
        (ex.zh ? '<p class="zh">' + escapeHtml(ex.zh) + '</p>' : '') + '</div>';
    }
    return out ? '<div class="examples">' + out + '</div>' : '';
  }

  function wordCardHTML(w, footer) {
    var zh = (w.zh || []).join('；');
    var en = (w.en || []).join('; ');
    return '<article class="word-card">' +
      '<div class="word-top"><div class="word-main"><span class="word">' + escapeHtml(w.word) + '</span>' +
      '<span class="reading">' + escapeHtml(w.reading) + '</span></div>' + speakBtn(w.word) + '</div>' +
      '<div class="meanings"><span class="zh">' + escapeHtml(zh) + '</span>' +
      (en ? '<span class="en">' + escapeHtml(en) + '</span>' : '') + '</div>' +
      posHTML(w) + examplesHTML(w) + (footer || '') + '</article>';
  }

  /* ---------------- stats & tabs ---------------- */

  function updateStats() {
    var el = $('#stats');
    if (!el || !state.prog) return;
    var learned = 0, due = 0;
    for (var id in state.prog.words) {
      if (state.prog.words[id].seen > 0) learned += 1;
    }
    due = dueIds().length;
    var wrongCount = Object.keys(state.prog.wrong).length;
    el.innerHTML =
      '<div class="stat"><b>' + learned + '</b>已学</div>' +
      '<div class="stat"><b>' + due + '</b>待复习</div>' +
      '<div class="stat"><b>' + wrongCount + '</b>错题</div>' +
      '<div class="stat"><b>' + vocab.length + '</b>N3 词库</div>';
  }

  function renderTabs() {
    var nav = $('#tabs');
    nav.innerHTML = TABS.map(function (t) {
      return '<button class="tab" data-tab="' + t[0] + '">' + t[1] + '</button>';
    }).join('');
    nav.addEventListener('click', function (e) {
      var b = e.target.closest('.tab');
      if (!b) return;
      state.tab = b.dataset.tab;
      render();
    });
  }

  function render() {
    $$('.tab').forEach(function (b) {
      b.classList.toggle('active', b.dataset.tab === state.tab);
    });
    updateStats();
    var view = $('#view');
    if (!vocab.length) {
      view.innerHTML = '<section class="panel">' + emptyHTML('📚', '词库还没加载出来', '刷新一下试试，或者过一会儿再来。') + '</section>';
      return;
    }
    if (state.tab === 'learn') renderLearn(view);
    else if (state.tab === 'review') renderReview(view);
    else if (state.tab === 'search') renderSearch(view);
    else if (state.tab === 'random') renderRandom(view);
    else if (state.tab === 'wrong') renderWrong(view);
    else if (state.tab === 'mnemonic') renderMnemonic(view);
    else if (state.tab === 'quotes') renderQuotes(view);
  }

  /* ---------------- learn ---------------- */

  function pickLearnId() {
    if (state.learnWord && wordById(state.learnWord)) return state.learnWord;
    var unseen = vocab.filter(function (w) { return !(state.prog.words[w.id] && state.prog.words[w.id].seen > 0); });
    var pool = unseen.length ? unseen : vocab;
    state.learnWord = pool[randInt(pool.length)].id;
    return state.learnWord;
  }

  function renderLearn(view) {
    var w = wordById(pickLearnId());
    var footer = '<div class="actions">' +
      '<button class="btn primary" data-action="learn-good" data-id="' + w.id + '">认识</button>' +
      '<button class="btn danger" data-action="learn-bad" data-id="' + w.id + '">不认识</button>' +
      '<button class="btn ghost" data-action="learn-next">换一个</button></div>';
    view.innerHTML = '<section class="panel">' +
      '<div class="panel-head"><h2>学习</h2><p>随机抽一个词，会了就点认识，不会的进错题本。</p></div>' +
      wordCardHTML(w, footer) + '</section>';
  }

  /* ---------------- review ---------------- */

  function renderReview(view) {
    var due = dueIds();
    if (state.reviewWord && !wordById(state.reviewWord)) { state.reviewWord = null; state.reviewRevealed = false; }
    if (!state.reviewWord) {
      if (!due.length) {
        view.innerHTML = '<section class="panel"><div class="panel-head"><h2>复习</h2><p>到期的词会排在这儿。</p></div>' +
          emptyHTML('🌿', '今天没有要复习的词', '去学习页认几个新词吧。') + '</section>';
        return;
      }
      state.reviewWord = due[randInt(due.length)];
      state.reviewRevealed = false;
    }
    var w = wordById(state.reviewWord);
    var footer;
    if (!state.reviewRevealed) {
      footer = '<div class="actions"><button class="btn primary" data-action="review-reveal">显示答案</button>' +
        '<button class="btn ghost" data-action="review-skip">先跳过</button></div>';
    } else {
      footer = '<div class="actions">' +
        '<button class="btn danger" data-action="review-grade" data-q="0">忘记了</button>' +
        '<button class="btn" data-action="review-grade" data-q="1">想起来了</button>' +
        '<button class="btn primary" data-action="review-grade" data-q="2">太简单</button></div>';
    }
    var body;
    if (state.reviewRevealed) {
      body = wordCardHTML(w, footer);
    } else {
      body = '<article class="word-card"><div class="word-top"><div class="word-main">' +
        '<span class="word">' + escapeHtml(w.word) + '</span>' +
        '<span class="reading">' + escapeHtml(w.reading) + '</span></div>' + speakBtn(w.word) + '</div>' +
        '<p style="color:var(--muted);font-size:14px;margin:14px 0 0">先在心里想一想它的意思，再点“显示答案”。</p>' +
        footer + '</article>';
    }
    view.innerHTML = '<section class="panel"><div class="panel-head"><h2>复习<span class="count-chip">待复习 ' + due.length + '</span></h2><p>按自己的感觉点：忘了的重新来，记得的拉长间隔。</p></div>' + body + '</section>';
  }

  /* ---------------- search ---------------- */

  function matchWord(w, q) {
    if (w.word.toLowerCase().indexOf(q) !== -1) return true;
    if ((w.reading || '').toLowerCase().indexOf(q) !== -1) return true;
    if ((w.romaji || '').toLowerCase().indexOf(q) !== -1) return true;
    var zh = w.zh || [];
    for (var i = 0; i < zh.length; i++) if (zh[i].toLowerCase().indexOf(q) !== -1) return true;
    var en = w.en || [];
    for (var j = 0; j < en.length; j++) if (en[j].toLowerCase().indexOf(q) !== -1) return true;
    return false;
  }

  function itemHTML(w, extra) {
    var zh = (w.zh || []).join('；');
    return '<div class="item"><div class="item-main">' +
      '<span class="item-word">' + escapeHtml(w.word) + '</span>' +
      '<span class="item-reading">' + escapeHtml(w.reading) + '</span>' +
      '<div class="item-zh">' + escapeHtml(zh) + '</div>' +
      ((w.en && w.en.length) ? '<div class="item-en">' + escapeHtml(w.en.join('; ')) + '</div>' : '') +
      '</div><div class="item-actions">' + (extra || '') + speakBtn(w.word) + '</div></div>';
  }

  function renderSearch(view) {
    view.innerHTML = '<section class="panel"><div class="panel-head"><h2>查词</h2><p>汉字、假名、罗马音、中文都行。</p></div>' +
      '<div class="search-box"><input id="search-input" placeholder="比如：勉強 / べんきょう / benkyou / 学习" value="' + escapeHtml(state.searchQuery) + '"></div>' +
      '<div id="search-results"></div></section>';
    renderSearchResults();
  }

  function renderSearchResults() {
    var box = $('#search-results');
    if (!box) return;
    var q = state.searchQuery.trim().toLowerCase();
    var list, note;
    if (!q) {
      list = vocab.slice(0, 12);
      note = '词库共 ' + vocab.length + ' 个 N3 词，先抽几个看看。';
    } else {
      list = vocab.filter(function (w) { return matchWord(w, q); });
      note = '找到 ' + list.length + ' 个词';
    }
    var html = '<p class="result-note">' + note + '</p>';
    if (!list.length) {
      html += emptyHTML('🔍', '没找到这个词', '换种写法试试，或者它不在 N3 词库里。');
    } else {
      var shown = list.slice(0, 60);
      html += '<div class="list">' + shown.map(function (w) { return itemHTML(w); }).join('') + '</div>';
      if (list.length > shown.length) html += '<p class="result-note" style="margin-top:10px">只显示了前 60 个，再写具体点。</p>';
    }
    box.innerHTML = html;
  }

  /* ---------------- random ---------------- */

  function shuffleIds(n) {
    var pool = vocab.map(function (w) { return w.id; });
    for (var i = pool.length - 1; i > 0; i--) {
      var j = randInt(i + 1);
      var tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
    }
    return pool.slice(0, Math.min(n, pool.length));
  }

  function renderRandom(view) {
    if (!state.randomList.length) state.randomList = shuffleIds(10);
    var items = state.randomList.map(function (id) { return wordById(id); }).filter(Boolean);
    view.innerHTML = '<section class="panel"><div class="panel-head"><h2>随机一组<span class="count-chip">10 个词</span></h2>' +
      '<p>每次换一组，当早餐一样随便看看。</p></div>' +
      '<div class="actions" style="margin:0 0 14px"><button class="btn primary" data-action="random-shuffle">换一组</button></div>' +
      '<div class="list">' + items.map(function (w) { return itemHTML(w); }).join('') + '</div></section>';
  }

  /* ---------------- wrong ---------------- */

  function renderWrong(view) {
    var ids = Object.keys(state.prog.wrong).filter(function (id) { return wordById(id); });
    var head = '<div class="panel-head"><h2>错题本<span class="count-chip">' + ids.length + ' 个词</span></h2><p>学习时点“不认识”的词会落在这里，复习答对就自动移出。</p></div>';
    if (!ids.length) {
      view.innerHTML = '<section class="panel">' + head + emptyHTML('📝', '错题本还是空的', '去学习页点几个“不认识”，它们就会来这儿。') + '</section>';
      return;
    }
    var items = ids.map(function (id) {
      var w = wordById(id);
      var extra = '<button class="btn ghost small-btn" data-action="wrong-remove" data-id="' + id + '">移出</button>';
      return itemHTML(w, extra);
    });
    view.innerHTML = '<section class="panel">' + head + '<div class="list">' + items.join('') + '</div></section>';
  }

  /* ---------------- mnemonic ---------------- */

  function renderMnemonic(view) {
    if (!state.mnemWord || !wordById(state.mnemWord)) {
      state.mnemWord = vocab[randInt(vocab.length)].id;
    }
    var w = wordById(state.mnemWord);
    var note = state.prog.notes[w.id] || '';
    var noteList = Object.keys(state.prog.notes).filter(function (id) {
      return state.prog.notes[id] && state.prog.notes[id].trim() && wordById(id);
    }).map(function (id) {
      var nw = wordById(id);
      return '<div class="note-item"><span class="nw">' + escapeHtml(nw.word) + '</span><span class="item-reading">' + escapeHtml(nw.reading) + '</span>' +
        '<div class="nt">' + escapeHtml(state.prog.notes[id]) + '</div></div>';
    });
    view.innerHTML = '<section class="panel">' +
      '<div class="panel-head"><h2>小妙招</h2><p>给难记的词写一句联想、一个小故事，下次看到它就能想起来。</p></div>' +
      '<div class="mnem-card"><div style="display:flex;align-items:center;justify-content:space-between;gap:10px">' +
      '<div><span class="word">' + escapeHtml(w.word) + '</span> <span class="reading">' + escapeHtml(w.reading) + '</span>' +
      '<div class="zh">' + escapeHtml((w.zh || []).join('；')) + '</div></div>' + speakBtn(w.word) + '</div></div>' +
      '<label class="mnem-label" for="mnem-text">你的小妙招</label>' +
      '<textarea class="mnem-input" id="mnem-text" placeholder="比如：把这个词想成一个画面，或者编一句自己的小故事……">' + escapeHtml(note) + '</textarea>' +
      '<div class="actions"><button class="btn primary" data-action="mnem-save">保存</button>' +
      '<button class="btn ghost" data-action="mnem-next">换一个词</button></div>' +
      (noteList.length ? '<div class="panel-head" style="margin:22px 0 10px"><h2 style="font-size:16px">写过的小妙招</h2></div><div class="list">' + noteList.join('') + '</div>' : '') +
      '</section>';
  }

  /* ---------------- quotes ---------------- */

  function renderQuotes(view) {
    var head = '<div class="panel-head"><h2>台词</h2><p>从喜欢的电影、动画里抓一句，词就挂在句子底下。</p></div>';
    if (!quotes.length) {
      view.innerHTML = '<section class="panel">' + head + emptyHTML('🎬', '台词正在整理', '宫崎骏、新海诚，还有《情书》《挪威的森林》，查实了出处再放进来。') + '</section>';
      return;
    }
    var html = quotes.map(function (q) {
      var ja = q.furigana ? ruby(q.furigana) : escapeHtml(q.ja);
      var src = [];
      if (q.work) src.push('<span class="work">' + escapeHtml(q.work) + '</span>');
      if (q.character) src.push(escapeHtml(q.character));
      if (q.year) src.push(escapeHtml(q.year));
      var chips = (q.words || []).map(function (id) {
        var w = wordById(id);
        if (!w) return '';
        return '<button class="qword" data-action="goto-word" data-id="' + id + '">' + escapeHtml(w.word) + '</button>';
      }).join('');
      return '<div class="quote-card"><p class="quote-ja">' + ja + '</p>' +
        (q.zh ? '<p class="quote-zh">' + escapeHtml(q.zh) + '</p>' : '') +
        '<div class="quote-src">' + src.join(' · ') + '</div>' +
        (chips ? '<div class="quote-words">' + chips + '</div>' : '') + '</div>';
    }).join('<div style="height:10px"></div>');
    view.innerHTML = '<section class="panel">' + head + '<div class="list">' + html + '</div></section>';
  }

  /* ---------------- events ---------------- */

  function onViewClick(e) {
    var btn = e.target.closest('[data-action]');
    if (!btn) return;
    var action = btn.dataset.action;
    if (action === 'speak') { speak(btn.dataset.text || ''); return; }
    if (action === 'learn-good' || action === 'learn-bad') {
      var id = btn.dataset.id;
      var good = action === 'learn-good';
      recordReview(id, good ? 1 : 0);
      toast(good ? '记住了' : '已放进错题本');
      state.learnWord = null;
      render();
      return;
    }
    if (action === 'learn-next') { state.learnWord = null; render(); return; }
    if (action === 'review-reveal') { state.reviewRevealed = true; render(); return; }
    if (action === 'review-skip') { state.reviewWord = null; state.reviewRevealed = false; render(); return; }
    if (action === 'review-grade') {
      var q = Number(btn.dataset.q);
      recordReview(state.reviewWord, q);
      toast(q === 0 ? '记下来，待会儿再来' : '过');
      state.reviewWord = null;
      state.reviewRevealed = false;
      render();
      return;
    }
    if (action === 'random-shuffle') {
      state.randomList = shuffleIds(10);
      render();
      return;
    }
    if (action === 'wrong-remove') {
      delete state.prog.wrong[btn.dataset.id];
      saveProg();
      toast('移出错题本了');
      render();
      return;
    }
    if (action === 'mnem-save') {
      var ta = $('#mnem-text');
      var text = ta ? ta.value : '';
      if (text.trim()) state.prog.notes[state.mnemWord] = text.trim();
      else delete state.prog.notes[state.mnemWord];
      saveProg();
      toast('存好了');
      render();
      return;
    }
    if (action === 'mnem-next') { state.mnemWord = null; render(); return; }
    if (action === 'goto-word') {
      var gw = wordById(btn.dataset.id);
      if (!gw) return;
      state.tab = 'search';
      state.searchQuery = gw.word;
      render();
      var inp = $('#search-input');
      if (inp) { inp.value = gw.word; inp.focus(); }
      return;
    }
  }

  function onViewInput(e) {
    if (e.target && e.target.id === 'search-input') {
      state.searchQuery = e.target.value;
      renderSearchResults();
    }
  }

  function onAuthSubmit(e) {
    e.preventDefault();
    var u = $('#auth-user').value.trim();
    var p = $('#auth-pass').value;
    var msg = $('#auth-msg');
    msg.textContent = '';
    if (u.length < 2 || u.length > 12) { msg.textContent = '用户名 2–12 个字符'; return; }
    if (p.length < 4) { msg.textContent = '密码至少 4 位'; return; }
    var users = loadJSON('forsyc.users', {});
    if (state.authMode === 'register') {
      if (users[u]) { msg.textContent = '这个名字已经有人用了'; return; }
      var salt = Math.random().toString(36).slice(2, 10);
      users[u] = { salt: salt, hash: hashPass(p, salt) };
      saveJSON('forsyc.users', users);
      saveJSON('forsyc.session', u);
      enterApp(u);
      toast('注册好了，进度只存在这台设备上');
    } else {
      var rec = users[u];
      if (!rec || rec.hash !== hashPass(p, rec.salt)) { msg.textContent = '用户名或密码不对'; return; }
      saveJSON('forsyc.session', u);
      enterApp(u);
    }
  }

  function enterApp(u) {
    state.user = u;
    state.prog = progressFields(loadJSON('forsyc.prog.' + u, null));
    state.tab = 'learn';
    $('#login-screen').classList.add('hidden');
    $('#app').classList.remove('hidden');
    $('#hello').textContent = '你好，' + u;
    render();
  }

  function initAuth() {
    $$('.auth-tab').forEach(function (b) {
      b.addEventListener('click', function () {
        state.authMode = b.dataset.auth;
        $$('.auth-tab').forEach(function (x) { x.classList.toggle('active', x === b); });
        $('#auth-submit').textContent = state.authMode === 'register' ? '注册' : '登录';
        $('#auth-msg').textContent = '';
      });
    });
    $('#auth-form').addEventListener('submit', onAuthSubmit);
    $('#logout').addEventListener('click', function () {
      try { localStorage.removeItem('forsyc.session'); } catch (e) {}
      location.reload();
    });
  }

  function init() {
    renderTabs();
    $('#view').addEventListener('click', onViewClick);
    $('#view').addEventListener('input', onViewInput);
    initAuth();

    var user = '';
    try { user = localStorage.getItem('forsyc.session') || ''; } catch (e) {}
    var users = loadJSON('forsyc.users', {});

    var loadVocab = fetch('data/vocab-n3.json').then(function (r) { return r.json(); }).then(function (data) {
      vocab = Array.isArray(data) ? data : [];
    }).catch(function () {
      vocab = [];
    });
    var loadQuotes = fetch('data/quotes.json').then(function (r) { return r.json(); }).then(function (data) {
      quotes = Array.isArray(data) ? data : [];
    }).catch(function () { quotes = []; });

    Promise.all([loadVocab, loadQuotes]).then(function () {
      if (user && users[user]) enterApp(user);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
