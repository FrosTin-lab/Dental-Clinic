const appointmentService = require('../../services/appointments');
const { requireLogin, getUser } = require('../../utils/auth');
const {
  dateLabel, weekdayLabel, timeRange, statusMeta, APPOINTMENT_TYPE, maskPhone, todayString,
} = require('../../utils/format');

const PATIENT_TABS = [
  { key: 'all', label: '全部' },
  { key: 'pending', label: '待确认' },
  { key: 'confirmed', label: '已确认' },
  { key: 'completed', label: '已完成' },
];

const STAFF_TABS = [
  { key: 'today', label: '今日' },
  { key: 'pending', label: '待确认' },
  { key: 'all', label: '全部' },
];

const PATIENT_EMPTY = {
  all: { text: '还没有预约记录', hint: '选择门店和牙医，几分钟就能约上' },
  pending: { text: '没有待确认的预约', hint: '提交预约后，等待牙医确认即可' },
  confirmed: { text: '没有已确认的预约', hint: '牙医确认后会出现在这里' },
  completed: { text: '还没有已完成的预约', hint: '就诊完成后可以在这里查看' },
};

const STAFF_EMPTY = {
  today: { text: '今天暂无预约', hint: '可切换其他日期或查看全部预约' },
  pending: { text: '没有待确认的预约', hint: '患者提交预约后需要及时确认' },
  all: { text: '当前筛选下暂无预约', hint: '可调整日期或切换标签查看' },
};

Page({
  data: {
    role: '',
    isPatient: true,
    isStaff: false,
    tabs: [],
    activeTab: 'all',
    dateFilter: '',
    dateFilterText: '全部日期',
    showDateFilter: false,
    list: [],
    loading: true,
    loadingMore: false,
    page: 1,
    total: 0,
    hasMore: false,
    summaryText: '',
    emptyText: '暂无预约记录',
    emptyHint: '',
    noteText: '',
  },

  onLoad(options) {
    this.patientId = Number(options.patientId || 0) || 0;
  },

  onShow() {
    if (!requireLogin()) return;
    const role = getUser().role;
    const isPatient = role === 'patient';
    const isStaff = !isPatient;
    const roleChanged = this.data.role !== role;
    const tabs = isPatient ? PATIENT_TABS : STAFF_TABS;
    let activeTab = this.data.activeTab;
    let dateFilter = this.data.dateFilter;
    if (roleChanged || !tabs.some((tab) => tab.key === activeTab)) {
      activeTab = isPatient ? 'all' : 'today';
      dateFilter = isStaff && activeTab === 'today' ? todayString() : '';
    }
    this.setData({
      role,
      isPatient,
      isStaff,
      showDateFilter: isStaff,
      tabs,
      activeTab,
      dateFilter,
      dateFilterText: activeTab === 'today' ? '今天' : (dateFilter ? dateLabel(dateFilter) : '全部日期'),
      noteText: isPatient ? '以下为我的全部预约，取消请提前 1 小时操作。' : '数据范围为当前账号权限内预约。',
    });
    this.load(true);
  },

  onTabTap(event) {
    const key = event.currentTarget.dataset.key;
    if (!key || key === this.data.activeTab) return;
    let dateFilter = this.data.dateFilter;
    let dateFilterText = this.data.dateFilterText;
    if (this.data.isStaff) {
      if (key === 'today') {
        dateFilter = todayString();
        dateFilterText = '今天';
      } else {
        dateFilter = '';
        dateFilterText = '全部日期';
      }
    }
    this.setData({ activeTab: key, dateFilter, dateFilterText }, () => this.load(true));
  },

  onDateChange(event) {
    const date = event.detail.value;
    if (!date) return;
    const activeTab = this.data.isStaff && date === todayString() && this.data.activeTab === 'today'
      ? 'today'
      : 'all';
    this.setData({
      activeTab,
      dateFilter: date,
      dateFilterText: dateLabel(date),
    }, () => this.load(true));
  },

  onResetDate() {
    this.setData({
      activeTab: this.data.activeTab === 'today' ? 'all' : this.data.activeTab,
      dateFilter: '',
      dateFilterText: '全部日期',
    }, () => this.load(true));
  },

  onToday() {
    this.setData({ activeTab: 'today', dateFilter: todayString(), dateFilterText: '今天' }, () => this.load(true));
  },

  onReachBottom() {
    if (this.data.hasMore && !this.data.loading && !this.data.loadingMore) this.load(false);
  },

  async load(reset) {
    if (reset) {
      this.setData({ loading: true, page: 1 });
    } else {
      this.setData({ loadingMore: true });
    }
    const page = reset ? 1 : this.data.page + 1;
    const params = { page, pageSize: 20 };
    const { activeTab, dateFilter, isPatient } = this.data;
    if (isPatient) {
      if (activeTab !== 'all') params.status = activeTab;
    } else {
      if (activeTab === 'pending') params.status = 'pending';
      if (dateFilter) params.date = dateFilter;
      if (this.patientId) params.patientId = this.patientId;
    }
    try {
      const result = await appointmentService.list(params);
      const items = (result.list || []).map((item) => this.mapItem(item));
      const list = reset ? items : this.data.list.concat(items);
      const total = Number(result.total || 0);
      const summary = result.summary || {};
      let summaryText = `共 ${total} 条预约`;
      if (this.data.isStaff) {
        summaryText = `共 ${total} 条 · 待确认 ${summary.pending || 0} · 已确认 ${summary.confirmed || 0} · 已完成 ${summary.completed || 0}`;
      }
      const empty = this.data.isPatient ? PATIENT_EMPTY[activeTab] : STAFF_EMPTY[activeTab];
      this.setData({
        list,
        total,
        page,
        summaryText,
        hasMore: list.length < total,
        loading: false,
        loadingMore: false,
        emptyText: (empty && empty.text) || '暂无预约记录',
        emptyHint: (empty && empty.hint) || '',
      });
    } catch (error) {
      this.setData({ loading: false, loadingMore: false });
    }
  },

  mapItem(item) {
    const statusInfo = statusMeta('appointment', item.status);
    const doctorText = `${item.doctorName || ''}${item.doctorTitle ? ` ${item.doctorTitle}` : ''}`.trim();
    return {
      id: item.id,
      noText: item.no || '',
      dateText: dateLabel(item.date, false),
      weekdayText: weekdayLabel(item.date),
      timeText: timeRange(item.startTime, item.endTime),
      typeLabel: APPOINTMENT_TYPE[item.type] || '预约',
      status: item.status,
      statusLabel: statusInfo.label,
      subjectName: this.data.isPatient ? doctorText : `${item.patientName || '患者'} · ${doctorText}`,
      subjectSub: this.data.isPatient
        ? `${item.storeName || ''}`
        : `${maskPhone(item.patientPhone)} · ${item.storeName || ''}`,
      queueText: item.queueNo ? `候诊号 ${item.queueNo}` : '',
      reasonText: item.reason || '',
    };
  },

  openDetail(event) {
    const { id } = event.currentTarget.dataset;
    wx.navigateTo({ url: `/pages/appointment/detail?id=${id}` });
  },

  goBooking() {
    const url = this.data.isPatient ? '/pages/booking/create' : '/pages/booking/create?mode=front';
    wx.navigateTo({ url });
  },
});
