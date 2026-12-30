/* forsy c · 日语 N3 学习站 — 纯前端，数据在浏览器本地 */
(function () {
  'use strict';

  var DAY = 86400000;
  var INTERVALS = [0, 1, 3, 7, 14, 30, 60];
  var POS_NAMES = {
    n: '名词', 'n-suf': '名词后缀', 'n-pref': '名词前缀', 'n-t': '名词',
    vs: 'サ变', vi: '自动词', vt: '他动词', v1: '一段动词', v5: '五段动词',
    v5r: '五段动词', v5u: '五段动词', v5k: '五段动词', v5m: '五段动词', v5g: '五段动词',
    v5t: '五段动词', v5s: '五段动词', v5b: '五段动词', v5n: '五段动词', 'v5aru': '五段动词',
    'v5k-s': '五段动词', v2: '二段动词', v4: '四段动词',
    adj: '形容词', 'adj-i': '形容词', 'adj-na': '形容动词', 'adj-no': '连体词',
    'adj-t': '形容动词', adv: '副词', 'adv-to': '副词', conj: '接续词', pn: '代词',
    num: '数词', ctr: '量词', pref: '前缀', suf: '后缀', aux: '助动词', 'aux-v': '助动词',
    exp: '惯用语', int: '感叹词', misc: '其他'
  };

  var vocab = [];
  var quotes = [];
  var state = {
    user: null,
    prog: null,
    authMode: 'login',
    page: 'home',
    learnWord: null,
    reviewWord: null,
    reviewRevealed: false,
    reviewSub: 'due',
    searchSub: 'lookup',
    searchQuery: '',
    mnemWord: null,
    randomList: [],
    showRandom: false,
    planFormOpen: false,
    extraLearn: false,
    quoteIndex: null,
    favSub: 'quotes'
  };

  function $(sel) { return document.querySelector(sel); }
  function $$(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }

  function loadJSON(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return fallback;
      var parsed = JSON.parse(raw);
      return parsed === null ? fallback : parsed;
    } catch (e) { return fallback; }
  }
  function saveJSON(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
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
  function randInt(n) { return Math.floor(Math.random() * n); }
  function toast(text) {
    var el = $('#toast');
    if (!el) return;
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.classList.remove('show'); }, 1600);
  }
  function todayStart() {
    var d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  }

  /* ---------------- progress & plans ---------------- */

  function newPlan(id, name, dailyNew) {
    return { id: id, name: name, dailyNew: dailyNew, createdAt: Date.now(), words: {}, wrong: {} };
  }

  function progressFields(p) {
    if (!p || typeof p !== 'object') p = {};
    if (!p.plans) {
      var legacyWords = p.words || {};
      var legacyWrong = p.wrong || {};
      p.plans = { p0: { id: 'p0', name: '我的 N3 计划', dailyNew: 10, createdAt: Date.now(), words: legacyWords, wrong: legacyWrong } };
      p.activePlan = 'p0';
      delete p.words;
      delete p.wrong;
    }
    if (!p.notes) p.notes = {};
    if (!p.likes || typeof p.likes !== 'object') p.likes = {};
    if (!p.likes.quotes || typeof p.likes.quotes !== 'object') p.likes.quotes = {};
    if (!p.likes.words || typeof p.likes.words !== 'object') p.likes.words = {};
    var ids = Object.keys(p.plans);
    if (!ids.length) {
      p.plans = { p0: newPlan('p0', '我的 N3 计划', 10) };
      p.activePlan = 'p0';
      ids = ['p0'];
    }
    ids.forEach(function (id) {
      var pl = p.plans[id];
      if (!pl.words) pl.words = {};
      if (!pl.wrong) pl.wrong = {};
      if (!pl.dailyNew) pl.dailyNew = 10;
      if (!pl.name) pl.name = '计划';
      if (!pl.id) pl.id = id;
    });
    if (!p.activePlan || !p.plans[p.activePlan]) p.activePlan = ids[0];
    return p;
  }

  function activePlan() { return state.prog.plans[state.prog.activePlan]; }
  function saveProg() { saveJSON('forsyc.prog.' + state.user, state.prog); }

  function recordReview(id, q) {
    var plan = activePlan();
    var now = Date.now();
    var s = plan.words[id] || { seen: 0, level: 0, due: 0, wrong: 0 };
    if (s.seen === 0 || !s.first) s.first = now;
    s.seen += 1;
    if (q === 0) {
      s.level = 0;
      s.due = now;
      s.wrong += 1;
      plan.wrong[id] = true;
    } else {
      s.level = Math.min((s.level || 0) + (q === 2 ? 2 : 1), 6);
      s.due = now + INTERVALS[s.level] * DAY;
      delete plan.wrong[id];
    }
    plan.words[id] = s;
    saveProg();
  }

  function dueIds() {
    var plan = activePlan();
    var now = Date.now();
    var ids = [];
    for (var id in plan.words) {
      var s = plan.words[id];
      if (s && s.seen > 0 && (s.due || 0) <= now) ids.push(id);
    }
    return ids;
  }

  function countSeen(plan) {
    var n = 0;
    for (var id in plan.words) if (plan.words[id].seen > 0) n += 1;
    return n;
  }
  function countTodayNew(plan) {
    var start = todayStart();
    var n = 0;
    for (var id in plan.words) if (plan.words[id].first && plan.words[id].first >= start) n += 1;
    return n;
  }

  /* ---------------- audio & ui bits ---------------- */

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
    } catch (e) { toast('朗读失败了'); }
  }

  function emptyHTML(emoji, title, text) {
    return '<div class="empty"><span class="big-emoji">' + emoji + '</span><strong>' + title + '</strong>' + escapeHtml(text) + '</div>';
  }
  function speakBtn(text) {
    return '<button class="btn icon" data-action="speak" data-text="' + escapeHtml(text) + '" aria-label="朗读" title="朗读">🔊</button>';
  }
  function likeQuoteBtn(q) {
    var liked = !!(state.prog.likes.quotes[q.id]);
    return '<button class="btn icon like-btn' + (liked ? ' liked' : '') + '" data-action="like-quote" data-id="' + escapeHtml(q.id) + '" title="' + (liked ? '取消喜欢' : '喜欢这句') + '" aria-label="喜欢">' + (liked ? '♥' : '♡') + '</button>';
  }
  function likeWordBtn(w) {
    var liked = !!(state.prog.likes.words[w.id]);
    return '<button class="btn icon like-btn' + (liked ? ' liked' : '') + '" data-action="like-word" data-id="' + escapeHtml(w.id) + '" title="' + (liked ? '取消收藏' : '收藏这个词') + '" aria-label="收藏">' + (liked ? '♥' : '♡') + '</button>';
  }
  function quoteById(id) {
    for (var i = 0; i < quotes.length; i++) if (quotes[i].id === id) return quotes[i];
    return null;
  }
  function toggleLikeQuote(id) {
    var L = state.prog.likes.quotes;
    if (L[id]) { delete L[id]; toast('取消喜欢了'); }
    else { L[id] = Date.now(); toast('收进喜欢了'); }
    saveProg();
  }
  function toggleLikeWord(id) {
    var L = state.prog.likes.words;
    if (L[id]) { delete L[id]; toast('取消收藏了'); }
    else { L[id] = Date.now(); toast('收进喜欢了'); }
    saveProg();
  }
  function posHTML(w) {
    var pos = w.pos || [];
    var out = '';
    for (var i = 0; i < pos.length && i < 3; i++) out += '<span class="pos">' + escapeHtml(POS_NAMES[pos[i]] || pos[i]) + '</span>';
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
      '<span class="reading">' + escapeHtml(w.reading) + '</span></div>' +
      '<div class="top-btns">' + likeWordBtn(w) + speakBtn(w.word) + '</div></div>' +
      '<div class="meanings"><span class="zh">' + escapeHtml(zh) + '</span>' +
      (en ? '<span class="en">' + escapeHtml(en) + '</span>' : '') + '</div>' +
      posHTML(w) + examplesHTML(w) + (footer || '') + '</article>';
  }
  function itemHTML(w, extra) {
    var zh = (w.zh || []).join('；');
    return '<div class="item"><div class="item-main">' +
      '<span class="item-word">' + escapeHtml(w.word) + '</span>' +
      '<span class="item-reading">' + escapeHtml(w.reading) + '</span>' +
      '<div class="item-zh">' + escapeHtml(zh) + '</div>' +
      ((w.en && w.en.length) ? '<div class="item-en">' + escapeHtml(w.en.join('; ')) + '</div>' : '') +
      '</div><div class="item-actions">' + likeWordBtn(w) + (extra || '') + speakBtn(w.word) + '</div></div>';
  }

  /* ---------------- router ---------------- */

  function render() {
    var view = $('#view');
    if (!vocab.length) {
      view.innerHTML = '<section class="panel">' + emptyHTML('📚', '词库还没加载出来', '刷新一下试试，或者过一会儿再来。') + '</section>';
      return;
    }
    if (state.page === 'home') renderHome(view);
    else if (state.page === 'learn') renderLearn(view);
    else if (state.page === 'review') renderReview(view);
    else if (state.page === 'search') renderSearch(view);
    else if (state.page === 'favorites') renderFavorites(view);
  }

  function backRow(title) {
    return '<div class="back-row"><button class="back-btn" data-nav="home">← 首页</button><span class="page-title">' + title + '</span></div>';
  }

  /* ---------------- home: 每日一词 ---------------- */

  function dailyQuote() {
    if (!quotes.length) return null;
    if (state.quoteIndex === null || state.quoteIndex === undefined) {
      var d = new Date();
      var dayNum = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY);
      state.quoteIndex = ((dayNum % quotes.length) + quotes.length) % quotes.length;
    }
    state.quoteIndex = ((state.quoteIndex % quotes.length) + quotes.length) % quotes.length;
    return quotes[state.quoteIndex];
  }

  function dailyQuoteHTML() {
    var q = dailyQuote();
    if (!q) {
      return '<div class="quote-card"><p class="quote-ja">まだ準備中。</p><p class="quote-zh">台词正在整理，先去看看学习和复习吧。</p></div>';
    }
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
      (chips ? '<div class="quote-words">' + chips + '</div>' : '') +
      '<div class="quote-nav"><span class="counter">第 ' + (state.quoteIndex + 1) + ' / ' + quotes.length + ' 句 · 上下左右滑动都能翻</span>' +
      '<div class="quote-nav-btns">' +
      '<button class="btn ghost small-btn" data-action="quote-prev">‹ 上一句</button>' +
      '<button class="btn ghost small-btn" data-action="quote-random">随机</button>' +
      likeQuoteBtn(q) +
      speakBtn(q.ja) +
      '<button class="btn primary small-btn" data-action="quote-next">下一句 ›</button>' +
      '</div></div></div>';
  }

  function renderHome(view) {
    var plan = activePlan();
    var learned = countSeen(plan);
    var due = dueIds().length;
    var wrong = Object.keys(plan.wrong).length;
    var likedQ = Object.keys(state.prog.likes.quotes).length;
    var likedW = Object.keys(state.prog.likes.words).length;
    view.innerHTML =
      '<section class="panel daily-panel"><div class="panel-head"><h2>每日一词</h2><p>今天抽到的这句台词，先听一句，再决定去哪儿。</p></div>' +
      dailyQuoteHTML() + '</section>' +
      '<div class="entry-grid">' +
      '<button class="entry learn" data-nav="learn"><span class="e-icon">📖</span><strong>学习</strong><em>建计划、学新词</em></button>' +
      '<button class="entry review" data-nav="review"><span class="e-icon">🔁</span><strong>复习</strong><em>到期词 · 错题本</em></button>' +
      '<button class="entry search" data-nav="search"><span class="e-icon">🔍</span><strong>查词</strong><em>查词 · 联想记忆</em></button>' +
      '</div>' +
      '<button class="fav-entry" data-nav="favorites"><span class="fav-title">♡ 喜欢与收藏</span><span class="fav-meta">台词 ' + likedQ + ' · 词语 ' + likedW + '</span></button>' +
      '<p class="home-note">当前计划「' + escapeHtml(plan.name) + '」 · 已学 ' + learned + ' · 待复习 ' + due + ' · 错题 ' + wrong + ' · 词库 ' + vocab.length + '</p>';
  }

  /* ---------------- learn ---------------- */

  function planBarHTML(plan) {
    var todayNew = countTodayNew(plan);
    var learned = countSeen(plan);
    var pct = Math.min(100, Math.round(todayNew / Math.max(1, plan.dailyNew) * 100));
    var options = Object.keys(state.prog.plans).map(function (id) {
      var p = state.prog.plans[id];
      return '<option value="' + escapeHtml(id) + '"' + (id === state.prog.activePlan ? ' selected' : '') + '>' + escapeHtml(p.name) + '</option>';
    }).join('');
    return '<div class="plan-bar">' +
      '<div class="plan-row"><label for="plan-select">当前计划</label><select class="plan-select" id="plan-select">' + options + '</select></div>' +
      '<div class="plan-meta">每天新词 <b>' + plan.dailyNew + '</b> 个 · 今天已学 <b>' + todayNew + '</b> / ' + plan.dailyNew + ' · 计划内已学 ' + learned + '</div>' +
      '<div class="progress"><span style="width:' + pct + '%"></span></div>' +
      '<div class="plan-actions"><button class="btn ghost small-btn" data-action="plan-toggle-form">' + (state.planFormOpen ? '收起' : '＋ 新建计划') + '</button></div>' +
      (state.planFormOpen ?
        '<div class="plan-form"><input id="plan-name" maxlength="16" placeholder="计划名，比如：慢慢来"><label>每天</label>' +
        '<input id="plan-daily" type="number" min="3" max="80" value="10"><label>个新词</label>' +
        '<button class="btn primary small-btn" data-action="plan-create">建好并切过去</button></div>' : '') +
      '</div>';
  }

  function pickLearnId(plan) {
    if (state.learnWord) {
      var cur = wordById(state.learnWord);
      if (cur && !(plan.words[cur.id] && plan.words[cur.id].seen > 0)) return cur.id;
    }
    var unseen = vocab.filter(function (w) { return !(plan.words[w.id] && plan.words[w.id].seen > 0); });
    if (!unseen.length) { state.learnWord = null; return null; }
    state.learnWord = unseen[randInt(unseen.length)].id;
    return state.learnWord;
  }

  function renderLearn(view) {
    var plan = activePlan();
    var todayNew = countTodayNew(plan);
    var bar = planBarHTML(plan);
    var body;

    if (todayNew >= plan.dailyNew && !state.extraLearn) {
      body = '<div class="done-box">' + emptyHTML('🌱', '今天的新词任务完成了', '每天 ' + plan.dailyNew + ' 个，按计划来就好。') +
        '<div class="actions" style="justify-content:center">' +
        '<button class="btn primary" data-nav="review">去复习</button>' +
        '<button class="btn ghost" data-action="learn-more">再多学几个</button></div></div>';
    } else {
      var id = pickLearnId(plan);
      if (!id) {
        body = emptyHTML('🎉', '这本词库全部见过了', '去复习巩固一下，或者查查台词里的词。');
      } else {
        var w = wordById(id);
        var footer = '<div class="actions">' +
          '<button class="btn primary" data-action="learn-good" data-id="' + w.id + '">认识</button>' +
          '<button class="btn danger" data-action="learn-bad" data-id="' + w.id + '">不认识</button>' +
          '<button class="btn ghost" data-action="learn-next">换一个</button></div>';
        body = wordCardHTML(w, footer) +
          '<div class="actions random-toggle-btn"><button class="btn ghost small-btn" data-action="random-toggle">' + (state.showRandom ? '收起随机十个词' : '随机看十个词') + '</button></div>';
      }
    }

    var randomHTML = '';
    if (state.showRandom) {
      if (!state.randomList.length) state.randomList = shuffleIds(10);
      var items = state.randomList.map(function (id) { return wordById(id); }).filter(Boolean);
      randomHTML = '<div class="panel-head" style="margin:20px 0 10px"><h2 style="font-size:17px">随机十个词</h2></div>' +
        '<div class="actions" style="margin:0 0 12px"><button class="btn ghost small-btn" data-action="random-shuffle">换一组</button></div>' +
        '<div class="list">' + items.map(function (w) { return itemHTML(w); }).join('') + '</div>';
    }

    view.innerHTML = backRow('学习') + '<section class="panel">' + bar + body + randomHTML + '</section>';
  }

  function shuffleIds(n) {
    var pool = vocab.map(function (w) { return w.id; });
    for (var i = pool.length - 1; i > 0; i--) {
      var j = randInt(i + 1);
      var tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
    }
    return pool.slice(0, Math.min(n, pool.length));
  }

  /* ---------------- review (含错题本) ---------------- */

  function renderReview(view) {
    var plan = activePlan();
    var sub = '<div class="subtabs">' +
      '<button class="subtab' + (state.reviewSub === 'due' ? ' active' : '') + '" data-sub="due">复习</button>' +
      '<button class="subtab' + (state.reviewSub === 'wrong' ? ' active' : '') + '" data-sub="wrong">错题本</button>' +
      '<button class="subtab' + (state.reviewSub === 'memory' ? ' active' : '') + '" data-sub="memory">小妙招</button></div>';
    var body;

    if (state.reviewSub === 'memory') {
      body = mnemonicHTML();
    } else if (state.reviewSub === 'wrong') {
      var ids = Object.keys(plan.wrong).filter(function (id) { return wordById(id); });
      if (!ids.length) {
        body = emptyHTML('📝', '错题本还是空的', '学习时点“不认识”的词会落在这里，复习答对后自动移出。');
      } else {
        body = '<p class="result-note">共 ' + ids.length + ' 个词，复习答对会自动移出；也可以手动移出。</p><div class="list">' + ids.map(function (id) {
          var w = wordById(id);
          var extra = '<button class="btn ghost small-btn" data-action="wrong-remove" data-id="' + id + '">移出</button>';
          return itemHTML(w, extra);
        }).join('') + '</div>';
      }
    } else {
      var due = dueIds();
      if (state.reviewWord && (!wordById(state.reviewWord) || !(plan.words[state.reviewWord] && plan.words[state.reviewWord].seen > 0))) {
        state.reviewWord = null; state.reviewRevealed = false;
      }
      if (!state.reviewWord) {
        if (!due.length) {
          body = emptyHTML('🌿', '今天没有要复习的词', '去学习页认几个新词吧。');
        } else {
          state.reviewWord = due[randInt(due.length)];
          state.reviewRevealed = false;
        }
      }
      if (state.reviewWord) {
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
        if (state.reviewRevealed) {
          body = wordCardHTML(w, footer);
        } else {
          body = '<article class="word-card"><div class="word-top"><div class="word-main">' +
            '<span class="word">' + escapeHtml(w.word) + '</span>' +
            '<span class="reading">' + escapeHtml(w.reading) + '</span></div>' +
            '<div class="top-btns">' + likeWordBtn(w) + speakBtn(w.word) + '</div></div>' +
            '<p style="color:var(--muted);font-size:14px;margin:14px 0 0">先在心里想一想它的意思，再点“显示答案”。</p>' +
            footer + '</article>';
        }
        body = '<p class="result-note">待复习 ' + due.length + ' 个 · 按自己的感觉点，记得的会把间隔拉长。</p>' + body;
      }
    }

    view.innerHTML = backRow('复习') + '<section class="panel">' + sub + body + '</section>';
  }

  /* ---------------- search (含联想记忆) ---------------- */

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

  function renderSearch(view) {
    var sub = '<div class="subtabs">' +
      '<button class="subtab' + (state.searchSub === 'lookup' ? ' active' : '') + '" data-sub="lookup">查词</button>' +
      '<button class="subtab' + (state.searchSub === 'memory' ? ' active' : '') + '" data-sub="memory">联想记忆</button></div>';
    var body;
    if (state.searchSub === 'lookup') {
      body = '<div class="search-box"><input id="search-input" placeholder="比如：挨拶 / あいさつ / aisatsu / 问候" value="' + escapeHtml(state.searchQuery) + '"></div><div id="search-results"></div>';
    } else {
      body = mnemonicHTML();
    }
    view.innerHTML = backRow('查词') + '<section class="panel">' + sub + body + '</section>';
    if (state.searchSub === 'lookup') renderSearchResults();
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
      html += '<div class="list">' + shown.map(function (w) {
        var extra = '<button class="btn ghost small-btn" data-action="mnem-open" data-id="' + w.id + '">记</button>';
        return itemHTML(w, extra);
      }).join('') + '</div>';
      if (list.length > shown.length) html += '<p class="result-note" style="margin-top:10px">只显示了前 60 个，再写具体点。</p>';
    }
    box.innerHTML = html;
  }

  function mnemonicHTML() {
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
    return '<p class="result-note">给难记的词写一句联想、一个小故事，下次看到它就能想起来。</p>' +
      '<div class="mnem-card"><div style="display:flex;align-items:center;justify-content:space-between;gap:10px">' +
      '<div><span class="word">' + escapeHtml(w.word) + '</span> <span class="reading">' + escapeHtml(w.reading) + '</span>' +
      '<div class="zh">' + escapeHtml((w.zh || []).join('；')) + '</div></div>' + speakBtn(w.word) + '</div></div>' +
      '<label class="mnem-label" for="mnem-text">你的小妙招</label>' +
      '<textarea class="mnem-input" id="mnem-text" placeholder="比如：把这个词想成一个画面，或者编一句自己的小故事……">' + escapeHtml(note) + '</textarea>' +
      '<div class="actions"><button class="btn primary" data-action="mnem-save">保存</button>' +
      '<button class="btn ghost" data-action="mnem-next">换一个词</button></div>' +
      (noteList.length ? '<div class="panel-head" style="margin:22px 0 10px"><h2 style="font-size:16px">写过的小妙招</h2></div><div class="list">' + noteList.join('') + '</div>' : '');
  }

  /* ---------------- events ---------------- */

  function renderFavorites(view) {
    var L = state.prog.likes;
    var qIds = Object.keys(L.quotes).filter(function (id) { return quoteById(id); }).sort(function (a, b) { return (L.quotes[b] || 0) - (L.quotes[a] || 0); });
    var wIds = Object.keys(L.words).filter(function (id) { return wordById(id); }).sort(function (a, b) { return (L.words[b] || 0) - (L.words[a] || 0); });
    var sub = '<div class="subtabs">' +
      '<button class="subtab' + (state.favSub === 'quotes' ? ' active' : '') + '" data-sub="quotes">喜欢的台词</button>' +
      '<button class="subtab' + (state.favSub === 'words' ? ' active' : '') + '" data-sub="words">收藏的词语</button></div>';
    var body;
    if (state.favSub === 'quotes') {
      if (!qIds.length) {
        body = emptyHTML('♡', '还没有喜欢的台词', '在首页刷到喜欢的句子，点一下心形就收在这儿。');
      } else {
        body = '<p class="result-note">共 ' + qIds.length + ' 句。点一下红心可以取消喜欢。</p><div class="list">' + qIds.map(function (id) {
          var q = quoteById(id);
          var ja = q.furigana ? ruby(q.furigana) : escapeHtml(q.ja);
          var src = [];
          if (q.work) src.push('<span class="work">' + escapeHtml(q.work) + '</span>');
          if (q.character) src.push(escapeHtml(q.character));
          var chips = (q.words || []).map(function (wid) {
            var w = wordById(wid);
            if (!w) return '';
            return '<button class="qword" data-action="goto-word" data-id="' + wid + '">' + escapeHtml(w.word) + '</button>';
          }).join('');
          return '<div class="quote-card"><p class="quote-ja">' + ja + '</p>' +
            (q.zh ? '<p class="quote-zh">' + escapeHtml(q.zh) + '</p>' : '') +
            '<div class="quote-src">' + src.join(' · ') + '</div>' +
            (chips ? '<div class="quote-words">' + chips + '</div>' : '') +
            '<div class="quote-actions">' + likeQuoteBtn(q) + speakBtn(q.ja) + '</div></div>';
        }).join('') + '</div>';
      }
    } else {
      if (!wIds.length) {
        body = emptyHTML('♡', '还没有收藏的词语', '在学习、复习、查词里看到想留着的词，点一下心形就收在这儿。');
      } else {
        body = '<p class="result-note">共 ' + wIds.length + ' 个词。点一下红心可以取消收藏。</p><div class="list">' +
          wIds.map(function (id) { return itemHTML(wordById(id)); }).join('') + '</div>';
      }
    }
    view.innerHTML = backRow('喜欢与收藏') + '<section class="panel">' + sub + body + '</section>';
  }

  function onViewClick(e) {
    var navBtn = e.target.closest('[data-nav]');
    if (navBtn) {
      state.page = navBtn.dataset.nav;
      if (state.page === 'learn') state.planFormOpen = false;
      render();
      return;
    }
    var subBtn = e.target.closest('[data-sub]');
    if (subBtn) {
      if (state.page === 'review') state.reviewSub = subBtn.dataset.sub;
      else if (state.page === 'search') state.searchSub = subBtn.dataset.sub;
      else if (state.page === 'favorites') state.favSub = subBtn.dataset.sub;
      render();
      return;
    }
    var btn = e.target.closest('[data-action]');
    if (!btn) return;
    var action = btn.dataset.action;

    if (action === 'speak') { speak(btn.dataset.text || ''); return; }

    if (action === 'like-quote') { toggleLikeQuote(btn.dataset.id); render(); return; }
    if (action === 'like-word') { toggleLikeWord(btn.dataset.id); render(); return; }

    if (action === 'quote-next') {
      if (quotes.length) { state.quoteIndex = (state.quoteIndex + 1) % quotes.length; render(); }
      return;
    }
    if (action === 'quote-prev') {
      if (quotes.length) { state.quoteIndex = (state.quoteIndex - 1 + quotes.length) % quotes.length; render(); }
      return;
    }
    if (action === 'quote-random') {
      if (quotes.length > 1) {
        var nq = state.quoteIndex;
        while (nq === state.quoteIndex) nq = randInt(quotes.length);
        state.quoteIndex = nq;
        render();
      }
      return;
    }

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
    if (action === 'learn-more') { state.extraLearn = true; render(); return; }

    if (action === 'plan-toggle-form') {
      state.planFormOpen = !state.planFormOpen;
      render();
      return;
    }
    if (action === 'plan-create') {
      var nameEl = $('#plan-name');
      var dailyEl = $('#plan-daily');
      var name = nameEl ? nameEl.value.trim() : '';
      var daily = dailyEl ? parseInt(dailyEl.value, 10) : 10;
      if (!name) { toast('给计划起个名字'); return; }
      if (!(daily >= 3 && daily <= 80)) { toast('每天的新词数填 3–80'); return; }
      var pid = 'p' + Date.now().toString(36);
      state.prog.plans[pid] = newPlan(pid, name, daily);
      state.prog.activePlan = pid;
      saveProg();
      state.planFormOpen = false;
      state.extraLearn = false;
      state.learnWord = null;
      state.reviewWord = null;
      state.reviewRevealed = false;
      state.randomList = [];
      state.showRandom = false;
      toast('建好了，已切到「' + name + '」');
      render();
      return;
    }

    if (action === 'random-toggle') {
      state.showRandom = !state.showRandom;
      render();
      return;
    }
    if (action === 'random-shuffle') {
      state.randomList = shuffleIds(10);
      render();
      return;
    }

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
    if (action === 'wrong-remove') {
      delete activePlan().wrong[btn.dataset.id];
      saveProg();
      toast('移出错题本了');
      render();
      return;
    }

    if (action === 'mnem-open') {
      state.mnemWord = btn.dataset.id;
      state.searchSub = 'memory';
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
      state.page = 'search';
      state.searchSub = 'lookup';
      state.searchQuery = gw.word;
      render();
      var inp = $('#search-input');
      if (inp) { inp.value = gw.word; inp.focus(); }
      return;
    }
  }

  function onViewChange(e) {
    if (e.target && e.target.id === 'plan-select') {
      state.prog.activePlan = e.target.value;
      saveProg();
      state.learnWord = null;
      state.reviewWord = null;
      state.reviewRevealed = false;
      state.randomList = [];
      state.showRandom = false;
      state.extraLearn = false;
      toast('已切到「' + activePlan().name + '」');
      render();
    }
  }

  function onViewInput(e) {
    if (e.target && e.target.id === 'search-input') {
      state.searchQuery = e.target.value;
      renderSearchResults();
    }
  }

  var touchStart = null;
  function onViewTouchStart(e) {
    if (state.page !== 'home' || !quotes.length || !e.touches || e.touches.length !== 1) { touchStart = null; return; }
    if (!e.target || !e.target.closest || !e.target.closest('.quote-card')) { touchStart = null; return; }
    var t = e.touches[0];
    touchStart = { x: t.clientX, y: t.clientY };
  }
  function onViewTouchEnd(e) {
    if (!touchStart || state.page !== 'home' || !quotes.length) { touchStart = null; return; }
    var t = e.changedTouches && e.changedTouches[0];
    if (!t) { touchStart = null; return; }
    var dx = t.clientX - touchStart.x;
    var dy = t.clientY - touchStart.y;
    touchStart = null;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      if (dx < 0) state.quoteIndex = (state.quoteIndex + 1) % quotes.length;
      else state.quoteIndex = (state.quoteIndex - 1 + quotes.length) % quotes.length;
      render();
    } else if (Math.abs(dy) > 45 && Math.abs(dy) > Math.abs(dx) * 1.2) {
      /* 上滑看下一句，下滑回上一句，像刷卡片 */
      if (dy < 0) state.quoteIndex = (state.quoteIndex + 1) % quotes.length;
      else state.quoteIndex = (state.quoteIndex - 1 + quotes.length) % quotes.length;
      render();
    }
  }

  function onKeyDown(e) {
    if (state.page !== 'home' || !quotes.length) return;
    var tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      state.quoteIndex = (state.quoteIndex + 1) % quotes.length;
      render();
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      state.quoteIndex = (state.quoteIndex - 1 + quotes.length) % quotes.length;
      render();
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
    state.page = 'home';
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
    $('#view').addEventListener('click', onViewClick);
    $('#view').addEventListener('change', onViewChange);
    $('#view').addEventListener('input', onViewInput);
    $('#view').addEventListener('touchstart', onViewTouchStart, { passive: true });
    $('#view').addEventListener('touchend', onViewTouchEnd, { passive: true });
    document.addEventListener('keydown', onKeyDown);
    initAuth();

    var user = '';
    try { user = localStorage.getItem('forsyc.session') || ''; } catch (e) {}
    var users = loadJSON('forsyc.users', {});

    var loadVocab = fetch('data/vocab-n3.json').then(function (r) { return r.json(); }).then(function (data) {
      vocab = Array.isArray(data) ? data : [];
    }).catch(function () { vocab = []; });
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
