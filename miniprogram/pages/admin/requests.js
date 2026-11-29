const scheduleService = require('../../services/schedule');
const { requireRole } = require('../../utils/auth');
const {
  dateLabel, timeRange, relativeTime, PERIOD_LABELS,
} = require('../../utils/format');

const TABS = [
  { key: 'pending', label: '待审批' },
  { key: 'approved', label: '已通过' },
  { key: 'rejected', label: '已驳回' },
  { key: '', label: '全部' },
];

const TYPE_META = {
  leave: { label: '请假', tone: 'orange', icon: 'megaphone' },
  swap: { label: '调班', tone: 'blue', icon: 'swap' },
  extra: { label: '新增班次', tone: 'teal', icon: 'plus' },
};

function mapRequest(item) {
  const type = TYPE_META[item.type] || { label: item.type || '申请', tone: 'gray', icon: 'calendar' };
  const periodLabel = PERIOD_LABELS[item.targetPeriod] || item.targetPeriod || '';
  const targetText = `${dateLabel(item.targetDate)} ${periodLabel} ${timeRange(item.targetStartTime, item.targetEndTime)}`;
  const fromText = item.fromShiftDate
    ? `${dateLabel(item.fromShiftDate)} ${PERIOD_LABELS[item.fromShiftPeriod] || item.fromShiftPeriod || ''} 原班次`
    : '';
  const affected = Number(item.affectedCount || 0);
  const reviewerText = item.reviewedAt
    ? `${item.reviewerName || '管理者'} ${relativeTime(item.reviewedAt)}处理${item.reviewNote ? `：${item.reviewNote}` : ''}`
    : '';
  return {
    id: item.id,
    doctorName: item.doctorName || '',
    doctorTitle: item.doctorTitle || '',
    storeName: item.storeName || '',
    typeLabel: type.label,
    typeTone: type.tone,
    typeIcon: type.icon,
    status: item.status,
    targetText,
    fromText,
    reason: item.reason || '',
    affectedCount: affected,
    affectedText: affected > 0 ? `${affected} 条预约受影响` : '无预约受影响',
    createdAtText: relativeTime(item.createdAt),
    reviewerText,
    canHandle: item.status === 'pending',
  };
}

Page({
  data: {
    tabs: TABS,
    activeTab: 'pending',
    requests: [],
    list: [],
    counts: { pending: 0, approved: 0, rejected: 0 },
    pendingCount: 0,
    loading: true,
    processing: false,
  },

  onLoad() {
    if (!requireRole('admin')) return;
  },

  onShow() {
    if (!requireRole('admin')) return;
    this.load();
  },

  onPullDownRefresh() {
    this.load().finally(() => wx.stopPullDownRefresh());
  },

  async load() {
    this.setData({ loading: true });
    try {
      const result = await scheduleService.requests();
      const requests = (result.list || []).map(mapRequest);
      const counts = { pending: 0, approved: 0, rejected: 0 };
      for (const item of requests) {
        if (counts[item.status] !== undefined) counts[item.status] += 1;
      }
      const tabs = TABS.map((tab) => ({
        key: tab.key,
        label: tab.key ? `${tab.label} ${counts[tab.key] || 0}` : `全部 ${requests.length}`,
      }));
      this.setData({
        loading: false,
        requests,
        counts,
        tabs,
        pendingCount: counts.pending,
        list: this.filterRequests(requests, this.data.activeTab),
      });
    } catch (error) {
      this.setData({ loading: false });
    }
  },

  filterRequests(requests, activeTab) {
    if (!activeTab) return requests;
    return requests.filter((item) => item.status === activeTab);
  },

  switchTab(event) {
    const key = event.currentTarget.dataset.key;
    if (key === this.data.activeTab) return;
    this.setData({
      activeTab: key,
      list: this.filterRequests(this.data.requests, key),
    });
  },

  approveRequest(event) {
    const id = Number(event.currentTarget.dataset.id);
    if (!id || this.data.processing) return;
    wx.showModal({
      title: '通过排班申请',
      editable: true,
      placeholderText: '审批备注（可选），如：已安排替班医生',
      confirmText: '通过',
      success: (res) => {
        if (!res.confirm) return;
        this.doApprove(id, String(res.content || '').trim());
      },
    });
  },

  async doApprove(id, note) {
    this.setData({ processing: true });
    try {
      const result = await scheduleService.approveRequest(id, note);
      await this.load();
      const affected = Number(result.affected || 0);
      wx.showModal({
        title: '审批已通过',
        content: affected > 0
          ? `值班表已变更，受影响的 ${affected} 条预约已取消并通知患者。`
          : '值班表已变更，该时段没有受影响的预约。',
        showCancel: false,
      });
    } catch (error) {
      // 错误提示由请求层处理
    } finally {
      this.setData({ processing: false });
    }
  },

  rejectRequest(event) {
    const id = Number(event.currentTarget.dataset.id);
    if (!id || this.data.processing) return;
    wx.showModal({
      title: '驳回排班申请',
      editable: true,
      placeholderText: '驳回原因（可选），将通知申请医生',
      confirmText: '驳回',
      confirmColor: '#B42318',
      success: (res) => {
        if (!res.confirm) return;
        this.doReject(id, String(res.content || '').trim());
      },
    });
  },

  async doReject(id, note) {
    this.setData({ processing: true });
    try {
      await scheduleService.rejectRequest(id, note);
      wx.showToast({ title: '已驳回并通知医生', icon: 'none' });
      await this.load();
    } catch (error) {
      // 错误提示由请求层处理
    } finally {
      this.setData({ processing: false });
    }
  },

  navRoster() {
    wx.navigateTo({ url: '/pages/admin/roster' });
  },
});
