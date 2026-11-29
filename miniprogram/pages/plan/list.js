const planService = require('../../services/plans');
const { requireLogin, getUser } = require('../../utils/auth');
const {
  dateLabel, money, statusMeta,
} = require('../../utils/format');

const TABS = [
  { key: 'all', label: '全部' },
  { key: 'draft', label: '待确认' },
  { key: 'agreed', label: '已同意' },
  { key: 'active', label: '执行中' },
  { key: 'completed', label: '已完成' },
];

const EMPTY = {
  all: { text: '还没有治疗方案', hint: '牙医制定方案并提交后，会在这里通知您确认' },
  draft: { text: '没有待确认的方案', hint: '医生提交方案后需要您确认' },
  agreed: { text: '没有已同意的方案', hint: '确认后的方案会出现在这里' },
  active: { text: '没有执行中的方案', hint: '开始治疗后方案会转为执行中' },
  completed: { text: '还没有已完成的方案', hint: '全部治疗完成后可在这里查看' },
};

Page({
  data: {
    role: '',
    isPatient: true,
    isStaff: false,
    tabs: TABS,
    activeTab: 'all',
    list: [],
    loading: true,
    loadingMore: false,
    page: 1,
    total: 0,
    hasMore: false,
    noteText: '',
    emptyText: EMPTY.all.text,
    emptyHint: EMPTY.all.hint,
  },

  onLoad(options) {
    this.patientId = Number(options.patientId || 0) || 0;
  },

  onShow() {
    if (!requireLogin()) return;
    const user = getUser();
    const isPatient = user.role === 'patient';
    const scopeText = { patient: '我', front: '本门店', doctor: '本人负责', admin: '全连锁' }[user.role] || '';
    this.setData({
      role: user.role,
      isPatient,
      isStaff: !isPatient,
      noteText: `数据范围：${scopeText}的治疗方案。`,
    });
    this.load(true);
  },

  switchTab(event) {
    const key = event.currentTarget.dataset.key;
    if (!key || key === this.data.activeTab) return;
    const empty = EMPTY[key] || EMPTY.all;
    this.setData({
      activeTab: key,
      emptyText: empty.text,
      emptyHint: empty.hint,
    }, () => this.load(true));
  },

  onReachBottom() {
    if (this.data.hasMore && !this.data.loading && !this.data.loadingMore) this.load(false);
  },

  async load(reset) {
    if (reset) this.setData({ loading: true, page: 1 });
    else this.setData({ loadingMore: true });
    const page = reset ? 1 : this.data.page + 1;
    const params = { page, pageSize: 20 };
    if (this.data.activeTab !== 'all') params.status = this.data.activeTab;
    if (this.data.isStaff && this.patientId) params.patientId = this.patientId;
    try {
      const result = await planService.list(params);
      const items = (result.list || []).map((plan) => this.mapItem(plan));
      const list = reset ? items : this.data.list.concat(items);
      const total = Number(result.total || 0);
      this.setData({
        list,
        total,
        page,
        loading: false,
        loadingMore: false,
        hasMore: list.length < total,
      });
    } catch (error) {
      this.setData({ loading: false, loadingMore: false });
    }
  },

  mapItem(plan) {
    const statusInfo = statusMeta('plan', plan.status);
    const stepCount = Number(plan.stepCount || 0);
    const itemCount = Number(plan.itemCount || 0);
    return {
      id: plan.id,
      no: plan.no,
      title: plan.title,
      status: plan.status,
      statusLabel: statusInfo.label,
      dateText: dateLabel(String(plan.createdAt || '').slice(0, 10), false) || '—',
      doctorLine: this.data.isPatient
        ? `${plan.doctorName || '牙医'} · ${plan.storeName || ''}`
        : `${plan.patientName || '患者'} · ${plan.doctorName || '牙医'}`,
      totalText: money(plan.totalCents),
      paidText: money(plan.paidCents),
      progressText: `${stepCount} 次 · ${itemCount} 项`,
      requiresConsent: Boolean(plan.requiresConsent),
      hasConsent: Boolean(plan.hasConsent),
      submittedText: plan.submittedAt ? '已提交待确认' : '医生草稿',
    };
  },

  openDetail(event) {
    const { id } = event.currentTarget.dataset;
    wx.navigateTo({ url: `/pages/plan/detail?id=${id}` });
  },
});

