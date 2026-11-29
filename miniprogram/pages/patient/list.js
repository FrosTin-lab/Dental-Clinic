const patientsService = require('../../services/patients');
const publicService = require('../../services/public');
const { requireLogin, getUser } = require('../../utils/auth');
const { maskPhone, dateLabel } = require('../../utils/format');

const PAGE_SIZE = 20;
const GENDER_LABELS = { male: '男', female: '女', unknown: '未知' };

Page({
  data: {
    role: '',
    isAdmin: false,
    isDoctor: false,
    canCreate: false,
    subtitle: '',
    keyword: '',
    list: [],
    total: 0,
    page: 1,
    hasMore: false,
    loading: true,
    loadingMore: false,
    storeFilters: [],
    storeFilter: '',
    storeName: '',
    emptyText: '还没有患者档案',
    emptyHint: '',
  },

  onLoad() {
    if (!requireLogin()) return;
    const user = getUser();
    const role = user.role;
    if (!['front', 'admin', 'doctor'].includes(role)) {
      wx.showToast({ title: '当前账号没有此页面权限', icon: 'none' });
      wx.reLaunch({ url: '/pages/home/home' });
      return;
    }
    this.user = user;
    this.ready = true;
    this.setData({
      role,
      isAdmin: role === 'admin',
      isDoctor: role === 'doctor',
      canCreate: role === 'front' || role === 'admin',
      subtitle: role === 'doctor'
        ? '只读 · 仅显示您接诊过的患者'
        : (role === 'admin' ? '全连锁患者档案，可按门店筛选' : '搜索姓名 / 手机号，快速建档查档'),
    });
    if (role === 'front' || role === 'admin') this.loadStores();
  },

  onShow() {
    if (!this.ready || !requireLogin()) return;
    this.loadPage(1, { keep: this.data.list.length > 0 });
  },

  onUnload() {
    if (this.searchTimer) clearTimeout(this.searchTimer);
  },

  onReachBottom() {
    if (!this.ready) return;
    this.loadPage(this.data.page + 1);
  },

  async loadStores() {
    try {
      const result = await publicService.stores();
      const stores = result.list || [];
      const storeFilters = [{ label: '全部门店', value: '' }].concat(
        stores.map((store) => ({ label: store.name, value: String(store.id) })),
      );
      const own = stores.find((store) => Number(store.id) === Number(this.user.storeId));
      const data = { storeFilters };
      if (own) {
        data.storeName = own.name;
        if (!this.data.isAdmin) data.subtitle = `本店患者档案 · ${own.name}`;
      }
      this.setData(data);
    } catch (error) {
      // 门店加载失败不影响患者列表
    }
  },

  onKeywordInput(event) {
    this.setData({ keyword: event.detail.value });
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => {
      this.searchTimer = null;
      this.loadPage(1);
    }, 400);
  },

  onSearch() {
    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }
    this.loadPage(1);
  },

  onClearKeyword() {
    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }
    this.setData({ keyword: '' });
    this.loadPage(1);
  },

  onStoreFilter(event) {
    const value = String(event.currentTarget.dataset.id || '');
    if (value === this.data.storeFilter) return;
    this.setData({ storeFilter: value });
    this.loadPage(1);
  },

  async loadPage(page, options = {}) {
    if (this.loadingLock) {
      this.pendingPage = page;
      return;
    }
    const first = page === 1;
    if (!first && (!this.data.hasMore || this.data.loadingMore)) return;
    this.loadingLock = true;
    if (first) {
      if (!options.keep) this.setData({ loading: true });
    } else {
      this.setData({ loadingMore: true });
    }
    const payload = { page, pageSize: PAGE_SIZE };
    const keyword = String(this.data.keyword || '').trim();
    if (keyword) payload.keyword = keyword;
    if (this.data.isAdmin && this.data.storeFilter) payload.storeId = Number(this.data.storeFilter);
    try {
      const result = await patientsService.list(payload);
      const rows = (result.list || []).map((item) => ({
        id: item.id,
        name: item.name || '未命名',
        initial: (item.name || '患').slice(0, 1),
        genderLabel: item.gender && item.gender !== 'unknown' ? GENDER_LABELS[item.gender] || '' : '',
        phoneText: maskPhone(item.phone || ''),
        storeName: item.storeName || '未分配门店',
        lastVisitText: item.lastVisitDate ? `最近就诊 ${dateLabel(item.lastVisitDate)}` : '暂无就诊记录',
        visitCount: Number(item.visitCount || 0),
      }));
      const list = first ? rows : this.data.list.concat(rows);
      const total = Number(result.total || 0);
      this.setData({
        list,
        total,
        page,
        hasMore: list.length < total,
        loading: false,
        loadingMore: false,
        ...this.buildEmpty(keyword),
      });
    } catch (error) {
      this.setData({ loading: false, loadingMore: false });
    } finally {
      this.loadingLock = false;
      if (this.pendingPage) {
        const next = this.pendingPage;
        this.pendingPage = 0;
        this.loadPage(next);
      }
    }
  },

  buildEmpty(keyword) {
    if (keyword) return { emptyText: '没有匹配的患者', emptyHint: '换个姓名或手机号再试试' };
    if (this.data.isDoctor) return { emptyText: '您还没有接诊过的患者', emptyHint: '患者预约并就诊后，档案会出现在这里' };
    return { emptyText: '还没有患者档案', emptyHint: '点击右上角「患者建档」录入第一位患者' };
  },

  openPatient(event) {
    const { id } = event.currentTarget.dataset;
    wx.navigateTo({ url: `/pages/patient/detail?id=${id}` });
  },

  goCreate() {
    wx.navigateTo({ url: '/pages/patient/form' });
  },
});
