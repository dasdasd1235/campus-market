/*!
 * 校园闲置交换集市 —— 前端逻辑 v2
 * 功能：发布/求购、分类浏览、搜索（历史）、价格/成色/类型筛选、排序、
 *      收藏夹、我的发布管理（编辑/上下架/删除）、留言板（回复）、
 *      浏览量、想要、图片上传（自动压缩）、积分称号、深色模式、数据导入导出。
 * 数据持久化：localStorage（键 campus-market-v2），纯前端零依赖。
 */
(function () {
  'use strict';

  var STORE_KEY = 'campus-market-v2';
  var OLD_KEY = 'campus-market-items-v1';
  var NICK_KEY = 'campus-market-nick-v1';
  var CATS = ['数码', '书籍', '服饰', '生活用品'];
  var CAT_ICONS = { '数码': '💻', '书籍': '📚', '服饰': '👕', '生活用品': '🧺' };
  var ICON_CHOICES = ['💻', '📚', '👕', '🧺', '🚲', '💡', '🎮', '⌨️', '🖥️', '📱', '🎧', '🧸', '📷', '🏀', '🎸', '⌚'];
  var MAX_ITEMS = 300;
  var MAX_MSG = 100;
  var MAX_IMGS = 3;

  var TITLES = [
    [0, '初来乍到'],
    [30, '热心同学'],
    [80, '活跃摊主'],
    [150, '集市达人'],
    [300, '金牌卖家']
  ];

  var state = {
    items: [],
    view: 'market',
    cat: 'all',
    type: 'all',
    keyword: '',
    price: 'all',
    cond: 'all',
    sort: 'new',
    favorites: [],     // item id 数组
    liked: [],         // item id 数组（我点过想要）
    nick: '',
    theme: 'light',
    points: 0,
    searchHistory: [],
    editingId: null,
    currentId: null,
    replyTarget: null,
    pickedIcon: '💻',
    publishImgs: []
  };

  /* ---------------- 工具 ---------------- */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function uid() { return 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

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
    toast._t = setTimeout(function () { el.classList.remove('is-show'); }, 2400);
  }

  function titleOf(points) {
    var t = TITLES[0][1];
    for (var i = 0; i < TITLES.length; i++) {
      if (points >= TITLES[i][0]) t = TITLES[i][1];
    }
    return t;
  }

  function addPoints(n) {
    state.points += n;
    save();
    renderMe();
  }

  /* ---------------- 存储 ---------------- */
  function save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state));
      localStorage.setItem(NICK_KEY, state.nick || '');
    } catch (e) { toast('存储空间不足：图片过多会超限，建议删掉几张图片'); }
  }

  function load() {
    var raw = null;
    try { raw = localStorage.getItem(STORE_KEY); } catch (e) {}
    if (raw) {
      try {
        var d = JSON.parse(raw);
        state.items = Array.isArray(d.items) ? d.items : seed();
        state.favorites = Array.isArray(d.favorites) ? d.favorites : [];
        state.liked = Array.isArray(d.liked) ? d.liked : [];
        state.nick = d.nick || '';
        state.theme = d.theme === 'dark' ? 'dark' : 'light';
        state.points = Number(d.points) || 0;
        state.searchHistory = Array.isArray(d.searchHistory) ? d.searchHistory : [];
      } catch (e) { state.items = seed(); }
    } else {
      // 尝试迁移 v1 数据
      try {
        var old = localStorage.getItem(OLD_KEY);
        if (old) {
          var arr = JSON.parse(old);
          if (Array.isArray(arr) && arr.length) {
            state.items = arr.map(function (it) {
              return normalize({
                id: it.id || uid(),
                type: 'sell',
                title: it.title || '',
                category: it.category || '生活用品',
                price: Number(it.price) || 0,
                condition: it.condition || '九成新',
                owner: it.owner || '',
                contact: it.contact || '',
                desc: it.desc || '',
                icon: CAT_ICONS[it.category] || '📦',
                imgs: [],
                status: 'on',
                views: it.views || 0,
                likeCount: it.likeCount || 0,
                createdAt: it.createdAt || Date.now(),
                messages: (it.messages || []).map(function (m) {
                  return { id: m.id || uid(), name: m.name || '', text: m.text || '', replyTo: null, createdAt: m.createdAt || Date.now() };
                })
              });
            });
            try { state.nick = localStorage.getItem(NICK_KEY) || ''; } catch (e) {}
            save();
            return;
          }
        }
      } catch (e) {}
      state.items = seed();
      save();
    }
    applyTheme();
  }

  function normalize(it) {
    return {
      id: it.id || uid(),
      type: it.type === 'want' ? 'want' : 'sell',
      title: it.title || '',
      category: it.category || '生活用品',
      price: Number(it.price) || 0,
      condition: it.condition || '九成新',
      owner: it.owner || '',
      contact: it.contact || '',
      desc: it.desc || '',
      icon: it.icon || CAT_ICONS[it.category] || '📦',
      imgs: Array.isArray(it.imgs) ? it.imgs.slice(0, MAX_IMGS) : [],
      status: it.status === 'sold' ? 'sold' : 'on',
      views: Number(it.views) || 0,
      likeCount: Number(it.likeCount) || 0,
      createdAt: it.createdAt || Date.now(),
      messages: Array.isArray(it.messages) ? it.messages : []
    };
  }

  function seed() {
    var now = Date.now();
    return [
      { id: uid(), type: 'sell', title: '雅迪电动车（骑行两年）', category: '生活用品', price: 480, condition: '八成新', owner: '计科2302 小林', contact: '微信 xiaolin_edu', desc: '电池去年刚换过，能跑 40 公里左右，配一把锁和雨衣。校内可当面看车，支持小刀。', icon: '🚲', imgs: [], status: 'on', views: 68, likeCount: 7, createdAt: now - 2 * 3600e3, messages: [{ id: uid(), name: '软工2301 阿彪', text: '能便宜点吗？350 我马上要。', replyTo: null, createdAt: now - 3600e3 }] },
      { id: uid(), type: 'sell', title: '四级真题 + 词汇书（一套）', category: '书籍', price: 25, condition: '九成新', owner: '英语2301 小雨', contact: 'QQ 1122334455', desc: '四级已过，真题只写了前两套，词汇书没怎么翻过。适合准备明年六月的同学。', icon: '📚', imgs: [], status: 'on', views: 41, likeCount: 5, createdAt: now - 6 * 3600e3, messages: [] },
      { id: uid(), type: 'sell', title: '罗技 K380 蓝牙键盘', category: '数码', price: 90, condition: '九成新', owner: '数媒2201 阿哲', contact: '微信 azhe_kbd', desc: '三模连接，键帽无油光，附带原装电池。宿舍自提，可现场试打。', icon: '⌨️', imgs: [], status: 'on', views: 120, likeCount: 12, createdAt: now - 26 * 3600e3, messages: [{ id: uid(), name: '计科2301 王同学', text: '还在吗？明天下午图书馆能面交吗', replyTo: null, createdAt: now - 20 * 3600e3 }, { id: uid(), name: '数媒2201 阿哲', text: '在的，明天下午三点图书馆一楼可以。', replyTo: '计科2301 王同学', createdAt: now - 19 * 3600e3 }] },
      { id: uid(), type: 'sell', title: '宿舍小台灯（护眼三档）', category: '生活用品', price: 0, condition: '全新', owner: '法学2302 阿禾', contact: '', desc: '买重复了，免费送，先到先得。灯是 USB 供电的，亮度三档可调。', icon: '💡', imgs: [], status: 'on', views: 35, likeCount: 9, createdAt: now - 3 * 86400e3, messages: [] },
      { id: uid(), type: 'sell', title: '优衣库羽绒马甲 M 码', category: '服饰', price: 60, condition: '九成新', owner: '视传2301 阿楠', contact: '微信 nan_nan', desc: '买大了没怎么穿，黑色，无破损无起球。冬天在教室穿刚好。', icon: '👕', imgs: [], status: 'sold', views: 88, likeCount: 15, createdAt: now - 4 * 86400e3, messages: [] },
      { id: uid(), type: 'sell', title: '显示器支架（单臂气压）', category: '数码', price: 75, condition: '有使用痕迹', owner: '物联网2203 老周', contact: '微信 zhou_mon', desc: '夹桌式安装，支持 17-27 寸，气压杆正常不漏气。搬宿舍用不上了。', icon: '🖥️', imgs: [], status: 'on', views: 53, likeCount: 3, createdAt: now - 5 * 86400e3, messages: [] },
      { id: uid(), type: 'want', title: '求购二手 27 寸显示器', category: '数码', price: 300, condition: '八成新', owner: '软工2班 胡同学', contact: '微信 huji-27', desc: '预算 300 左右，要求无坏点无闪屏，宿舍自提，有出的同学联系我。', icon: '🖥️', imgs: [], status: 'on', views: 22, likeCount: 1, createdAt: now - 8 * 3600e3, messages: [] },
      { id: uid(), type: 'want', title: '求购考研数学复习全书', category: '书籍', price: 30, condition: '八成新', owner: '计科2301 阿凯', contact: '', desc: '李永乐/张宇都行，笔记少一点更好，可留言商量价格。', icon: '📚', imgs: [], status: 'on', views: 17, likeCount: 2, createdAt: now - 12 * 3600e3, messages: [] }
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
      if (state.view === 'favorites' && state.favorites.indexOf(it.id) < 0) return false;
      if (state.view === 'mine' && it.owner !== state.nick) return false;
      if (state.cat !== 'all' && it.category !== state.cat) return false;
      if (state.type !== 'all' && it.type !== state.type) return false;
      if (state.price === 'free' && it.price !== 0) return false;
      if (state.price === 'low' && (it.price <= 0 || it.price > 50)) return false;
      if (state.price === 'mid' && (it.price <= 50 || it.price > 200)) return false;
      if (state.price === 'high' && it.price <= 200) return false;
      if (state.cond !== 'all' && it.condition !== state.cond) return false;
      if (kw) {
        var hay = (it.title + ' ' + it.desc + ' ' + it.category + ' ' + (it.condition || '') + ' ' + it.owner).toLowerCase();
        if (hay.indexOf(kw) < 0) return false;
      }
      return true;
    });

    var by = state.sort;
    list.sort(function (a, b) {
      if (by === 'priceAsc') return a.price - b.price;
      if (by === 'priceDesc') return b.price - a.price;
      if (by === 'views') return b.views - a.views || b.createdAt - a.createdAt;
      if (by === 'likes') return b.likeCount - a.likeCount || b.createdAt - a.createdAt;
      if (by === 'hot') return (b.messages || []).length - (a.messages || []).length || b.createdAt - a.createdAt;
      return b.createdAt - a.createdAt;
    });
    return list;
  }

  function renderMe() {
    $('#meNick').textContent = state.nick || '未设置昵称';
    $('#meTitle').textContent = titleOf(state.points);
    $('#mePoints').textContent = state.points + ' 积分';
    $('#meAvatar').textContent = state.nick ? '🙂' : '🙂';
  }

  function renderStats() {
    var wants = state.items.filter(function (i) { return i.type === 'want' && i.status === 'on'; }).length;
    var sells = state.items.filter(function (i) { return i.type === 'sell' && i.status === 'on'; }).length;
    var views = state.items.reduce(function (n, i) { return n + i.views; }, 0);
    var likes = state.items.reduce(function (n, i) { return n + i.likeCount; }, 0);
    $('#statTotal').textContent = sells;
    $('#statWant').textContent = wants;
    $('#statFav').textContent = state.favorites.length;
    $('#statView').textContent = views;
    $('#favCount').textContent = state.favorites.length;
    var mine = state.items.filter(function (i) { return i.owner === state.nick; }).length;
    $('#mineCount').textContent = mine;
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

  function renderTypeSeg() {
    $$('#typeSeg .seg-btn').forEach(function (b) {
      b.classList.toggle('is-active', b.dataset.type === state.type);
    });
  }

  function cardHtml(it) {
    var price = it.type === 'want'
      ? '<span style="color:var(--warn)">求购 ¥' + it.price + '</span>'
      : (it.price > 0 ? '¥' + it.price + '<small>可小刀</small>' : '<span style="color:var(--ok)">免费送</span>');
    var n = (it.messages || []).length;
    var favOn = state.favorites.indexOf(it.id) >= 0;
    var img = it.imgs && it.imgs.length ? '<img class="card-img" src="' + escapeHtml(it.imgs[0]) + '" alt="" loading="lazy" />' : '';
    return '' +
      '<article class="card" data-id="' + it.id + '">' +
        '<div class="card-top">' +
          '<div class="card-badge">' + escapeHtml(it.icon || '📦') + '</div>' +
          '<div class="card-headline">' +
            '<h3 class="card-title" title="' + escapeHtml(it.title) + '">' + escapeHtml(it.title) + '</h3>' +
            '<p class="card-sub">' + escapeHtml(it.owner) + ' · ' + fmtAgo(it.createdAt) + '</p>' +
          '</div>' +
        '</div>' +
        img +
        '<p class="card-desc">' + escapeHtml(it.desc) + '</p>' +
        '<div class="tags">' +
          (it.type === 'want' ? '<span class="tag want">求购</span>' : '') +
          '<span class="tag">' + escapeHtml(it.category) + '</span>' +
          '<span class="tag ghost">' + escapeHtml(it.condition || '成色未填') + '</span>' +
          (it.status === 'sold' ? '<span class="tag sold">已售出</span>' : '') +
        '</div>' +
        '<div class="card-foot">' +
          '<span class="price">' + price + '</span>' +
          '<span class="card-stat">👁 ' + it.views + '</span>' +
          '<span class="card-stat">❤ ' + it.likeCount + '</span>' +
          '<button class="btn btn-ghost' + (favOn ? ' is-on' : '') + '" data-act="fav">' + (favOn ? '★' : '☆') + '</button>' +
          '<button class="btn btn-ghost" data-act="detail">留言 ' + (n ? '(' + n + ')' : '') + '</button>' +
        '</div>' +
      '</article>';
  }

  function renderGrid() {
    var list = visibleItems();
    $('#grid').innerHTML = list.map(cardHtml).join('');
    var empty = $('#empty');
    empty.hidden = list.length > 0;

    if (!list.length) {
      if (state.view === 'favorites') {
        $('#emptyTitle').textContent = '你还没有收藏任何物品';
        $('#emptyTip').textContent = '在物品详情页点「☆ 收藏」，就能在这里快速找到它。';
      } else if (state.view === 'mine') {
        $('#emptyTitle').textContent = state.nick ? '你还没有发布过物品' : '请先设置你的昵称';
        $('#emptyTip').textContent = state.nick ? '点右上角「发布闲置」，发布的物品会出现在这里，可编辑、标已售出或删除。' : '发布物品时填写昵称，之后「我的发布」会按昵称归集你的物品。';
      } else {
        $('#emptyTitle').textContent = '这里还没有符合条件的物品';
        $('#emptyTip').textContent = '换个关键词或筛选条件试试，也可以点右上角「发布闲置」挂上第一件物品。';
      }
    }

    var label = state.view === 'favorites' ? '我的收藏' : (state.view === 'mine' ? '我的发布' : '集市');
    $('#resultText').textContent = label + ' · 共 ' + list.length + ' 件';
    $('#chipClear').hidden = !(state.cat !== 'all' || state.keyword || state.price !== 'all' || state.cond !== 'all' || state.type !== 'all');
  }

  function renderHistory() {
    var box = $('#searchHistory');
    if (!state.searchHistory.length) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    box.innerHTML = state.searchHistory.map(function (h) {
      return '<button type="button" class="history-chip" data-kw="' + escapeHtml(h) + '">' + escapeHtml(h) + '</button>';
    }).join('');
  }

  function render() {
    renderMe();
    renderStats();
    renderCats();
    renderTypeSeg();
    renderGrid();
    renderHistory();
    save();
  }

  /* ---------------- 主题 ---------------- */
  function applyTheme() {
    document.documentElement.setAttribute('data-theme', state.theme);
    $('#themeToggle').textContent = state.theme === 'dark' ? '☀️' : '🌙';
  }

  function toggleTheme() {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    applyTheme();
    save();
    toast(state.theme === 'dark' ? '已切换深色模式' : '已切换浅色模式');
  }

  /* ---------------- 发布 / 编辑 ---------------- */
  function setErr(name, msg) {
    var el = $('[data-err="' + name + '"]');
    if (el) el.textContent = msg || '';
    var field = $('[name="' + name + '"]');
    if (field && field.closest('.field')) field.closest('.field').classList.toggle('has-error', !!msg);
  }

  function validatePublish(data) {
    var ok = true;
    ['title', 'category', 'price', 'owner', 'desc'].forEach(function (k) { setErr(k, ''); });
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

  function renderIconPicker() {
    var box = $('#iconPicker');
    box.innerHTML = ICON_CHOICES.map(function (ic) {
      return '<button type="button" class="icon-opt' + (ic === state.pickedIcon ? ' is-active' : '') + '" data-icon="' + ic + '">' + ic + '</button>';
    }).join('');
  }

  function renderImgSlots() {
    var slots = $('#imgSlots');
    slots.innerHTML = state.publishImgs.map(function (src, i) {
      return '<div class="img-slot"><img src="' + src + '" alt="" /><button type="button" class="img-del" data-idx="' + i + '" aria-label="删除图片">×</button></div>';
    }).join('');
  }

  function openPublish() {
    state.editingId = null;
    state.pickedIcon = '💻';
    state.publishImgs = [];
    $('#publishTitle').textContent = '发布闲置';
    $('#publishSubmit').textContent = '确认发布';
    var form = $('#publishForm');
    form.reset();
    ['title', 'category', 'price', 'owner', 'desc'].forEach(function (k) { setErr(k, ''); });
    var nick = '';
    try { nick = localStorage.getItem(NICK_KEY) || ''; } catch (e) {}
    if (nick) $('#fOwner').value = nick;
    $$('#publishTypeSeg .seg-btn').forEach(function (b) { b.classList.toggle('is-active', b.dataset.ptype === 'sell'); });
    renderIconPicker();
    renderImgSlots();
    $('#publishDialog').showModal();
    $('#fTitle').focus();
  }

  function openEdit(id) {
    var it = findItem(id);
    if (!it) return;
    state.editingId = id;
    state.pickedIcon = it.icon || '💻';
    state.publishImgs = it.imgs ? it.imgs.slice() : [];
    $('#publishTitle').textContent = '编辑物品';
    $('#publishSubmit').textContent = '保存修改';
    $('#fTitle').value = it.title;
    $('#fCategory').value = it.category;
    $('#fPrice').value = it.price;
    $('#fCondition').value = it.condition;
    $('#fOwner').value = it.owner;
    $('#fDesc').value = it.desc;
    $('#fContact').value = it.contact || '';
    ['title', 'category', 'price', 'owner', 'desc'].forEach(function (k) { setErr(k, ''); });
    $$('#publishTypeSeg .seg-btn').forEach(function (b) { b.classList.toggle('is-active', b.dataset.ptype === it.type); });
    renderIconPicker();
    renderImgSlots();
    $('#detailDialog').close();
    $('#publishDialog').showModal();
  }

  function submitPublish(ev) {
    ev.preventDefault();
    var form = $('#publishForm');
    var type = $('#publishTypeSeg .seg-btn.is-active').dataset.ptype;
    var data = {
      type: type,
      title: form.title.value.trim(),
      category: form.category.value,
      price: form.price.value === '' ? '' : Number(form.price.value),
      condition: form.condition.value,
      owner: form.owner.value.trim(),
      contact: form.contact.value.trim(),
      desc: form.desc.value.trim()
    };
    if (!validatePublish(data)) return;

    if (state.editingId) {
      var it = findItem(state.editingId);
      if (it) {
        it.type = data.type;
        it.title = data.title;
        it.category = data.category;
        it.price = data.price;
        it.condition = data.condition;
        it.owner = data.owner;
        it.contact = data.contact;
        it.desc = data.desc;
        it.icon = state.pickedIcon;
        it.imgs = state.publishImgs.slice();
        toast('修改已保存');
      }
    } else {
      state.items.unshift({
        id: uid(),
        type: data.type,
        title: data.title,
        category: data.category,
        price: data.price,
        condition: data.condition,
        owner: data.owner,
        contact: data.contact,
        desc: data.desc,
        icon: state.pickedIcon,
        imgs: state.publishImgs.slice(),
        status: 'on',
        views: 0,
        likeCount: 0,
        createdAt: Date.now(),
        messages: []
      });
      if (state.items.length > MAX_ITEMS) state.items.length = MAX_ITEMS;
      addPoints(10);
      toast(data.type === 'want' ? '求购信息已发布' : '发布成功，已出现在集市首页');
    }

    state.nick = data.owner;
    state.cat = 'all';
    state.keyword = '';
    state.price = 'all';
    state.cond = 'all';
    state.type = 'all';
    state.sort = 'new';
    state.view = 'market';
    $('#searchInput').value = '';
    $('#searchClear').hidden = true;
    $('#sortSelect').value = 'new';
    $('#priceSelect').value = 'all';
    $('#condSelect').value = 'all';

    $('#publishDialog').close();
    render();
    syncViewBtns();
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
    state.currentId = id;
    state.replyTarget = null;

    it.views += 1;
    save();

    var mine = state.nick && it.owner === state.nick;
    var favOn = state.favorites.indexOf(id) >= 0;
    var liked = state.liked.indexOf(id) >= 0;

    $('#detailTitle').textContent = it.type === 'want' ? '求购详情' : '物品详情';
    $('#detailBadge').textContent = it.icon || '📦';
    $('#detailName').textContent = it.title;
    $('#detailTypeTag').textContent = it.type === 'want' ? '求购' : '出售';
    $('#detailTypeTag').className = 'tag ' + (it.type === 'want' ? 'want' : '');
    $('#detailCat').textContent = it.category;
    $('#detailCond').textContent = it.condition || '成色未填';
    $('#detailStatus').hidden = it.status !== 'sold';
    $('#detailStatus').textContent = '已售出';
    $('#detailPrice').textContent = it.type === 'want' ? '求购 ¥' + it.price : (it.price > 0 ? '¥' + it.price : '免费送');
    $('#detailDesc').textContent = it.desc;
    $('#detailContact').textContent = it.contact
      ? it.owner + ' · 联系方式：' + it.contact
      : it.owner + ' · 未留联系方式，可在下方留言沟通';
    $('#detailViews').textContent = it.views;
    $('#detailLikes').textContent = it.likeCount;
    $('#detailTime').textContent = '发布于 ' + fmtTime(it.createdAt);

    $('#favBtn').innerHTML = favOn ? '★ 已收藏' : '☆ 收藏';
    $('#favBtn').classList.toggle('is-on', favOn);
    $('#likeBtn').innerHTML = liked ? '❤ 已想要' : '♡ 想要';
    $('#likeBtn').classList.toggle('is-on', liked);

    $('#editBtn').hidden = !mine;
    $('#soldBtn').hidden = !mine;
    $('#deleteItem').hidden = !mine;
    $('#soldBtn').textContent = it.status === 'sold' ? '重新上架' : '标为已售出';

    var imgs = $('#detailImgs');
    if (it.imgs && it.imgs.length) {
      imgs.hidden = false;
      imgs.innerHTML = it.imgs.map(function (s) { return '<img src="' + escapeHtml(s) + '" alt="物品图片" />'; }).join('');
    } else { imgs.hidden = true; imgs.innerHTML = ''; }

    var nick = state.nick || '';
    $('#chatName').value = nick;
    $('#replyBar').hidden = true;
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
    var nick = state.nick || '';
    var isOwner = nick && it.owner === nick;
    list.innerHTML = msgs.map(function (m) {
      var mine = nick && m.name === nick;
      var offerHtml = '';
      if (m.offer != null) {
        if (m.offerStatus === 'accepted') {
          offerHtml = '<div class="offer-badge accepted">✅ 报价 ¥' + m.offer + ' 已成交</div>';
        } else if (m.offerStatus === 'cancelled') {
          offerHtml = '<div class="offer-badge cancelled">报价 ¥' + m.offer + '（已失效）</div>';
        } else {
          offerHtml = '<div class="offer-badge">💰 报价 ¥' + m.offer +
            (isOwner ? ' <button type="button" class="accept-btn" data-accept="' + m.id + '">✓ 接受报价</button>' : '') +
            '</div>';
        }
      }
      return '<li class="chat-item' + (mine ? ' is-mine' : '') + '">' +
        '<div class="chat-meta"><span>' + escapeHtml(m.name) + (mine ? '（我）' : '') + '</span>' +
        '<span>' + fmtAgo(m.createdAt) + ' <button type="button" class="chat-reply" data-rid="' + m.id + '">回复</button></span></div>' +
        (m.replyTo ? '<div class="chat-replyto">↩ 回复 @' + escapeHtml(m.replyTo) + '</div>' : '') +
        '<div class="chat-text">' + escapeHtml(m.text) + '</div>' +
        offerHtml +
      '</li>';
    }).join('');
    list.scrollTop = list.scrollHeight;
  }

  function submitChat(ev) {
    ev.preventDefault();
    var it = findItem(state.currentId);
    if (!it) return;
    var name = $('#chatName').value.trim();
    var text = $('#chatText').value.trim();
    var offerRaw = $('#chatOffer').value.trim();
    if (!name) { toast('请先填写你的昵称'); $('#chatName').focus(); return; }

    // 议价：可选报价，0—99999，高于定价时按定价记
    var offer = null;
    if (offerRaw !== '') {
      var n = Number(offerRaw);
      if (!isFinite(n) || n < 0 || n > 99999) {
        toast('报价要填 0 — 99999 之间的数字');
        $('#chatOffer').focus();
        return;
      }
      offer = Math.round(n);
      if (it.type === 'sell' && it.price > 0 && offer > it.price) {
        toast('报价高于定价 ¥' + it.price + '，已按定价记下');
        offer = it.price;
      }
    }
    if (!text && offer != null) text = '报价 ¥' + offer + '，可以吗？';
    if (!text) { toast('留言内容不能为空'); $('#chatText').focus(); return; }
    if (text.length < 2) { toast('留言至少 2 个字'); return; }

    it.messages = it.messages || [];
    var msg = { id: uid(), name: name, text: text, replyTo: state.replyTarget, createdAt: Date.now() };
    if (offer != null) { msg.offer = offer; msg.offerStatus = 'pending'; }
    it.messages.push(msg);
    if (it.messages.length > MAX_MSG) it.messages.splice(0, it.messages.length - MAX_MSG);

    state.nick = name;
    state.replyTarget = null;
    $('#replyBar').hidden = true;
    $('#chatText').value = '';
    $('#chatOffer').value = '';
    addPoints(2);
    save();
    renderChat(it);
    renderStats();
    renderGrid();
    toast(offer != null ? '报价 ¥' + offer + ' 已发出，等卖家确认' : '留言已发送');
  }

  // 卖家接受某条报价：该报价成交、同物品其他报价失效、物品标记已售出
  function acceptOffer(msgId) {
    var it = findItem(state.currentId);
    if (!it) return;
    var nick = state.nick || '';
    if (!nick || it.owner !== nick) { toast('只有发布者可以接受报价'); return; }
    var msgs = it.messages || [];
    var target = msgs.filter(function (m) { return m.id === msgId; })[0];
    if (!target || target.offer == null) return;
    if (target.offerStatus === 'accepted') { toast('这条报价已经接受了'); return; }

    msgs.forEach(function (m) {
      if (m.id !== msgId && m.offer != null && m.offerStatus === 'pending') m.offerStatus = 'cancelled';
    });
    target.offerStatus = 'accepted';
    target.offerAcceptedAt = Date.now();

    var wasSold = it.status === 'sold';
    it.status = 'sold';
    if (!wasSold) addPoints(20);
    save();

    $('#detailStatus').hidden = false;
    $('#detailStatus').textContent = '已售出';
    $('#soldBtn').textContent = '重新上架';
    renderChat(it);
    renderStats();
    renderGrid();
    toast('已接受 ¥' + target.offer + ' 的报价，物品标记为已售出');
  }

  /* ---------------- 收藏 / 想要 / 管理 ---------------- */
  function toggleFavorite(id) {
    var idx = state.favorites.indexOf(id);
    if (idx >= 0) { state.favorites.splice(idx, 1); toast('已取消收藏'); }
    else { state.favorites.push(id); addPoints(1); toast('已加入收藏'); }
    var it = findItem(id);
    var favOn = state.favorites.indexOf(id) >= 0;
    $('#favBtn').innerHTML = favOn ? '★ 已收藏' : '☆ 收藏';
    $('#favBtn').classList.toggle('is-on', favOn);
    renderStats();
    renderGrid();
  }

  function toggleLike(id) {
    var it = findItem(id);
    if (!it) return;
    var idx = state.liked.indexOf(id);
    if (idx >= 0) { state.liked.splice(idx, 1); it.likeCount = Math.max(0, it.likeCount - 1); toast('已取消想要'); }
    else { state.liked.push(id); it.likeCount += 1; addPoints(1); toast('已标记想要'); }
    $('#detailLikes').textContent = it.likeCount;
    var on = state.liked.indexOf(id) >= 0;
    $('#likeBtn').innerHTML = on ? '❤ 已想要' : '♡ 想要';
    $('#likeBtn').classList.toggle('is-on', on);
    renderGrid();
  }

  function toggleSold() {
    var it = findItem(state.currentId);
    if (!it) return;
    it.status = it.status === 'sold' ? 'on' : 'sold';
    if (it.status === 'sold') addPoints(20);
    toast(it.status === 'sold' ? '已标为售出' : '已重新上架');
    $('#detailDialog').close();
    render();
  }

  function deleteCurrent() {
    var it = findItem(state.currentId);
    if (!it) return;
    if (!window.confirm('确定删除「' + it.title + '」吗？删除后不可恢复。')) return;
    state.items = state.items.filter(function (x) { return x.id !== state.currentId; });
    state.favorites = state.favorites.filter(function (x) { return x !== state.currentId; });
    state.liked = state.liked.filter(function (x) { return x !== state.currentId; });
    $('#detailDialog').close();
    render();
    toast('已删除');
  }

  /* ---------------- 图片压缩 ---------------- */
  function handleImages(files) {
    var remaining = MAX_IMGS - state.publishImgs.length;
    var batch = Array.prototype.slice.call(files).slice(0, remaining);
    var done = 0;
    batch.forEach(function (file) {
      var reader = new FileReader();
      reader.onload = function (e) {
        var img = new Image();
        img.onload = function () {
          var canvas = document.createElement('canvas');
          var MAX = 300;
          var scale = Math.min(1, MAX / Math.max(img.width, img.height));
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          var dataUrl = canvas.toDataURL('image/jpeg', 0.65);
          state.publishImgs.push(dataUrl);
          renderImgSlots();
          done++;
        };
        img.src = e.target.result;
      };
      reader.readAsDataURL(file);
    });
    if (batch.length < files.length) toast('最多 3 张，超出部分已忽略');
    if (batch.length) toast('图片已添加（自动压缩）');
  }

  /* ---------------- 数据管理 ---------------- */
  function doExport() {
    var blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'campus-market-backup-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    toast('已导出 JSON 备份');
  }

  function doImport(file) {
    var reader = new FileReader();
    reader.onload = function (e) {
      try {
        var d = JSON.parse(e.target.result);
        if (!d || !Array.isArray(d.items)) { toast('文件格式不正确'); return; }
        if (!window.confirm('导入会覆盖当前全部数据（' + state.items.length + ' 件物品），确定继续吗？')) return;
        state.items = d.items.map(normalize);
        state.favorites = Array.isArray(d.favorites) ? d.favorites : [];
        state.liked = Array.isArray(d.liked) ? d.liked : [];
        state.nick = d.nick || '';
        state.points = Number(d.points) || 0;
        state.searchHistory = Array.isArray(d.searchHistory) ? d.searchHistory : [];
        state.view = 'market'; state.cat = 'all'; state.type = 'all';
        state.keyword = ''; state.price = 'all'; state.cond = 'all'; state.sort = 'new';
        $('#searchInput').value = '';
        render(); syncViewBtns();
        toast('导入成功');
      } catch (err) { toast('解析失败：' + err.message); }
    };
    reader.readAsText(file);
  }

  function doClear() {
    if (!window.confirm('确定清空全部数据并恢复初始示例吗？')) return;
    try { localStorage.removeItem(STORE_KEY); } catch (e) {}
    state.items = seed();
    state.favorites = [];
    state.liked = [];
    state.points = 0;
    state.nick = '';
    state.searchHistory = [];
    state.view = 'market'; state.cat = 'all'; state.type = 'all';
    state.keyword = ''; state.price = 'all'; state.cond = 'all'; state.sort = 'new';
    render(); syncViewBtns();
    toast('已恢复初始数据');
  }

  /* ---------------- 搜索 ---------------- */
  function applySearch(value, record) {
    state.keyword = value;
    $('#searchClear').hidden = !value;
    if (record && value.trim()) {
      state.searchHistory = [value.trim()].concat(state.searchHistory.filter(function (h) { return h !== value.trim(); })).slice(0, 5);
    }
    renderGrid();
    renderHistory();
  }

  /* ---------------- 视图 ---------------- */
  function syncViewBtns() {
    $$('#views .view').forEach(function (b) { b.classList.toggle('is-active', b.dataset.view === state.view); });
  }

  function setView(v) {
    state.view = v;
    syncViewBtns();
    renderStats();
    renderGrid();
  }

  /* ---------------- 事件绑定 ---------------- */
  function bind() {
    $('#openPublish').addEventListener('click', openPublish);
    $('#publishForm').addEventListener('submit', submitPublish);
    $('#themeToggle').addEventListener('click', toggleTheme);

    $('#publishTypeSeg').addEventListener('click', function (ev) {
      var b = ev.target.closest('.seg-btn');
      if (!b) return;
      $$('#publishTypeSeg .seg-btn').forEach(function (x) { x.classList.remove('is-active'); });
      b.classList.add('is-active');
    });

    $('#iconPicker').addEventListener('click', function (ev) {
      var b = ev.target.closest('.icon-opt');
      if (!b) return;
      state.pickedIcon = b.dataset.icon;
      $$('#iconPicker .icon-opt').forEach(function (x) { x.classList.toggle('is-active', x === b); });
    });

    $('#imgSlots').addEventListener('click', function (ev) {
      var del = ev.target.closest('.img-del');
      if (!del) return;
      state.publishImgs.splice(Number(del.dataset.idx), 1);
      renderImgSlots();
    });
    $('#imgInput').addEventListener('change', function (ev) {
      if (ev.target.files && ev.target.files.length) handleImages(ev.target.files);
      ev.target.value = '';
    });

    $$('[data-close]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var dlg = document.getElementById(btn.dataset.close);
        if (dlg) dlg.close();
        if (btn.dataset.close === 'detailDialog') renderGrid();
      });
    });

    $$('#cats .cat').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.cat = btn.dataset.cat;
        renderCats();
        renderGrid();
      });
    });

    $('#typeSeg').addEventListener('click', function (ev) {
      var b = ev.target.closest('.seg-btn');
      if (!b) return;
      state.type = b.dataset.type;
      renderTypeSeg();
      renderGrid();
    });

    var input = $('#searchInput');
    input.addEventListener('input', function () { applySearch(input.value, false); });
    $('#searchForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      applySearch(input.value, true);
    });
    $('#searchClear').addEventListener('click', function () {
      input.value = '';
      applySearch('', false);
      input.focus();
    });
    $('#searchHistory').addEventListener('click', function (ev) {
      var chip = ev.target.closest('.history-chip');
      if (!chip) return;
      input.value = chip.dataset.kw;
      applySearch(chip.dataset.kw, false);
    });

    $('#sortSelect').addEventListener('change', function (ev) { state.sort = ev.target.value; renderGrid(); });
    $('#priceSelect').addEventListener('change', function (ev) { state.price = ev.target.value; renderGrid(); });
    $('#condSelect').addEventListener('change', function (ev) { state.cond = ev.target.value; renderGrid(); });

    $('#chipClear').addEventListener('click', function () {
      state.cat = 'all'; state.keyword = ''; state.price = 'all'; state.cond = 'all'; state.type = 'all';
      input.value = '';
      $('#searchClear').hidden = true;
      $('#priceSelect').value = 'all';
      $('#condSelect').value = 'all';
      renderCats(); renderTypeSeg(); renderGrid();
    });

    $('#views').addEventListener('click', function (ev) {
      var b = ev.target.closest('.view');
      if (b) setView(b.dataset.view);
    });

    $('#grid').addEventListener('click', function (ev) {
      var card = ev.target.closest('.card');
      if (!card) return;
      var act = ev.target.closest('[data-act]');
      if (act && act.dataset.act === 'fav') {
        ev.stopPropagation();
        toggleFavorite(card.dataset.id);
        return;
      }
      openDetail(card.dataset.id);
    });

    $('#favBtn').addEventListener('click', function () { toggleFavorite(state.currentId); });
    $('#likeBtn').addEventListener('click', function () { toggleLike(state.currentId); });
    $('#editBtn').addEventListener('click', function () { openEdit(state.currentId); });
    $('#soldBtn').addEventListener('click', toggleSold);
    $('#deleteItem').addEventListener('click', deleteCurrent);

    $('#chatForm').addEventListener('submit', submitChat);
    $('#chatList').addEventListener('click', function (ev) {
      var accept = ev.target.closest('.accept-btn');
      if (accept) {
        ev.preventDefault();
        acceptOffer(accept.dataset.accept);
        return;
      }
      var r = ev.target.closest('.chat-reply');
      if (!r) return;
      var it = findItem(state.currentId);
      var msg = (it.messages || []).filter(function (m) { return m.id === r.dataset.rid; })[0];
      if (!msg) return;
      state.replyTarget = msg.name;
      $('#replyBar').hidden = false;
      $('#replyName').textContent = msg.name;
      $('#chatText').focus();
    });
    $('#cancelReply').addEventListener('click', function () {
      state.replyTarget = null;
      $('#replyBar').hidden = true;
    });

    $('#dataBtn').addEventListener('click', function () { $('#dataDialog').showModal(); });
    $('#doExport').addEventListener('click', doExport);
    $('#doImport').addEventListener('click', function () { $('#importFile').click(); });
    $('#doClear').addEventListener('click', doClear);
    $('#importFile').addEventListener('change', function (ev) {
      if (ev.target.files && ev.target.files.length) doImport(ev.target.files[0]);
      ev.target.value = '';
    });

    $('#resetSeed').addEventListener('click', doClear);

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
    syncViewBtns();
    renderImgSlots();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
