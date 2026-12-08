/*!
 * 校园闲置交换集市 —— 前端逻辑
 * 四个核心功能：发布闲置 / 分类浏览 / 搜索 / 简单留言私聊
 * 数据持久化：localStorage
 */
(function () {
  'use strict';

  var STORE_KEY = 'campus-market-items-v1';
  var NICK_KEY = 'campus-market-nick-v1';
  var CATS = ['数码', '书籍', '服饰', '生活用品'];
  var ICONS = { '数码': '💻', '书籍': '📚', '服饰': '👕', '生活用品': '🧺' };
  var MAX_ITEMS = 200;
  var MAX_MESSAGES = 100;

  var state = {
    items: [],
    cat: 'all',
    keyword: '',
    sort: 'new'
  };

  var currentId = null;

  /* ---------------- 工具 ---------------- */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function uid() {
    return 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function fmtTime(ts) {
    var d = new Date(ts);
    var p = function (n) { return n < 10 ? '0' + n : '' + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) +
      ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  function fmtAgo(ts) {
    var diff = Date.now() - ts;
    if (diff < 60e3) return '刚刚';
    if (diff < 3600e3) return Math.floor(diff / 60e3) + ' 分钟前';
    if (diff < 86400e3) return Math.floor(diff / 3600e3) + ' 小时前';
    if (diff < 7 * 86400e3) return Math.floor(diff / 86400e3) + ' 天前';
    return fmtTime(ts).slice(0, 10);
  }

  function toast(msg) {
    var el = $('#toast');
    el.textContent = msg;
    el.classList.add('is-show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.classList.remove('is-show'); }, 2200);
  }

  /* ---------------- 存储 ---------------- */
  function load() {
    var raw = null;
    try { raw = localStorage.getItem(STORE_KEY); } catch (e) { raw = null; }
    if (!raw) {
      state.items = seed();
      save();
      return;
    }
    try {
      var parsed = JSON.parse(raw);
      state.items = Array.isArray(parsed) ? parsed : seed();
    } catch (e) {
      state.items = seed();
    }
    if (!state.items.length) state.items = seed();
  }

  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state.items)); } catch (e) { /* 忽略配额错误 */ }
  }

  function seed() {
    var now = Date.now();
    return [
      {
        id: uid(), title: '雅迪电动车（骑行两年）', category: '生活用品', price: 480,
        condition: '八成新', owner: '计科2302 小林', contact: '微信 xiaolin_edu',
        desc: '电池去年刚换过，能跑 40 公里左右，配一把锁和雨衣。校内可当面看车，支持小刀。',
        createdAt: now - 2 * 3600e3,
        messages: [
          { id: uid(), name: '软工2301 阿彪', text: '能便宜点吗？350 我马上要。', createdAt: now - 3600e3 }
        ]
      },
      {
        id: uid(), title: '四级真题 + 词汇书（一套）', category: '书籍', price: 25,
        condition: '九成新', owner: '英语2301 小雨', contact: 'QQ 1122334455',
        desc: '四级已过，真题只写了前两套，词汇书没怎么翻过。适合准备明年六月的同学。',
        createdAt: now - 6 * 3600e3, messages: []
      },
      {
        id: uid(), title: '罗技 K380 蓝牙键盘', category: '数码', price: 90,
        condition: '九成新', owner: '数媒2201 阿哲', contact: '微信 azhe_kbd',
        desc: '三模连接，键帽无油光，附带原装电池。宿舍自提，可现场试打。',
        createdAt: now - 26 * 3600e3,
        messages: [
          { id: uid(), name: '计科2301 王同学', text: '还在吗？明天下午图书馆能面交吗', createdAt: now - 20 * 3600e3 },
          { id: uid(), name: '数媒2201 阿哲', text: '在的，明天下午三点图书馆一楼可以。', createdAt: now - 19 * 3600e3 }
        ]
      },
      {
        id: uid(), title: '宿舍小台灯（护眼三档）', category: '生活用品', price: 0,
        condition: '全新', owner: '法学2302 阿禾', contact: '',
        desc: '买重复了，免费送，先到先得。灯是 USB 供电的，亮度三档可调。',
        createdAt: now - 3 * 86400e3, messages: []
      },
      {
        id: uid(), title: '优衣库羽绒马甲 M 码', category: '服饰', price: 60,
        condition: '九成新', owner: '视传2301 阿楠', contact: '微信 nan_nan',
        desc: '买大了没怎么穿，黑色，无破损无起球。冬天在教室穿刚好。',
        createdAt: now - 4 * 86400e3, messages: []
      },
      {
        id: uid(), title: '显示器支架（单臂气压）', category: '数码', price: 75,
        condition: '有使用痕迹', owner: '物联网2203 老周', contact: '微信 zhou_mon',
        desc: '夹桌式安装，支持 17-27 寸，气压杆正常不漏气。搬宿舍用不上了。',
        createdAt: now - 5 * 86400e3, messages: []
      }
    ];
  }

  /* ---------------- 渲染 ---------------- */
  function counts() {
    var map = { all: state.items.length };
    CATS.forEach(function (c) { map[c] = 0; });
    state.items.forEach(function (it) {
      if (map[it.category] == null) map[it.category] = 0;
      map[it.category] += 1;
    });
    return map;
  }

  function visibleItems() {
    var kw = state.keyword.trim().toLowerCase();
    var list = state.items.filter(function (it) {
      if (state.cat !== 'all' && it.category !== state.cat) return false;
      if (!kw) return true;
      var hay = (it.title + ' ' + it.desc + ' ' + it.category + ' ' + (it.condition || '')).toLowerCase();
      return hay.indexOf(kw) >= 0;
    });

    var by = state.sort;
    list.sort(function (a, b) {
      if (by === 'priceAsc') return a.price - b.price;
      if (by === 'priceDesc') return b.price - a.price;
      if (by === 'hot') return (b.messages || []).length - (a.messages || []).length || b.createdAt - a.createdAt;
      return b.createdAt - a.createdAt;
    });
    return list;
  }

  function renderStats() {
    var msgs = state.items.reduce(function (n, it) { return n + (it.messages || []).length; }, 0);
    $('#statTotal').textContent = state.items.length;
    $('#statCats').textContent = CATS.length;
    $('#statMsg').textContent = msgs;
  }

  function renderCats() {
    var map = counts();
    $$('#cats .cat').forEach(function (btn) {
      var key = btn.dataset.cat;
      btn.classList.toggle('is-active', key === state.cat);
      var badge = $('[data-cat-count="' + key + '"]', btn);
      if (badge) badge.textContent = map[key] || 0;
    });
  }

  function cardHtml(it) {
    var icon = ICONS[it.category] || '📦';
    var price = it.price > 0
      ? '¥' + it.price + '<small>可小刀</small>'
      : '<span style="color:var(--ok)">免费送</span>';
    var n = (it.messages || []).length;
    return '' +
      '<article class="card" data-id="' + it.id + '">' +
        '<div class="card-top">' +
          '<div class="card-badge">' + icon + '</div>' +
          '<div class="card-headline">' +
            '<h3 class="card-title" title="' + escapeHtml(it.title) + '">' + escapeHtml(it.title) + '</h3>' +
            '<p class="card-sub">' + escapeHtml(it.owner) + ' · ' + fmtAgo(it.createdAt) + '</p>' +
          '</div>' +
        '</div>' +
        '<p class="card-desc">' + escapeHtml(it.desc) + '</p>' +
        '<div class="tags">' +
          '<span class="tag">' + escapeHtml(it.category) + '</span>' +
          '<span class="tag ghost">' + escapeHtml(it.condition || '成色未填') + '</span>' +
        '</div>' +
        '<div class="card-foot">' +
          '<span class="price">' + price + '</span>' +
          '<button class="btn btn-ghost" data-act="detail">留言 ' + (n ? '(' + n + ')' : '') + '</button>' +
        '</div>' +
      '</article>';
  }

  function renderGrid() {
    var list = visibleItems();
    var grid = $('#grid');
    grid.innerHTML = list.map(cardHtml).join('');
    $('#empty').hidden = list.length > 0;

    var total = state.items.length;
    var label = state.cat === 'all' ? '全部物品' : state.cat;
    var text = label + ' · 共 ' + list.length + ' 件';
    if (list.length !== total && state.cat === 'all') text += '（已按关键词筛选）';
    $('#resultText').textContent = text;

    $('#chipClear').hidden = !(state.cat !== 'all' || state.keyword);
  }

  function render() {
    renderStats();
    renderCats();
    renderGrid();
    save();
  }

  /* ---------------- 发布闲置 ---------------- */
  function setErr(name, msg) {
    var el = $('[data-err="' + name + '"]');
    if (el) el.textContent = msg || '';
    var field = $('[name="' + name + '"]');
    if (field && field.closest('.field')) field.closest('.field').classList.toggle('has-error', !!msg);
  }

  function validatePublish(data) {
    var ok = true;
    setErr('title', ''); setErr('category', ''); setErr('price', ''); setErr('owner', ''); setErr('desc', '');

    if (!data.title) { setErr('title', '请填写物品名称'); ok = false; }
    else if (data.title.length < 2) { setErr('title', '名称至少 2 个字'); ok = false; }

    if (!data.category) { setErr('category', '请选择分类'); ok = false; }

    if (data.price === '' || isNaN(data.price)) { setErr('price', '请填写价格，0 表示免费送'); ok = false; }
    else if (data.price < 0 || data.price > 99999) { setErr('price', '价格需在 0 - 99999 之间'); ok = false; }

    if (!data.owner) { setErr('owner', '请填写昵称，方便同学联系你'); ok = false; }

    if (!data.desc) { setErr('desc', '请补充物品描述'); ok = false; }
    else if (data.desc.length < 5) { setErr('desc', '描述至少 5 个字'); ok = false; }

    return ok;
  }

  function openPublish() {
    var form = $('#publishForm');
    form.reset();
    ['title', 'category', 'price', 'owner', 'desc'].forEach(function (k) { setErr(k, ''); });
    var nick = '';
    try { nick = localStorage.getItem(NICK_KEY) || ''; } catch (e) { nick = ''; }
    if (nick) $('#fOwner').value = nick;
    $('#publishDialog').showModal();
    $('#fTitle').focus();
  }

  function submitPublish(ev) {
    ev.preventDefault();
    var form = $('#publishForm');
    var data = {
      title: form.title.value.trim(),
      category: form.category.value,
      price: form.price.value === '' ? '' : Number(form.price.value),
      condition: form.condition.value,
      owner: form.owner.value.trim(),
      contact: form.contact.value.trim(),
      desc: form.desc.value.trim()
    };
    if (!validatePublish(data)) return;

    state.items.unshift({
      id: uid(),
      title: data.title,
      category: data.category,
      price: data.price,
      condition: data.condition,
      owner: data.owner,
      contact: data.contact,
      desc: data.desc,
      createdAt: Date.now(),
      messages: []
    });
    if (state.items.length > MAX_ITEMS) state.items.length = MAX_ITEMS;

    try { localStorage.setItem(NICK_KEY, data.owner); } catch (e) {}

    // 发布后：回到「全部 + 最新」，保证刚发的物品一定看得见
    state.cat = 'all';
    state.keyword = '';
    state.sort = 'new';
    $('#searchInput').value = '';
    $('#searchClear').hidden = true;
    $('#sortSelect').value = 'new';

    $('#publishDialog').close();
    render();
    toast('发布成功，已出现在集市首页');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ---------------- 详情 + 留言 ---------------- */
  function findItem(id) {
    for (var i = 0; i < state.items.length; i++) if (state.items[i].id === id) return state.items[i];
    return null;
  }

  function openDetail(id) {
    var it = findItem(id);
    if (!it) return;
    currentId = id;

    $('#detailTitle').textContent = '物品详情';
    $('#detailBadge').textContent = ICONS[it.category] || '📦';
    $('#detailName').textContent = it.title;
    $('#detailCat').textContent = it.category;
    $('#detailCond').textContent = it.condition || '成色未填';
    $('#detailPrice').textContent = it.price > 0 ? '¥' + it.price : '免费送';
    $('#detailDesc').textContent = it.desc;
    $('#detailContact').textContent = it.contact
      ? it.owner + ' · 联系方式：' + it.contact
      : it.owner + ' · 未留联系方式，可在下方留言沟通';
    $('#detailTime').textContent = '发布于 ' + fmtTime(it.createdAt);

    var nick = '';
    try { nick = localStorage.getItem(NICK_KEY) || ''; } catch (e) {}
    $('#chatName').value = nick;

    renderChat(it);
    $('#detailDialog').showModal();
    $('#chatText').focus();
  }

  function renderChat(it) {
    var list = $('#chatList');
    var msgs = it.messages || [];
    if (!msgs.length) {
      list.innerHTML = '<li class="chat-empty">还没有留言，问一句价格或约个时间都行</li>';
      return;
    }
    var nick = '';
    try { nick = localStorage.getItem(NICK_KEY) || ''; } catch (e) {}
    list.innerHTML = msgs.map(function (m) {
      var mine = nick && m.name === nick;
      return '<li class="chat-item' + (mine ? ' is-mine' : '') + '">' +
        '<div class="chat-meta"><span>' + escapeHtml(m.name) + (mine ? '（我）' : '') + '</span>' +
        '<span>' + fmtAgo(m.createdAt) + '</span></div>' +
        '<div class="chat-text">' + escapeHtml(m.text) + '</div></li>';
    }).join('');
    list.scrollTop = list.scrollHeight;
  }

  function submitChat(ev) {
    ev.preventDefault();
    var it = findItem(currentId);
    if (!it) return;
    var name = $('#chatName').value.trim();
    var text = $('#chatText').value.trim();
    if (!name) { toast('请先填写你的昵称'); $('#chatName').focus(); return; }
    if (!text) { toast('留言内容不能为空'); $('#chatText').focus(); return; }
    if (text.length < 2) { toast('留言至少 2 个字'); return; }

    it.messages = it.messages || [];
    it.messages.push({ id: uid(), name: name, text: text, createdAt: Date.now() });
    if (it.messages.length > MAX_MESSAGES) it.messages.splice(0, it.messages.length - MAX_MESSAGES);

    try { localStorage.setItem(NICK_KEY, name); } catch (e) {}
    $('#chatText').value = '';
    renderChat(it);
    renderStats();
    renderGrid();
    save();
    toast('留言已发送');
  }

  function deleteCurrent() {
    var it = findItem(currentId);
    if (!it) return;
    if (!window.confirm('确定删除「' + it.title + '」吗？删除后不可恢复。')) return;
    state.items = state.items.filter(function (x) { return x.id !== currentId; });
    $('#detailDialog').close();
    render();
    toast('已删除');
  }

  /* ---------------- 搜索 ---------------- */
  function applySearch(value) {
    state.keyword = value;
    $('#searchClear').hidden = !value;
    renderGrid();
  }

  /* ---------------- 事件绑定 ---------------- */
  function bind() {
    $('#openPublish').addEventListener('click', openPublish);
    $('#publishForm').addEventListener('submit', submitPublish);

    var resetBtn = $('#resetSeed');
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        if (!window.confirm('会清空本机保存的所有发布与留言，恢复成 6 条示例数据，继续吗？')) return;
        try { localStorage.removeItem(STORE_KEY); } catch (e) {}
        state.cat = 'all';
        state.keyword = '';
        state.sort = 'new';
        $('#searchInput').value = '';
        $('#searchClear').hidden = true;
        $('#sortSelect').value = 'new';
        load();
        render();
        toast('已恢复示例数据');
      });
    }

    $$('[data-close]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var dlg = document.getElementById(btn.dataset.close);
        if (dlg) dlg.close();
      });
    });

    $$('#cats .cat').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.cat = btn.dataset.cat;
        renderCats();
        renderGrid();
      });
    });

    var input = $('#searchInput');
    input.addEventListener('input', function () { applySearch(input.value); });
    $('#searchForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      applySearch(input.value);
    });
    $('#searchClear').addEventListener('click', function () {
      input.value = '';
      applySearch('');
      input.focus();
    });

    $('#sortSelect').addEventListener('change', function (ev) {
      state.sort = ev.target.value;
      renderGrid();
    });

    $('#chipClear').addEventListener('click', function () {
      state.cat = 'all';
      state.keyword = '';
      input.value = '';
      $('#searchClear').hidden = true;
      renderCats();
      renderGrid();
    });

    $('#grid').addEventListener('click', function (ev) {
      var card = ev.target.closest('.card');
      if (!card) return;
      var act = ev.target.closest('[data-act]');
      if (act && act.dataset.act === 'detail') {
        openDetail(card.dataset.id);
        return;
      }
      openDetail(card.dataset.id);
    });

    $('#chatForm').addEventListener('submit', submitChat);
    $('#deleteItem').addEventListener('click', deleteCurrent);

    // Esc 关闭由原生 dialog 处理；点击遮罩关闭
    $$('.dialog').forEach(function (dlg) {
      dlg.addEventListener('click', function (ev) {
        if (ev.target === dlg) dlg.close();
      });
    });
  }

  /* ---------------- 启动 ---------------- */
  function init() {
    load();
    bind();
    render();
    if (!state.items.length) toast('集市还是空的，点右上角「发布闲置」挂上第一件物品');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
